"""Collect 2026 commit history (all branches) for every repository in scope, with
per-commit file stats, into .work/ai-ledger/github/ (private, gitignored).
Resumable: each repository and each commit detail is cached; delete the cache to refresh.
Also saves the Copilot billing reports (premium requests and AI credits by month) billed to the
login and to each owner organization, into .work/ai-ledger/aux/billing.json. They need the token's
`user` scope (`gh auth refresh -h github.com -s user`) and, for an organization, its admin role.

Usage: python collect_github.py [--billing-only] <gh-login-for-token> <owner-or-owner/repo> [...]
  python tools/ai-ledger/collect_github.py yorkerhodes3 yorkerhodes3 Ethical-Tech-CoLab
"""
import concurrent.futures as cf
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

SINCE = "2026-01-01T00:00:00Z"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, ".work", "ai-ledger", "github")
os.makedirs(os.path.join(OUT, "repos"), exist_ok=True)
os.makedirs(os.path.join(OUT, "commits"), exist_ok=True)

FLAGS = {a for a in sys.argv[1:] if a.startswith("--")}
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
LOGIN = ARGS[0]
OWNERS = ARGS[1:]
TOKEN = subprocess.run(["gh", "auth", "token", "-u", LOGIN], capture_output=True,
                       text=True, check=True).stdout.strip()


def http(url, body=None, tries=6, headers=None):
    for attempt in range(tries):
        req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                     headers={"Authorization": "bearer " + TOKEN,
                                              "Accept": "application/vnd.github+json",
                                              "User-Agent": "ai-ledger", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.loads(resp.read().decode())
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            if e.code in (403, 429, 502, 503, 504) and attempt < tries - 1:
                wait = 30 if "rate limit" in msg.lower() else 3 * (attempt + 1)
                time.sleep(wait)
                continue
            if e.code in (404, 409, 422):
                return {"__error__": e.code, "message": msg}
            raise
        except (urllib.error.URLError, TimeoutError):
            if attempt < tries - 1:
                time.sleep(3 * (attempt + 1))
                continue
            raise


def gql(query, variables):
    doc = http("https://api.github.com/graphql", {"query": query, "variables": variables})
    if doc.get("errors"):
        raise RuntimeError(json.dumps(doc["errors"])[:500])
    return doc["data"]


REFS = """
query($owner:String!,$name:String!,$after:String){ repository(owner:$owner,name:$name){
  nameWithOwner isPrivate isFork isArchived createdAt pushedAt
  parent { nameWithOwner }
  defaultBranchRef { name }
  refs(refPrefix:"refs/heads/",first:100,after:$after){
    pageInfo{hasNextPage endCursor}
    nodes{ name target{ ... on Commit { oid history(since:"%s"){ totalCount } } } }
  } } }""" % SINCE

HIST = """
query($owner:String!,$name:String!,$ref:String!,$after:String){ repository(owner:$owner,name:$name){
  ref(qualifiedName:$ref){ target{ ... on Commit {
    history(first:100,after:$after,since:"%s"){
      pageInfo{hasNextPage endCursor}
      nodes{ oid authoredDate committedDate additions deletions changedFilesIfAvailable message
        parents(first:2){ totalCount }
        author{ name email user{ login } }
        committer{ name email user{ login } }
        associatedPullRequests(first:3){ nodes{ number state mergedAt baseRefName headRefName author{ login } } }
      } } } } } } }""" % SINCE


def list_repos(owner):
    raw = subprocess.run(["gh", "repo", "list", owner, "--limit", "1000", "--json",
                          "nameWithOwner,pushedAt"], capture_output=True, text=True,
                         env=dict(os.environ, GH_TOKEN=TOKEN))
    rows = json.loads(raw.stdout or "[]")
    return [r["nameWithOwner"] for r in rows if (r.get("pushedAt") or "") >= SINCE]


def collect_repo(full):
    path = os.path.join(OUT, "repos", full.replace("/", "__") + ".json")
    if os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    owner, name = full.split("/")
    meta, branches, after = None, [], None
    while True:
        d = gql(REFS, {"owner": owner, "name": name, "after": after})["repository"]
        meta = meta or {k: d[k] for k in ("nameWithOwner", "isPrivate", "isFork",
                                          "isArchived", "createdAt", "pushedAt")}
        meta["parent"] = (d.get("parent") or {}).get("nameWithOwner")
        meta["default_branch"] = (d.get("defaultBranchRef") or {}).get("name")
        for n in d["refs"]["nodes"]:
            t = n.get("target") or {}
            branches.append({"name": n["name"], "head": t.get("oid"),
                             "count_2026": (t.get("history") or {}).get("totalCount", 0)})
        if not d["refs"]["pageInfo"]["hasNextPage"]:
            break
        after = d["refs"]["pageInfo"]["endCursor"]
    commits = {}
    # default branch first, so a commit is labelled with it when reachable from it
    order = sorted(branches, key=lambda b: (b["name"] != meta["default_branch"], b["name"]))
    for b in order:
        if not b["count_2026"]:
            continue
        after = None
        while True:
            d = gql(HIST, {"owner": owner, "name": name, "ref": "refs/heads/" + b["name"],
                           "after": after})
            h = d["repository"]["ref"]["target"]["history"]
            for c in h["nodes"]:
                row = commits.get(c["oid"])
                if row:
                    row["branches"].append(b["name"])
                    continue
                c["parents"] = c["parents"]["totalCount"]
                c["prs"] = c.pop("associatedPullRequests")["nodes"]
                c["branches"] = [b["name"]]
                commits[c["oid"]] = c
            if not h["pageInfo"]["hasNextPage"]:
                break
            after = h["pageInfo"]["endCursor"]
    doc = {"repo": meta, "branches": branches, "commits": list(commits.values())}
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh)
    return doc


