#!/usr/bin/env python3
"""Build the AI ledger for the portfolio.

Inputs (private, gitignored):
  .work/ai-ledger/exports/*.json   one file per machine, from ai_ledger_export.py
  .work/ai-ledger/receipts/*.json  Usage Calc receipts from machines that were not exported (optional)
  .work/ai-ledger/github/          2026 commit history, from collect_github.py
  .work/ai-ledger/aux/             contribution counts and cloud-agent task list
Inputs (public): config/ai-ledger.json, catalog/snapshot.json,
  catalog/dispositions.json, catalog/exclusions.json

Outputs:
  catalog/ai-ledger.json                    public, privacy-limited aggregates
  .work/ai-ledger/microsoft-ledger.json     private; never published
  .work/ai-ledger/review.md                 private naming/classification review

Three lenses, never added together:
  written   lines models wrote through edit tools (measured on each machine)
  landed    lines added in 2026 commits Yorke made or directed (GitHub + local Git)
  inferred  landed lines assigned to a model: by commit trailer, by agent author,
            by joining the commit to the same repository's telemetry that week, or
            by a published receipt from a machine that was not exported
"""
import collections
import datetime as dt
import glob
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(ROOT, ".work", "ai-ledger")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ai_ledger_export import GENERATED, category, ext_of, norm_model  # noqa: E402


def read(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as fh:
        return json.load(fh)


CFG = read("config", "ai-ledger.json")
SNAP = read("catalog", "snapshot.json")
DISP = read("catalog", "dispositions.json")
EXCL = read("catalog", "exclusions.json")
SINCE = CFG["since"]
ME_LOGINS = {x.lower() for x in CFG["identity"]["logins"]}
ME_HASH = set(CFG["identity"]["emailSha256"])
MAIN_OWNERS = {x.lower() for x in CFG["ledgers"]["main"]["owners"]}
MS_OWNERS = {x.lower() for x in CFG["ledgers"]["microsoft"]["owners"]}
MS_REPOS = {x.lower() for x in CFG["ledgers"]["microsoft"].get("repos", [])}
JOIN_DAYS = int(CFG.get("joinWindowDays", 3))
DUPES = {k.lower(): v for k, v in DISP.get("duplicates", {}).items()}
SNAP_BY_REPO = {p["repo"].lower(): p for p in SNAP["projects"]}
HIDDEN = {k.lower() for k in DISP.get("withdrawn", {})}
HASHED = set(EXCL.get("sha256", []))
CATS = ("code", "docs", "data", "generated", "other")
ATTRIBUTABLE = ("code", "docs")

OPENAI_STUDY = [("mean", 2.9, 0.97, 11.0), ("median", 0.33, 0.002, 0.91), ("p90", 2.7, 1.0, 11.0)]
HOUSEHOLD_KWH_YEAR = 10500


def h16(email):
    return hashlib.sha256((email or "").strip().lower().encode()).hexdigest()[:16]


def canon(repo):
    r = (repo or "").strip()
    return DUPES.get(r.lower(), r)


def ledger_of(repo):
    r = (repo or "").lower()
    if r in ("", "unknown", "none"):
        return "unattributed"
    if r == "scratch":
        return "scratch"
    if r.startswith("local:"):
        return "offgithub"
    owner = r.split("/", 1)[0]
    if owner in MS_OWNERS or r in MS_REPOS:
        return "microsoft"
    if owner in MAIN_OWNERS:
        return "main"
    return "external"


VENDOR_RULES = [
    ("Anthropic", re.compile(r"^claude")), ("OpenAI", re.compile(r"^(gpt|o\d|codex|chatgpt)")),
    ("xAI", re.compile(r"^grok")), ("Google", re.compile(r"^gemini")),
    ("Microsoft AI", re.compile(r"^(mai|phi)")), ("Mistral", re.compile(r"^(ministral|mistral)")),
]
SPECIAL = {
    "copilot-unrecorded": ("Copilot, model unknown", "Unrecorded"),
    "claude-unrecorded": ("Claude, model unknown", "Anthropic"),
    "copilot-coding-agent": ("Cloud agent, model unknown", "Unrecorded"),
    "ai-autofix": ("Copilot Autofix", "Unrecorded"),
    "none": ("No AI evidence", "None"),
}


def clean_model(m):
    m = norm_model(m)
    m = re.sub(r"\(.*?\)", "", m).strip("-")
    m = re.sub(r"-(1m|1m-internal|internal|preview|latest)$", "", m)
    return m


def vendor_of(m):
    if m in SPECIAL:
        return SPECIAL[m][1]
    if m.endswith("-unrecorded"):
        m = m[:-len("-unrecorded")]
    for v, pat in VENDOR_RULES:
        if pat.search(m):
            return v
    return "Other"


def model_label(m):
    if m in SPECIAL:
        return SPECIAL[m][0]
    if m.endswith("-unrecorded"):
        return m[:-len("-unrecorded")].capitalize() + ", model unknown"
    p = m.split("-")
    cap = lambda s: s if re.match(r"^\d", s) else s.capitalize()
    if p[0] == "gpt" and len(p) > 1:
        return "GPT-" + p[1] + "".join(" " + cap(x) for x in p[2:])
    if p[0] == "claude":
        return "Claude " + " ".join(cap(x) for x in p[1:])
    if p[0] in ("grok", "gemini", "mistral", "ministral"):
        return p[0].capitalize() + " " + " ".join(cap(x) for x in p[1:])
    if p[0] == "mai":
        return "MAI " + " ".join(cap(x) for x in p[1:])
    return m


# ------------------------------------------------------------------ naming policy

REPO_META = {}
PR_AGENTS = {}
SQUASHED = collections.Counter()


def nameable(repo):
    r = (repo or "").lower()
    if not r or "/" not in r or r.startswith("local:"):
        return False
    if hashlib.sha256(r.encode()).hexdigest() in HASHED:
        return False
    if r in SNAP_BY_REPO:
        return True
    if r in HIDDEN:
        return False
    meta = REPO_META.get(r)
    return bool(meta) and meta.get("isPrivate") is False


def repo_public(repo):
    r = repo.lower()
    p = SNAP_BY_REPO.get(r)
    meta = REPO_META.get(r) or {}
    return {
        "name": meta.get("nameWithOwner") or repo,
        "project": p["id"] if p else None,
        "title": p["title"] if p else None,
        "url": None if (p and p.get("sourceVisibility") == "private") or meta.get("isPrivate") else
        "https://github.com/" + (meta.get("nameWithOwner") or repo),
    }


# ------------------------------------------------------------------ exports

def load_exports():
    files = sorted(glob.glob(os.path.join(WORK, "exports", "*.json")))
    exports = []
    for f in files:
        with open(f, encoding="utf-8") as fh:
            d = json.load(fh)
        if d.get("schema") != "ai-ledger-export/1":
            print("skip %s: unknown schema" % f)
            continue
        if d.get("contains_prompt_text"):
            raise SystemExit("refusing %s: it says it contains prompt text" % f)
        d["_file"] = os.path.basename(f)
        exports.append(d)
    # One label per machine, ordered by first recorded activity.
    def first(d):
        vals = [c.get("first") for c in d.get("coverage", {}).values() if isinstance(c, dict) and c.get("first")]
        return min(vals) if vals else "9999"
    by_machine = collections.OrderedDict()
    for d in sorted(exports, key=first):
        by_machine.setdefault(d["machine"]["label"], []).append(d)
    labels = {}
    for i, m in enumerate(by_machine):
        labels[m] = "Machine " + chr(ord("A") + i)
    # Keep each (source, session) from the export that recorded it most fully.
    weight = collections.Counter()
    for i, d in enumerate(exports):
        for key in ("edits", "usage", "vscode_requests"):
            for r in d.get(key, []):
                weight[(i, skey(r, d))] += 1
    owner = {}
    for (i, k), n in weight.items():
        if k not in owner or n > weight[(owner[k], k)]:
            owner[k] = i
    rows = {"edits": [], "usage": [], "vscode_requests": [], "commits": []}
    seen_sha = set()
    for i, d in enumerate(exports):
        mlabel = labels[d["machine"]["label"]]
        for key in ("edits", "usage", "vscode_requests"):
            for r in d.get(key, []):
                if owner.get(skey(r, d)) == i:
                    rows[key].append(dict(r, machine=mlabel))
        for c in d.get("commits", []):
            if c["sha"] not in seen_sha:
                seen_sha.add(c["sha"])
                rows["commits"].append(dict(c, machine=mlabel))
    machines = []
    for m, ds in by_machine.items():
        cov = {}
        for d in ds:
            for src, c in d.get("coverage", {}).items():
                if isinstance(c, dict):
                    cov[src] = c
        machines.append({"label": labels[m], "exported": max(d["generated_at"] for d in ds),
                         "os": ds[0]["machine"].get("os"), "coverage": cov})
    return rows, machines


def skey(r, d):
    sid = r["session"]
    if sid == "stats-cache":
        sid = "stats-cache@" + d["machine"]["label"]
    return (r["source"], sid)


# ------------------------------------------------------------------ published receipts

CONTRIB_FORMATS = ("usage-calc-contribution", "mbd-usage-contribution")


def receipt_repo(repo, project):
    """Usage Calc receipts name a repository, or only a project folder; match the latter to a crawled repo."""
    if repo and "/" in repo:
        return canon(repo)
    names = [m["nameWithOwner"] for k, m in REPO_META.items() if k.split("/", 1)[1] == (project or "").lower()]
    return canon(names[0]) if len(names) == 1 else "unknown"


def load_receipts(measured_sessions):
    """Usage Calc receipts from machines that have not been exported: requests, tokens and list price
    by model and day (no lines). Sessions already measured by an export are skipped, so a receipt
    can never double-count work this ledger has already seen."""
    out, info = [], {"files": 0, "sessions": 0, "skipped_measured": 0, "skipped_merged": 0}
    for f in sorted(glob.glob(os.path.join(WORK, "receipts", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            d = json.load(fh)
        if d.get("contains_prompt_text") is True:
            raise SystemExit("refusing %s: it says it contains prompt text" % f)
        info["files"] += 1
        if d.get("schema") == "copilot-usage/1":
            sid = (d.get("session") or {}).get("id")
            if d.get("fleet"):  # a project-wide receipt already merged across machines: totals are not one session's
                info["skipped_merged"] += 1
                continue
            if not sid or sid in measured_sessions:
                info["skipped_measured"] += 1
                continue
            repo = receipt_repo((d.get("project") or {}).get("repository"), (d.get("project") or {}).get("name"))
            models = [m for m in d.get("models") or [] if m.get("requests")]
            total_req = sum(m["requests"] for m in models) or 1
            total_nano = sum(m.get("nano_aiu", 0) for m in models) or 1
            # Days carry requests and price but not the model mix, so each day takes the session's mix.
            for day in (d.get("days") or {}).get("rows") or []:
                if not (SINCE <= day["date"]):
                    continue
                for m in models:
                    rs, ns = m["requests"] / total_req, m.get("nano_aiu", 0) / total_nano
                    out.append({"session": sid, "day": day["date"], "model": clean_model(m["model"]), "repo": repo,
                                "requests": day["requests"] * rs, "nano_aiu": day.get("nano_aiu", 0) * ns,
                                **{k: m.get(k, 0) * day["requests"] / total_req
                                   for k in ("input", "output", "cache_read", "cache_write", "reasoning", "duration_ms")}})
            info["sessions"] += 1
        elif d.get("format") in CONTRIB_FORMATS:
            sid = d.get("session_id")
            if not sid or sid in measured_sessions:
                info["skipped_measured"] += 1
                continue
            repo = receipt_repo(d.get("repository"), d.get("project"))
            col = {name: i for i, name in enumerate(d.get("columns") or [])}
            for row in d.get("requests") or []:
                day = dt.datetime.fromtimestamp(row[col["ts"]]).astimezone().date().isoformat()
                if not (SINCE <= day):
                    continue
                out.append({"session": sid, "day": day, "model": clean_model(row[col["model"]]), "repo": repo,
                            "requests": 1, "nano_aiu": row[col["nano"]],
                            **{k: row[col[k]] for k in ("input", "output", "cache_read", "cache_write", "reasoning",
                                                        "duration_ms") if k in col}})
            info["sessions"] += 1
        else:
            print("skip receipt %s: unknown format" % os.path.basename(f))
    return out, info


# ------------------------------------------------------------------ GitHub history

TRAILER = re.compile(r"^\s*co-authored-by:\s*(.+?)\s*<([^>]*)>\s*$", re.I | re.M)
AGENTS = [
    ("copilot-coding-agent", re.compile(r"copilot-swe-agent|198982749\+copilot", re.I)),
    ("ai-autofix", re.compile(r"autofix", re.I)),
    ("copilot", re.compile(r"\bcopilot\b|223556219\+copilot", re.I)),
    ("claude", re.compile(r"claude|anthropic", re.I)),
    ("codex", re.compile(r"\bcodex\b|chatgpt|openai", re.I)),
    ("cursor", re.compile(r"cursor", re.I)),
    ("gemini", re.compile(r"gemini|jules", re.I)),
    ("devin", re.compile(r"devin", re.I)),
]
BOTS = re.compile(r"dependabot|github-actions|renovate|microsoft-github-operations|\[bot\]", re.I)


def agent_of(*idents):
    for ident in idents:
        if not ident:
            continue
        for name, pat in AGENTS:
            if pat.search(ident):
                return name
    return None


def ident(p):
    p = p or {}
    return p.get("name") or "", p.get("email") or "", ((p.get("user") or {}).get("login") or "")


def is_me(name, email, login):
    return login.lower() in ME_LOGINS or h16(email) in ME_HASH


def trailer_model(name):
    n = re.sub(r"\(.*?\)", "", name).strip()
    if re.fullmatch(r"(?i)claude( code)?", n):
        return "claude-unrecorded"
    if re.match(r"(?i)claude\s+\w+", n):
        return clean_model(n)
    return None


def load_github():
    commits, humans = {}, collections.defaultdict(set)
    for f in sorted(glob.glob(os.path.join(WORK, "github", "repos", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            d = json.load(fh)
        meta = d["repo"]
        REPO_META[meta["nameWithOwner"].lower()] = meta
        name = meta["nameWithOwner"]
        repo = canon(name)
        default = meta.get("default_branch")
        for c in d["commits"]:
            if c["parents"] > 1 or not (SINCE <= c["authoredDate"][:10]):
                continue
            an, ae, al = ident(c["author"])
            # A branch-only commit whose pull request was merged into the default branch reached it through
            # a squash or rebase commit with a new SHA. Count that commit, not the original, but remember
            # if an agent wrote the original.
            merged = [p for p in c.get("prs") or [] if p.get("mergedAt") and p.get("baseRefName") == default]
            if default and default not in (c.get("branches") or []) and merged:
                a = agent_of(an, ae, al)
                for p in merged:
                    if a:
                        PR_AGENTS.setdefault((repo.lower(), p.get("number")), a)
                SQUASHED[repo.lower()] += 1
                continue
            prev = commits.get(c["oid"])
            if prev and (prev["fetched_from"].lower() == repo.lower() or name.lower() != repo.lower()):
                continue  # keep the copy fetched from the canonical repository
            commits[c["oid"]] = {"repo": repo, "fetched_from": name, "c": c,
                                 "on_default": not default or default in (c.get("branches") or [])}
            if not is_me(an, ae, al) and not agent_of(an, ae, al) and not BOTS.search(an + ae + al):
                humans[repo.lower()].add(h16(ae) or an)
    return commits, humans


def commit_files(fetched_from, sha):
    p = os.path.join(WORK, "github", "commits", fetched_from.replace("/", "__") + "__" + sha + ".json")
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as fh:
        return json.load(fh)


def classify_commit(repo, c, humans):
    an, ae, al = ident(c["author"])
    cn, ce, cl = ident(c["committer"])
    msg = c.get("message") or ""
    trailers = TRAILER.findall(msg)
    t_agents = [(agent_of(n, e), trailer_model(n)) for n, e in trailers if agent_of(n, e)]
    t_me = any(h16(e) in ME_HASH or re.search(r"\b(%s)\b" % "|".join(map(re.escape, ME_LOGINS)), e, re.I)
               for n, e in trailers)
    author_me = is_me(an, ae, al)
    committer_me = is_me(cn, ce, cl)
    a_agent = agent_of(an, ae, al)
    c_agent = None if cn == "GitHub" else agent_of(cn, ce, cl)
    if BOTS.search(an + " " + ae + " " + al) and not a_agent:
        return None
    owner = repo.split("/", 1)[0].lower()
    pr_me = any(((pr.get("author") or {}).get("login") or "").lower() in ME_LOGINS for pr in c.get("prs") or [])
    if author_me:
        label = "ai-coauthored" if t_agents else "self"
    elif a_agent or c_agent:
        others = humans.get(repo.lower(), set())
        if not (t_me or committer_me or pr_me or owner == "yorkerhodes3" or not others):
            return None
        label = "agent"
    else:
        return None
    agent = a_agent or c_agent or (t_agents[0][0] if t_agents else None)
    if not agent:
        for pr in c.get("prs") or []:
            inherited = PR_AGENTS.get((repo.lower(), pr.get("number")))
            if inherited:
                agent = inherited
                label = "ai-coauthored" if label == "self" else label
                break
    models = sorted({m for a, m in t_agents if m})
    return {"label": label, "agent": agent, "trailer_models": models, "via_github": cn == "GitHub"}


UPLOAD = re.compile(r"^(add files via upload|upload(ed)? files?)\b", re.I)


def commit_lines(rec):
    files = commit_files(rec["fetched_from"], rec["c"]["oid"])
    cats = {k: [0, 0] for k in CATS}
    exts = collections.Counter()
    # Files added through GitHub's web uploader were written elsewhere (here, mostly converted SEC filings):
    # they landed, but as material, so they count as data and are never attributed to a model.
    uploaded = bool(UPLOAD.match(rec["c"].get("message") or "")) and \
        ((rec["c"].get("committer") or {}).get("name") == "GitHub")
    if files is None:
        cats["other"] = [rec["c"].get("additions") or 0, rec["c"].get("deletions") or 0]
        return cats, exts, True, 0
    up = 0
    for f in files:
        ex = ext_of(f["f"])
        k = category(f["f"], ex)
        if uploaded and k != "generated":
            k = "data"
            up += f["a"]
        cats[k][0] += f["a"]
        cats[k][1] += f["d"]
        if k != "generated":
            exts[ex] += f["a"]
    return cats, exts, False, up


# ------------------------------------------------------------------ build

def month(day):
    return day[:7]


def days_between(a, b):
    return (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days


def build():
    rows, machines = load_exports()
    gh_commits, humans = load_github()
    measured = {r["session"] for key in ("edits", "usage", "vscode_requests") for r in rows[key]}
    receipts, receipt_info = load_receipts(measured)
    today = dt.date.today().isoformat()
    window = {"since": SINCE, "until": today}
    receipts = [r for r in receipts if r["day"] <= today]
    for r in receipts:
        r["ledger"] = ledger_of(r["repo"])

    # ---- lens 1: lines written (telemetry)
    edits = []
    for r in rows["edits"]:
        if not (SINCE <= r["day"] <= today):
            continue
        r = dict(r, repo=canon(r["repo"]), model=clean_model(r["model"]))
        # Exports keep the path-based "generated" verdict; everything else is re-read from the extension
        # so a machine exported with older rules is categorised like the rest.
        if r["cat"] != "generated":
            r["cat"] = category("", r["ext"])
        r["ledger"] = ledger_of(r["repo"])
        edits.append(r)

    def written(led):
        es = [e for e in edits if e["ledger"] == led]
        by_model = collections.defaultdict(lambda: {"added": 0, "removed": 0, "calls": 0, "cats": collections.Counter(),
                                                    "sources": collections.Counter(), "days": set(), "sessions": set(),
                                                    "first": None, "last": None})
        by_month = collections.defaultdict(collections.Counter)
        by_month_src = collections.defaultdict(collections.Counter)
        by_cat, by_ext, by_source = collections.Counter(), collections.Counter(), collections.Counter()
        by_repo = collections.defaultdict(collections.Counter)
        by_day = collections.Counter()
        sub = undone = ranges = removed = gen = 0
        for e in es:
            if e["cat"] == "generated":
                gen += e["added"]
                continue
            m = by_model[e["model"]]
            m["added"] += e["added"]
            m["removed"] += e["removed"]
            m["calls"] += e["calls"]
            m["cats"][e["cat"]] += e["added"]
            m["sources"][e["source"]] += e["added"]
            m["days"].add(e["day"])
            m["sessions"].add((e["source"], e["session"]))
            m["first"] = min(m["first"] or e["day"], e["day"])
            m["last"] = max(m["last"] or e["day"], e["day"])
            by_month[month(e["day"])][e["model"]] += e["added"]
            by_month_src[month(e["day"])][e["source"]] += e["added"]
            by_cat[e["cat"]] += e["added"]
            if e["cat"] != "generated":
                by_ext[e["ext"]] += e["added"]
            by_source[e["source"]] += e["added"]
            by_repo[e["repo"]][e["model"]] += e["added"]
            by_day[e["day"]] += e["added"]
            sub += e.get("sub_added", 0)
            undone += e.get("undone_added", 0)
            ranges += e.get("range_added", 0)
            removed += e["removed"]
        total = sum(v["added"] for v in by_model.values())
        return {"rows": es, "by_model": by_model, "by_month": by_month, "by_month_src": by_month_src,
                "by_cat": by_cat, "by_ext": by_ext,
                "by_source": by_source, "by_repo": by_repo, "by_day": by_day, "total": total,
                "removed": removed, "sub": sub, "undone": undone, "ranges": ranges, "generated": gen,
                "sessions": {(e["source"], e["session"]) for e in es}}

    W = {led: written(led) for led in ("main", "microsoft", "offgithub", "external", "scratch", "unattributed")}

    # ---- spend (Copilot CLI is priced per request; VS Code reports credits on newer requests)
    session_ledger = {}
    tally = collections.defaultdict(collections.Counter)
    for e in edits:
        tally[(e["source"], e["session"])][e["ledger"]] += e["added"] or 1
    for k, c in tally.items():
        session_ledger[k] = c.most_common(1)[0][0]

    def usage_ledger(r):
        led = session_ledger.get((r["source"], r["session"]))
        return led or ledger_of(canon(r["repo"]))

    def spend(led):
        cli = collections.defaultdict(collections.Counter)
        for r in rows["usage"]:
            if not (SINCE <= r["day"] <= today) or usage_ledger(r) != led:
                continue
            m = clean_model(r["model"])
            key = (r["source"], m)
            for f in ("requests", "nano_aiu", "input", "output", "cache_read", "cache_write", "reasoning", "duration_ms"):
                cli[key][f] += r.get(f, 0) or 0
        vs = collections.defaultdict(collections.Counter)
        for r in rows["vscode_requests"]:
            if not (SINCE <= r["day"] <= today) or usage_ledger(r) != led:
                continue
            m = clean_model(r["model"])
            for f in ("requests", "multiplier", "credits", "credits_known", "prompt_tokens", "output_tokens",
                      "elapsed_ms", "tool_rounds"):
                vs[m][f] += r.get(f, 0) or 0
        rc = collections.defaultdict(collections.Counter)
        for r in receipts:
            if r["ledger"] != led:
                continue
            for f in ("requests", "nano_aiu", "input", "output", "cache_read", "cache_write", "reasoning", "duration_ms"):
                rc[r["model"]][f] += r.get(f, 0) or 0
        return cli, vs, rc

    # ---- lens 2: lines landed (GitHub + local-only commits)
    landed = []
    for sha, rec in gh_commits.items():
        c = rec["c"]
        day = c["authoredDate"][:10]
        if not (SINCE <= day <= today):
            continue
        cls = classify_commit(rec["repo"], c, humans)
        if not cls:
            continue
        cats, exts, approx, uploaded = commit_lines(rec)
        landed.append({"sha": sha, "repo": rec["repo"], "ledger": ledger_of(rec["repo"]), "day": day,
                       "cats": cats, "exts": exts, "approx": approx, "where": "github",
                       "uploaded": uploaded, "on_default": rec["on_default"], **cls})
    gh_shas = set(gh_commits)
    last_gh_day = collections.defaultdict(str)
    for rec in gh_commits.values():
        k = rec["repo"].lower()
        last_gh_day[k] = max(last_gh_day[k], rec["c"]["authoredDate"][:10])
    for c in rows["commits"]:
        if c["sha"] in gh_shas or not (SINCE <= c["day"] <= today):
            continue
        repo = canon(c["repo"])
        # Pushed commits are already in the GitHub crawl unless their remote was not crawled.
        if c["pushed"] and repo.lower() in REPO_META:
            continue
        me = c["author_hash"] in ME_HASH
        if not (me or c.get("agent")) or c.get("bot"):
            continue
        cats = {k: list(c["cats"].get(k, [0, 0])) for k in CATS}
        # A local-only commit older than the repository's last GitHub commit is most likely a
        # branch that was squash-merged or rebased (new SHA, same content), not unpushed work.
        dup = (not c["pushed"]) and repo.lower() in REPO_META and c["day"] <= last_gh_day[repo.lower()]
        landed.append({"sha": c["sha"], "repo": repo, "ledger": ledger_of(repo), "day": c["day"],
                       "cats": cats, "exts": collections.Counter(), "approx": False, "dup": dup,
                       "where": "github" if c["pushed"] else "local", "uploaded": 0, "on_default": True,
                       "via_github": False,
                       "label": "self" if me and not c.get("agent") else ("ai-coauthored" if me else "agent"),
                       "agent": c.get("agent"), "trailer_models": []})

    # ---- lens 3: model attribution for landed lines (code and prose only; data and assets are not typed by a model)
    tele = collections.defaultdict(collections.Counter)
    for e in edits:
        if e["cat"] in ATTRIBUTABLE:
            tele[(e["repo"].lower(), e["day"])][e["model"]] += e["added"]
    # Published receipts from machines that were not exported: request share by model, per repository-day.
    rpool = collections.defaultdict(collections.Counter)
    for r in receipts:
        rpool[(r["repo"].lower(), r["day"])][r["model"]] += r["requests"]
    # Claude Code's statistics cache outlives its transcripts: output tokens by model and day, no repository.
    cstats, cmsgs = collections.defaultdict(collections.Counter), collections.Counter()
    for r in rows["usage"]:
        if r["source"] != "claude-code" or r["session"] != "stats-cache" or not (SINCE <= r["day"] <= today):
            continue
        m = clean_model(r["model"])
        if m == "unknown":
            cmsgs[r["day"]] += r.get("requests", 0) or 0
        elif r.get("output"):
            cstats[r["day"]][m] += r["output"]

    def attribute(cm):
        L = sum(cm["cats"][k][0] for k in ATTRIBUTABLE)
        if not L:
            return {}, "empty"
        if cm["trailer_models"] == ["claude-unrecorded"]:
            # A bare "Claude" trailer comes from Claude Code: take the model that produced most of its output
            # in the same join window.
            pool = collections.Counter()
            d0 = dt.date.fromisoformat(cm["day"])
            for k in range(JOIN_DAYS + 1):
                pool.update(cstats.get((d0 - dt.timedelta(days=k)).isoformat(), {}))
            if pool:
                return {pool.most_common(1)[0][0]: L}, "stats"
        if cm["trailer_models"]:
            share = L / len(cm["trailer_models"])
            return {m: share for m in cm["trailer_models"]}, "trailer"
        if cm["agent"] == "copilot-coding-agent":
            return {"copilot-coding-agent": L}, "agent"
        if cm["agent"] == "ai-autofix":
            return {"ai-autofix": L}, "agent"
        pool = collections.Counter()
        d0 = dt.date.fromisoformat(cm["day"])
        for k in range(JOIN_DAYS + 1):
            pool.update(tele.get((cm["repo"].lower(), (d0 - dt.timedelta(days=k)).isoformat()), {}))
        if pool:
            tot = sum(pool.values())
            return {m: L * v / tot for m, v in pool.items()}, "joined"
        for k in range(JOIN_DAYS + 1):
            pool.update(rpool.get((cm["repo"].lower(), (d0 - dt.timedelta(days=k)).isoformat()), {}))
        if pool:
            tot = sum(pool.values())
            return {m: L * v / tot for m, v in pool.items()}, "receipt"
        if cm["agent"] == "claude":
            return {"claude-unrecorded": L}, "trailer"
        if cm["agent"] in ("copilot",):
            return {"copilot-unrecorded": L}, "trailer"
        if cm["agent"]:
            return {cm["agent"] + "-unrecorded": L}, "agent"
        return {"none": L}, "none"

    for cm in landed:
        cm["attr"], cm["basis"] = attribute(cm)

    def landed_summary(led):
        cs = [c for c in landed if c["ledger"] == led and c["where"] == "github"]
        local = [c for c in landed if c["ledger"] == led and c["where"] == "local"]
        tot = {k: [0, 0] for k in CATS}
        by_month = collections.defaultdict(lambda: {"commits": 0, "added": 0, "removed": 0, "attributable": 0,
                                                    "basis": collections.Counter(), "cats": collections.Counter()})
        by_label, by_basis, by_where = collections.Counter(), collections.Counter(), collections.Counter()
        by_repo = collections.defaultdict(lambda: {"commits": 0, "added": 0, "removed": 0, "attributable": 0,
                                                   "models": collections.Counter()})
        attr = collections.Counter()
        attr_month = collections.defaultdict(collections.Counter)
        agents = collections.Counter()
        exts = collections.Counter()
        uploaded, unmerged = 0, [0, 0]
        for c in cs:
            add = sum(v[0] for k, v in c["cats"].items() if k != "generated")
            rem = sum(v[1] for k, v in c["cats"].items() if k != "generated")
            att = sum(c["cats"][k][0] for k in ATTRIBUTABLE)
            for k in CATS:
                tot[k][0] += c["cats"][k][0]
                tot[k][1] += c["cats"][k][1]
            mo = by_month[month(c["day"])]
            mo["commits"] += 1
            mo["added"] += add
            mo["removed"] += rem
            mo["attributable"] += att
            mo["basis"][c["basis"]] += att
            for k in CATS:
                mo["cats"][k] += c["cats"][k][0]
            by_label[c["label"]] += add
            by_basis[c["basis"]] += att
            by_where[c["where"]] += add
            rp = by_repo[c["repo"]]
            rp["commits"] += 1
            rp["added"] += add
            rp["removed"] += rem
            rp["attributable"] += att
            for m, v in c["attr"].items():
                attr[m] += v
                attr_month[month(c["day"])][m] += v
                rp["models"][m] += v
            if c["agent"]:
                agents[c["agent"]] += 1
            exts.update(c["exts"])
            uploaded += c.get("uploaded", 0)
            if not c.get("on_default", True):
                unmerged[0] += 1
                unmerged[1] += add
        return {"commits": cs, "tot": tot, "by_month": by_month, "by_label": by_label, "by_basis": by_basis,
                "by_where": by_where, "by_repo": by_repo, "attr": attr, "attr_month": attr_month,
                "agents": agents, "exts": exts, "uploaded": uploaded, "unmerged": unmerged,
                "squashed": sum(n for r, n in SQUASHED.items() if ledger_of(r) == led),
                "local": {"commits": sum(1 for c in local if not c.get("dup")),
                          "added": sum(sum(v[0] for k, v in c["cats"].items() if k != "generated")
                                       for c in local if not c.get("dup")),
                          "repos": len({c["repo"] for c in local if not c.get("dup")}),
                          "dup_commits": sum(1 for c in local if c.get("dup")),
                          "by_repo": collections.Counter({c["repo"]: 0 for c in local})}}

    L = {led: landed_summary(led) for led in ("main", "microsoft", "offgithub", "external")}

    return {"rows": rows, "machines": machines, "W": W, "L": L, "spend": spend, "window": window,
            "landed": landed, "receipts": receipts, "receipt_info": receipt_info,
            "claude_stats": {"by_day": cstats, "messages": cmsgs},
            "telemetry_months": {month(e["day"]) for e in edits} |
            {month(r["day"]) for r in rows["usage"] + rows["vscode_requests"] if SINCE <= r["day"] <= today} |
            {month(r["day"]) for r in receipts}}


# ------------------------------------------------------------------ serialise

def months_in(window):
    y, m = int(window["since"][:4]), int(window["since"][5:7])
    end = window["until"][:7]
    out = []
    while "%04d-%02d" % (y, m) <= end:
        out.append("%04d-%02d" % (y, m))
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


def usd(nano):
    return nano / 1e11


def public_ledger(B, led="main"):
    W, Lg, window = B["W"][led], B["L"][led], B["window"]
    months = months_in(window)
    cli, vs, rc = B["spend"](led)

    models = []
    for m, v in sorted(W["by_model"].items(), key=lambda kv: -kv[1]["added"]):
        models.append({
            "id": m, "label": model_label(m), "vendor": vendor_of(m),
            "added": v["added"], "removed": v["removed"], "calls": v["calls"],
            "sessions": len(v["sessions"]), "days": len(v["days"]), "first": v["first"], "last": v["last"],
            "cats": {k: v["cats"].get(k, 0) for k in CATS},
            "sources": dict(v["sources"]),
        })
    vendors = collections.Counter()
    for m in models:
        vendors[m["vendor"]] += m["added"]

    repo_rows, unlisted = [], {"repos": 0, "added": 0}
    for repo, cnt in sorted(W["by_repo"].items(), key=lambda kv: -sum(kv[1].values())):
        added = sum(cnt.values())
        if nameable(repo):
            top = cnt.most_common(3)
            repo_rows.append(dict(repo_public(repo), added=added,
                                  models=[{"id": m, "label": model_label(m), "vendor": vendor_of(m), "added": n}
                                          for m, n in top]))
        else:
            unlisted["repos"] += 1
            unlisted["added"] += added

    ext_rows = [{"ext": e, "added": n} for e, n in W["by_ext"].most_common(14)]
    peak_day = max(W["by_day"].items(), key=lambda kv: kv[1]) if W["by_day"] else (None, 0)

    # spend
    cli_rows, cli_tot = [], collections.Counter()
    for (src, m), v in sorted(cli.items(), key=lambda kv: -kv[1]["nano_aiu"]):
        cli_tot.update(v)
        if src != "copilot-cli":
            continue
        written_cli = W["by_model"].get(m, {}).get("sources", {}).get("copilot-cli", 0) if m in W["by_model"] else 0
        cli_rows.append({"id": m, "label": model_label(m), "vendor": vendor_of(m), "requests": v["requests"],
                         "usd": round(usd(v["nano_aiu"]), 2),
                         "tokens": v["input"] + v["output"] + v["cache_write"],
                         "input": v["input"], "output": v["output"], "cache_read": v["cache_read"],
                         "cache_write": v["cache_write"], "reasoning": v["reasoning"],
                         "hours": round(v["duration_ms"] / 3.6e6, 2), "written": written_cli,
                         "usd_per_kloc": round(usd(v["nano_aiu"]) / (written_cli / 1000), 2) if written_cli >= 500 else None})
    cli_requests = sum(r["requests"] for r in cli_rows)
    cli_usd = round(sum(usd(v["nano_aiu"]) for (s, m), v in cli.items() if s == "copilot-cli"), 2)
    claude_stats = {m: v for (s, m), v in cli.items() if s == "claude-code"}
    vs_rows = [{"id": m, "label": model_label(m), "vendor": vendor_of(m), "requests": int(v["requests"]),
                "credits": round(v["credits"], 1), "credits_known": int(v["credits_known"]),
                "premium": round(v["multiplier"], 1), "output_tokens": int(v["output_tokens"]),
                "written": W["by_model"].get(m, {}).get("sources", {}).get("vscode", 0) if m in W["by_model"] else 0}
               for m, v in sorted(vs.items(), key=lambda kv: -kv[1]["requests"])]

    rc_rows = [{"id": m, "label": model_label(m), "vendor": vendor_of(m), "requests": round(v["requests"]),
                "usd": round(usd(v["nano_aiu"]), 2), "cache_read": round(v["cache_read"])}
               for m, v in sorted(rc.items(), key=lambda kv: -kv[1]["nano_aiu"])]
    rc_requests = sum(r["requests"] for r in rc_rows)
    rc_usd = round(sum(usd(v["nano_aiu"]) for v in rc.values()), 2)
    rc_days = sorted({r["day"] for r in B["receipts"] if r["ledger"] == led})
    vs_credits = sum(v["credits"] for v in vs.values())
    model_requests = cli_requests + rc_requests

    resources = []
    for name, wh, dc, grid in OPENAI_STUDY:
        resources.append({"scenario": name, "wh_per_request": wh, "kwh": round(model_requests * wh / 1000, 1),
                          "dc_water_l": round(model_requests * dc / 1000, 1),
                          "grid_water_l": round(model_requests * grid / 1000, 1)})

    # landed
    tot = Lg["tot"]
    land_add = sum(v[0] for k, v in tot.items() if k != "generated")
    land_att = sum(tot[k][0] for k in ATTRIBUTABLE)
    attr = Lg["attr"]
    attr_rows = [{"id": m, "label": model_label(m), "vendor": vendor_of(m), "added": round(v)}
                 for m, v in attr.most_common() if round(v) > 0]
    land_repo_rows, land_unlisted = [], {"repos": 0, "commits": 0, "added": 0}
    for repo, v in sorted(Lg["by_repo"].items(), key=lambda kv: -kv[1]["added"]):
        if nameable(repo):
            land_repo_rows.append(dict(repo_public(repo), commits=v["commits"], added=v["added"], removed=v["removed"],
                                       attributable=v["attributable"],
                                       top_model=(lambda t: {"id": t[0], "label": model_label(t[0]), "vendor": vendor_of(t[0])}
                                                  if t else None)(v["models"].most_common(1)[0] if v["models"] else None)))
        else:
            land_unlisted["repos"] += 1
            land_unlisted["commits"] += v["commits"]
            land_unlisted["added"] += v["added"]

    month_rows = []
    for mo in months:
        wm = W["by_month"].get(mo, collections.Counter())
        lm = Lg["by_month"].get(mo)
        am = Lg["attr_month"].get(mo, collections.Counter())
        vend = collections.Counter()
        for m, n in wm.items():
            vend[vendor_of(m)] += n
        avend = collections.Counter()
        for m, n in am.items():
            avend[vendor_of(m)] += n
        month_rows.append({
            "month": mo, "written": sum(wm.values()), "written_by_vendor": dict(vend),
            "written_by_source": dict(W["by_month_src"].get(mo, {})),
            "telemetry": mo in B["telemetry_months"],
            "top_model": (lambda t: {"id": t[0], "label": model_label(t[0])} if t else None)(wm.most_common(1)[0] if wm else None),
            "landed": lm["added"] if lm else 0, "landed_attributable": lm["attributable"] if lm else 0,
            "commits": lm["commits"] if lm else 0,
            "landed_cats": {k: (lm["cats"].get(k, 0) if lm else 0) for k in CATS},
            "landed_basis": {k: round(v) for k, v in (lm["basis"] if lm else {}).items()},
            "landed_by_vendor": {k: round(v) for k, v in avend.items()},
        })

    sources_written = dict(W["by_source"])
    explained = sum(v for k, v in Lg["by_basis"].items() if k in ("trailer", "agent", "joined", "receipt", "stats"))
    return {
        "written": {
            "added": W["total"], "removed": W["removed"], "net": W["total"] - W["removed"],
            "generated_added": W["generated"], "code_added": W["by_cat"].get("code", 0),
            "sessions": len(W["sessions"]), "models": len(models), "days": len(W["by_day"]),
            "calls": sum(m["calls"] for m in models),
            "peak_day": {"day": peak_day[0], "added": peak_day[1]},
            "subagent_added": W["sub"], "undone_added": W["undone"], "range_measured_added": W["ranges"],
            "by_model": models, "by_vendor": [{"vendor": v, "added": n} for v, n in vendors.most_common()],
            "by_category": {k: W["by_cat"].get(k, 0) for k in CATS},
            "by_language": ext_rows, "by_source": sources_written,
            "by_repo": repo_rows[:16], "repos_named": len(repo_rows), "unlisted": unlisted,
        },
        "landed": {
            "commits": len(Lg["commits"]), "added": land_add, "attributable": land_att,
            "code_added": tot["code"][0],
            "removed": sum(v[1] for k, v in tot.items() if k != "generated"),
            "generated_added": tot["generated"][0],
            "by_category": {k: tot[k][0] for k in CATS},
            "by_label": {k: v for k, v in Lg["by_label"].items()},
            "by_basis": {k: v for k, v in Lg["by_basis"].items() if v},
            "explained_share": round(explained / land_att, 4) if land_att else None,
            "local_only_added": Lg["local"]["added"],
            "local_only_commits": Lg["local"]["commits"],
            "local_only_repos": Lg["local"]["repos"],
            "local_duplicate_commits": Lg["local"]["dup_commits"],
            "uploaded_added": Lg["uploaded"],
            "unmerged_commits": Lg["unmerged"][0], "unmerged_added": Lg["unmerged"][1],
            "squashed_commits": Lg["squashed"],
            "agents": dict(Lg["agents"]),
            "by_model": attr_rows,
            "by_repo": land_repo_rows[:16], "repos": len(Lg["by_repo"]), "repos_named": len(land_repo_rows),
            "repos_scanned": sum(1 for m in REPO_META.values() if ledger_of(canon(m["nameWithOwner"])) == led),
            "unlisted": land_unlisted,
            "by_language": [{"ext": e, "added": n} for e, n in Lg["exts"].most_common(12)],
        },
        "months": month_rows,
        "spend": {
            "cli": {"requests": cli_requests, "usd": cli_usd, "models": cli_rows,
                    "hours": round(sum(r["hours"] for r in cli_rows), 1),
                    "tokens": sum(r["input"] + r["output"] for r in cli_rows),
                    "cache_read": sum(r["cache_read"] for r in cli_rows)},
            "vscode": {"requests": sum(r["requests"] for r in vs_rows),
                       "credits": round(sum(r["credits"] for r in vs_rows), 1),
                       "credits_known": sum(r["credits_known"] for r in vs_rows),
                       "premium": round(sum(r["premium"] for r in vs_rows), 1), "models": vs_rows},
            "claude_code_stats": [{"id": m, "label": model_label(m), "output_tokens": int(v["output"]),
                                   "messages": int(v["requests"])} for m, v in claude_stats.items()],
            "receipts": {"requests": rc_requests, "usd": rc_usd, "models": rc_rows,
                         "sessions": len({r["session"] for r in B["receipts"] if r["ledger"] == led}),
                         "first": rc_days[0] if rc_days else None, "last": rc_days[-1] if rc_days else None},
            "total_usd": round(cli_usd + rc_usd + vs_credits / 100, 2),
            "model_requests": model_requests,
            "resources": resources, "household_kwh_year": HOUSEHOLD_KWH_YEAR,
        },
    }


def gaps_and_coverage(B, pub):
    W = B["W"]["main"]
    machines = B["machines"]
    cov = {}
    for m in machines:
        for src, c in m["coverage"].items():
            if not isinstance(c, dict):
                continue
            row = cov.setdefault(src, {"first": None, "last": None, "machines": []})
            if c.get("first"):
                row["first"] = min(row["first"] or c["first"], c["first"])[:10]
                row["last"] = max(row["last"] or c["last"], c["last"])[:10]
            row["machines"].append(m["label"])
    first_written = min((r["month"] for r in pub["months"] if r["written"]), default=None)
    zero_months = [r["month"] for r in pub["months"] if r["landed"] and not r["written"]]
    aux = os.path.join(WORK, "aux")
    # The cloud-agent task list needs an OAuth login (gh agent-task list). Without it, the last published
    # counts are carried forward with the date they were measured, rather than reported as zero.
    tasks, tasks_checked = None, None
    if os.path.exists(os.path.join(aux, "agent-tasks.json")):
        tasks = json.load(open(os.path.join(aux, "agent-tasks.json"), encoding="utf-8"))
        tasks_checked = dt.date.today().isoformat()
    prior_cov = {}
    if tasks is None and os.path.exists(os.path.join(ROOT, "catalog", "ai-ledger.json")):
        prior = read("catalog", "ai-ledger.json")
        prior_cov = dict(prior.get("coverage", {}))
        prior_cov.setdefault("cloud_agent_checked", prior.get("generated"))
    contrib = {}
    if os.path.exists(os.path.join(aux, "gh-contrib-yorkerhodes3.json")):
        cc = json.load(open(os.path.join(aux, "gh-contrib-yorkerhodes3.json"), encoding="utf-8"))["data"]["user"]["contributionsCollection"]
        contrib = {"commits": cc["totalCommitContributions"], "restricted": cc["restrictedContributionsCount"]}
    # GitHub's own billing reports for the main ledger's accounts (collect_github.py); only counts are published.
    billing = None
    if os.path.exists(os.path.join(aux, "billing.json")):
        bd = json.load(open(os.path.join(aux, "billing.json"), encoding="utf-8"))
        accts = [a for a in bd.get("accounts", []) if ledger_of(a["owner"] + "/-") == "main"]
        b_models, b_requests, b_credits = collections.Counter(), 0, 0
        for a in accts:
            for it in a["reports"].get("premium_request", {}).get("items", []):
                b_requests += it.get("grossQuantity") or 0
                b_models[clean_model(it.get("model") or "unknown")] += it.get("grossQuantity") or 0
            for it in a["reports"].get("ai_credit", {}).get("items", []):
                b_credits += it.get("grossQuantity") or 0
        billing = {"checked": bd.get("checked"), "accounts": len(accts),
                   "readable": sum(1 for a in accts if a["reports"] and all(r.get("status") == 200 for r in a["reports"].values())),
                   "premium_requests": round(b_requests), "ai_credits": round(b_credits, 1),
                   "by_model": [{"id": m, "label": model_label(m), "requests": round(v)} for m, v in b_models.most_common(8)]}
    landed_self = pub["landed"]["by_label"].get("self", 0)
    cli_cov = [m["coverage"].get("copilot-cli") or {} for m in machines]

    def cli_total(key):
        vals = [c[key] for c in cli_cov if isinstance(c.get(key), (int, float))]
        return sum(vals) if vals else None

    main_gh = [c for c in B["landed"] if c["ledger"] == "main" and c["where"] == "github"]
    by_attr = collections.Counter()
    trailer_vendor = collections.Counter()
    for c in main_gh:
        for m, v in c["attr"].items():
            by_attr[m] += v
            if c["basis"] == "trailer":
                trailer_vendor[vendor_of(m)] += v
    agent_commits = sum(1 for c in main_gh if c["agent"] == "copilot-coding-agent")
    # Before the first line-level telemetry on any machine (UTC days; statistics caches do not count).
    tele_first = min((row["first"] for src, row in cov.items()
                      if src in ("copilot-cli", "vscode", "claude-code", "codex") and row["first"]), default=None)
    pre_telemetry = [c for c in main_gh if not tele_first or c["day"] < tele_first]
    cs = B["claude_stats"]
    c_days = sorted(set(cs["by_day"]) | {d for d, v in cs["messages"].items() if v})
    c_out = collections.Counter()
    for v in cs["by_day"].values():
        c_out.update(v)
    c_top = c_out.most_common(1)
    claude_stats = {"days": len(c_days), "first": c_days[0] if c_days else None, "last": c_days[-1] if c_days else None,
                    "messages": sum(cs["messages"].values()),
                    "top_model": {"id": c_top[0][0], "label": model_label(c_top[0][0])} if c_top else None,
                    "machines": sum(1 for m in machines if (m["coverage"].get("claude-code") or {}).get("stats_cache_days")),
                    "added": round(sum(sum(c["attr"].values()) for c in main_gh if c["basis"] == "stats"))}
    # Commits Yorke made through GitHub itself (web merges, uploads, pull requests from remote sessions):
    # the machine, if any, that wrote their content is unknown.
    via_github = {"commits": 0, "added": 0}
    for c in main_gh:
        if c["label"] != "agent" and c.get("via_github"):
            via_github["commits"] += 1
            via_github["added"] += sum(v[0] for k, v in c["cats"].items() if k != "generated")
    ri = B["receipt_info"]
    return {
        "sources": cov,
        "first_written_month": first_written,
        "landed_without_telemetry_months": zero_months,
        "pre_telemetry_landed": sum(sum(c["cats"][k][0] for k in ATTRIBUTABLE) for c in pre_telemetry),
        "pre_telemetry_commits": len(pre_telemetry),
        "first_telemetry_day": tele_first,
        "first_landed_day": min((c["day"] for c in main_gh), default=None),
        "claude_stats": claude_stats,
        "via_github": via_github,
        "receipts": {"files": ri["files"], "sessions": ri["sessions"], "skipped_measured": ri["skipped_measured"],
                     "skipped_merged": ri["skipped_merged"]},
        "cloud_agent_sessions": len([t for t in tasks if (t.get("createdAt") or "") >= SINCE]) if tasks is not None else prior_cov.get("cloud_agent_sessions"),
        "cloud_agent_prs": len([t for t in tasks if t.get("pullRequestNumber")]) if tasks is not None else prior_cov.get("cloud_agent_prs"),
        "cloud_agent_checked": tasks_checked or prior_cov.get("cloud_agent_checked"),
        "cloud_agent_commits": agent_commits,
        "cloud_agent_added": round(by_attr.get("copilot-coding-agent", 0)),
        "copilot_unrecorded_added": round(by_attr.get("copilot-unrecorded", 0)),
        "claude_unrecorded_added": round(by_attr.get("claude-unrecorded", 0)),
        "no_marker_added": round(by_attr.get("none", 0)),
        "trailer_added_by_vendor": {k: round(v) for k, v in trailer_vendor.items()},
        "github_graph_commits": contrib.get("commits"),
        "restricted_contributions": contrib.get("restricted"),
        "billing": billing,
        "found_commits": len(main_gh),
        "landed_self_added": landed_self,
        "cli_failed_edits": cli_total("failed_edit_calls"),
        "cli_usage_db_rows": cli_total("usage_rows_db"),
        "cli_usage_event_rows": cli_total("usage_rows_events"),
    }


def main():
    B = build()
    pub = public_ledger(B, "main")
    other = {}
    for led in ("offgithub", "external", "scratch", "unattributed"):
        W = B["W"][led]
        other[led] = {"added": W["total"], "sessions": len(W["sessions"]),
                      "models": len(W["by_model"])}
    doc = {
        "schema": "ai-ledger/1",
        "generated": dt.date.today().isoformat(),
        "window": B["window"],
        "machines": [{"label": m["label"], "os": m["os"], "exported": m["exported"][:10]} for m in B["machines"]],
        "ledger": CFG["ledgers"]["main"]["label"],
        **pub,
        "other_ledgers": other,
        "microsoft": {"published": False},
        "coverage": gaps_and_coverage(B, pub),
    }
    blob = json.dumps(doc, indent=1, ensure_ascii=False)
    # Last line of defence: no private repository, folder or Microsoft-ledger name may reach the public file.
    strings = set()

    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
        elif isinstance(o, str):
            strings.add(o.lower())
    walk(doc)
    private = set()
    for led in ("main", "microsoft", "offgithub", "external", "scratch", "unattributed"):
        for repo in set(B["W"][led]["by_repo"]) | set(B["L"].get(led, {}).get("by_repo", {}) or {}):
            if led != "main" or not nameable(repo):
                private.add(repo.lower())
                private.add(repo.lower().replace("local:", ""))
                private.add("https://github.com/" + repo.lower())
    leaked = sorted(p for p in private if p in strings and p not in ("scratch", "unknown", "none"))
    if leaked:
        raise SystemExit("refusing to publish; private names would leak: %s" % ", ".join(leaked))
    with open(os.path.join(ROOT, "catalog", "ai-ledger.json"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(blob + "\n")

    # private Microsoft ledger and review notes
    ms = public_ledger(B, "microsoft")
    ms["repos_written"] = {r: sum(c.values()) for r, c in B["W"]["microsoft"]["by_repo"].items()}
    ms["repos_landed"] = {r: v["added"] for r, v in B["L"]["microsoft"]["by_repo"].items()}
    ms["offgithub_folders"] = {r: sum(c.values()) for r, c in B["W"]["offgithub"]["by_repo"].items()}
    ms["external_repos"] = {r: sum(c.values()) for r, c in B["W"]["external"]["by_repo"].items()}
    os.makedirs(WORK, exist_ok=True)
    with open(os.path.join(WORK, "microsoft-ledger.json"), "w", encoding="utf-8") as fh:
        json.dump(ms, fh, indent=1, default=list)
    lines = ["# AI ledger review (private)", "", "Generated %s. Not published." % doc["generated"], "",
             "## Unlisted repositories in the main ledger (aggregated on the public page)", ""]
    for repo, cnt in sorted(B["W"]["main"]["by_repo"].items(), key=lambda kv: -sum(kv[1].values())):
        if not nameable(repo):
            lines.append("- %s: %s lines written" % (repo, format(sum(cnt.values()), ",")))
    for repo, v in sorted(B["L"]["main"]["by_repo"].items(), key=lambda kv: -kv[1]["added"]):
        if not nameable(repo):
            lines.append("- %s: %s lines landed in %d commits" % (repo, format(v["added"], ","), v["commits"]))
    lines += ["", "## Microsoft ledger", "",
              "- written: %s lines; landed: %s lines in %d commits" % (
                  format(ms["written"]["added"], ","), format(ms["landed"]["added"], ","), ms["landed"]["commits"])]
    lines += ["- %s: %s written" % (r, format(n, ",")) for r, n in sorted(ms["repos_written"].items(), key=lambda kv: -kv[1])]
    lines += ["- %s: %s landed" % (r, format(n, ",")) for r, n in sorted(ms["repos_landed"].items(), key=lambda kv: -kv[1])]
    lines += ["", "## Off-GitHub folders (not counted in either ledger)", ""]
    lines += ["- %s: %s written" % (r, format(n, ",")) for r, n in sorted(ms["offgithub_folders"].items(), key=lambda kv: -kv[1])]
    lines += ["", "## Other people's repositories (local clones)", ""]
    lines += ["- %s: %s written" % (r, format(n, ",")) for r, n in sorted(ms["external_repos"].items(), key=lambda kv: -kv[1])]
    with open(os.path.join(WORK, "review.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")

    mw, ml, msp = ms["written"], ms["landed"], ms["spend"]
    md = ["# Microsoft ledger (private; not published)", "",
          "Window %s to %s. Work whose origin is a Microsoft account or organization, and mirrors of it "
          "(config/ai-ledger.json -> ledgers.microsoft). Excluded from catalog/ai-ledger.json." % (
              B["window"]["since"], B["window"]["until"]), "",
          "| Lens | Value |", "|---|---|",
          "| Lines written by models (measured) | %s |" % format(mw["added"], ","),
          "| Code lines written | %s |" % format(mw["code_added"], ","),
          "| Commits landed | %s |" % format(ml["commits"], ","),
          "| Lines landed (non-generated) | %s |" % format(ml["added"], ","),
          "| Copilot CLI list-price equivalent | $%s over %s requests |" % (format(msp["cli"]["usd"], ",.2f"), format(msp["cli"]["requests"], ",")),
          "| VS Code requests / AI credits recorded | %s / %s |" % (format(msp["vscode"]["requests"], ","), format(msp["vscode"]["credits"], ",")),
          "", "## Lines written, by model", "", "| Model | Vendor | Added | Removed | Sessions |", "|---|---|---:|---:|---:|"]
    md += ["| %s | %s | %s | %s | %s |" % (m["label"], m["vendor"], format(m["added"], ","), format(m["removed"], ","), m["sessions"])
           for m in mw["by_model"]]
    md += ["", "## Repositories", "", "| Repository | Written | Landed |", "|---|---:|---:|"]
    for r in sorted(set(ms["repos_written"]) | set(ms["repos_landed"])):
        md.append("| %s | %s | %s |" % (r, format(ms["repos_written"].get(r, 0), ","), format(ms["repos_landed"].get(r, 0), ",")))
    md += ["", "## By month", "", "| Month | Written | Code and docs landed | Commits |", "|---|---:|---:|---:|"]
    md += ["| %s | %s | %s | %s |" % (m["month"], format(m["written"], ","), format(m["landed_attributable"], ","), m["commits"])
           for m in ms["months"] if m["written"] or m["commits"]]
    md += ["", "## Off-GitHub folders (in neither ledger; some may be Microsoft work)", "",
           "| Folder | Lines written |", "|---|---:|"]
    md += ["| %s | %s |" % (r.replace("local:", ""), format(n, ",")) for r, n in
           sorted(ms["offgithub_folders"].items(), key=lambda kv: -kv[1])]
    with open(os.path.join(WORK, "microsoft-ledger.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(md) + "\n")

    w, l = doc["written"], doc["landed"]
    print("main ledger: written +%s by %d models in %d sessions; landed +%s in %d commits (%.0f%% model-attributed)" % (
        format(w["added"], ","), w["models"], w["sessions"], format(l["added"], ","), l["commits"],
        100 * (l["explained_share"] or 0)))
    print("CLI spend $%s over %s requests; VS Code %s requests" % (
        format(doc["spend"]["cli"]["usd"], ",.2f"), format(doc["spend"]["cli"]["requests"], ","),
        doc["spend"]["vscode"]["requests"]))
    print("microsoft (private): written +%s, landed +%s" % (format(ms["written"]["added"], ","), format(ms["landed"]["added"], ",")))
    print("wrote catalog/ai-ledger.json and, privately, .work/ai-ledger/{microsoft-ledger.json,microsoft-ledger.md,review.md}")


if __name__ == "__main__":
    main()