def commit_files(full, sha):
    path = os.path.join(OUT, "commits", full.replace("/", "__") + "__" + sha + ".json")
    if os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    files, page = [], 1
    while True:
        d = http("https://api.github.com/repos/%s/commits/%s?per_page=300&page=%d"
                 % (full, sha, page))
        if "__error__" in d:
            files = None
            break
        got = [{"f": x["filename"], "s": x.get("status"), "a": x.get("additions", 0),
                "d": x.get("deletions", 0), "p": x.get("previous_filename"),
                "bin": "patch" not in x and x.get("changes", 0) == 0}
               for x in d.get("files", [])]
        files.extend(got)
        if len(got) < 300 or page >= 10:
            break
        page += 1
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(files, fh)
    return files


def collect_billing():
    """Premium requests and AI credits billed to the login and to each owner organization, month by month.
    Usage billed through another organization's Copilot licence never appears here: GitHub reports it
    only to that organization's admins and billing managers."""
    now = time.gmtime()
    months, y, m = [], int(SINCE[:4]), int(SINCE[5:7])
    while (y, m) <= (now.tm_year, now.tm_mon):
        months.append((y, m))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    accounts = []
    for owner in [o for o in OWNERS if "/" not in o]:
        is_user = owner.lower() == LOGIN.lower()
        base = "https://api.github.com/%s/%s/settings/billing" % ("users" if is_user else "organizations", owner)
        acct = {"owner": owner, "kind": "user" if is_user else "organization", "reports": {}}
        for kind in ("premium_request", "ai_credit"):
            rep = {"status": 200, "items": []}
            for y, m in months:
                try:
                    d = http("%s/%s/usage?year=%d&month=%d" % (base, kind, y, m), tries=1,
                             headers={"X-GitHub-Api-Version": "2026-03-10"})
                except urllib.error.HTTPError as e:
                    d = {"__error__": e.code}
                except (urllib.error.URLError, TimeoutError):
                    d = {"__error__": 0}
                if "__error__" in d:  # 404 means a missing scope or role; the report stays unread
                    rep = {"status": d["__error__"], "items": []}
                    break
                rep["items"] += [dict(it, month="%04d-%02d" % (y, m)) for it in d.get("usageItems") or []]
            acct["reports"][kind] = rep
        accounts.append(acct)
        print("billing %s: %s" % (owner, ", ".join("%s HTTP %d, %d rows" % (k, r["status"], len(r["items"]))
                                                   for k, r in acct["reports"].items())), flush=True)
    path = os.path.join(ROOT, ".work", "ai-ledger", "aux", "billing.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"checked": time.strftime("%Y-%m-%d"), "accounts": accounts}, fh, indent=1)


def main():
    if "--billing-only" in FLAGS:
        collect_billing()
        return
    repos = []
    for owner in OWNERS:
        if "/" in owner:
            repos.append(owner)
        else:
            repos.extend(list_repos(owner))
    print("repos:", len(repos), flush=True)
    docs = []
    for i, full in enumerate(repos, 1):
        try:
            doc = collect_repo(full)
            docs.append(doc)
            print("[%d/%d] %s commits=%d" % (i, len(repos), full, len(doc["commits"])), flush=True)
        except Exception as e:  # keep going; record the gap
            print("[%d/%d] %s ERROR %s" % (i, len(repos), full, e), flush=True)
    jobs = [(d["repo"]["nameWithOwner"], c["oid"]) for d in docs for c in d["commits"]
            if c["parents"] < 2]
    print("commit detail jobs:", len(jobs), flush=True)
    done = 0
    with cf.ThreadPoolExecutor(max_workers=8) as ex:
        for _ in ex.map(lambda j: commit_files(*j), jobs):
            done += 1
            if done % 200 == 0:
                print("details", done, "/", len(jobs), flush=True)
    collect_billing()
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
