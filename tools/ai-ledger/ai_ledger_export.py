#!/usr/bin/env python3
"""AI ledger exporter: one privacy-limited aggregate file per machine.

Run this on EVERY machine you code on. It reads local AI-assistant logs and
local Git history for a time window (default: 1 January 2026 to now) and writes
counts only: lines added/removed by model, day, repository and file category;
request, token and list-price totals; and commit line counts with an
agent/human label. It never writes prompt text, responses, file contents,
file paths or commit messages.

Sources (each is optional; a missing source is reported, never zero-filled):
  copilot-cli   ~/.copilot/session-state/*/events.jsonl  (edit-tool telemetry)
                ~/.copilot/session-store.db              (billed requests)
  vscode        Code / Code - Insiders User/workspaceStorage/*/chatSessions
  claude-code   ~/.claude/projects/**/*.jsonl and stats-cache.json
  codex         ~/.codex/sessions/**/*.jsonl
  git           local repositories under --scan-root (unpushed and remote-less work)

Python 3.8+, standard library only.

  python ai_ledger_export.py                      # writes ai-ledger-export-<machine>-<date>.json
  python ai_ledger_export.py --scan-root D:\\work --out C:\\exports
  python ai_ledger_export.py --since 2026-01-01 --until 2026-12-31

Review the file before sharing it: it can name private repositories and local
folder names. Copy it into the ledger's exports directory on the machine that
builds the dashboard (see tools/ai-ledger/README.md).
"""
import argparse
import datetime as dt
import difflib
import glob
import hashlib
import json
import os
import platform
import re
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import urllib.parse

SCHEMA = "ai-ledger-export/1"
HOME = os.path.expanduser("~")

# ---------------------------------------------------------------- helpers

def parse_ts(v):
    """ISO-8601 string or epoch (s/ms) -> aware datetime, else None."""
    if v is None:
        return None
    try:
        if isinstance(v, (int, float)):
            return dt.datetime.fromtimestamp(v / 1000.0 if v > 1e11 else v, dt.timezone.utc)
        s = str(v).strip()
        if not s:
            return None
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        d = dt.datetime.fromisoformat(s)
        return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)
    except (ValueError, OverflowError, OSError):
        return None


def local_day(d):
    return d.astimezone().date().isoformat()


def line_count(text):
    if not text:
        return 0
    t = text.replace("\r\n", "\n")
    return t.count("\n") + (0 if t.endswith("\n") else 1)


def diff_lines(old, new):
    """Git-style added/removed line counts between two strings."""
    a = (old or "").replace("\r\n", "\n").split("\n")
    b = (new or "").replace("\r\n", "\n").split("\n")
    if old in (None, ""):
        a = []
    if new in (None, ""):
        b = []
    added = removed = 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag in ("replace", "delete"):
            removed += i2 - i1
        if tag in ("replace", "insert"):
            added += j2 - j1
    return added, removed


PATCH_FILE = re.compile(r"^\*\*\* (Add|Update|Delete) File: (.+?)\s*$")


def patch_counts(patch):
    """Per-file (+, -) counts from an apply_patch / unified-diff style patch."""
    out, cur = {}, None
    for line in (patch or "").replace("\r\n", "\n").split("\n"):
        m = PATCH_FILE.match(line)
        if m:
            cur = m.group(2).strip()
            out.setdefault(cur, [0, 0])
            continue
        if line.startswith("*** ") or cur is None:
            continue
        if line.startswith("+++") or line.startswith("---"):
            continue
        if line.startswith("+"):
            out[cur][0] += 1
        elif line.startswith("-"):
            out[cur][1] += 1
    return out


CODE_EXT = set(".js .mjs .cjs .ts .tsx .jsx .py .ps1 .psm1 .sh .bash .bat .cmd .cs .java .go .rs .rb .php "
               ".c .cc .cpp .h .hpp .swift .kt .kts .scala .sql .sol .r .jl .lua .vue .svelte .astro "
               ".css .scss .sass .less .html .htm .xhtml .ipynb .glsl .wgsl .hlsl .gd .dart .ex .exs "
               ".hs .ml .fs .vb .m .mm .pl .groovy .gradle .tf .bicep .dockerfile .makefile .cmake "
               ".proto .graphql .gql .wasm .zig .nim .elm .clj .erl .razor .cshtml .jinja .njk .hbs .ejs .liquid".split())
DOC_EXT = set(".md .mdx .markdown .rst .tex .adoc .bib .org .rtf".split())
DATA_EXT = set(".json .jsonc .jsonl .ndjson .csv .tsv .geojson .topojson .yaml .yml .xml .toml .ini .cfg "
               ".conf .env .properties .svg .gpx .kml .srt .vtt .lock .plist .sarif .har .txt .gltf".split())
GENERATED = re.compile(r"(^|[\\/])(node_modules|dist|build|out|vendor|\.next|_next|\.nuxt|coverage|__pycache__|"
                       r"site-packages|\.venv|venv|bower_components|\.cache)([\\/]|$)|"
                       r"(^|[\\/])__next\.[^\\/]*$|"
                       r"(\.min\.(js|css)$|\.map$|(^|[\\/])(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|"
                       r"poetry\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|go\.sum)$)", re.I)


def ext_of(path, fallback=None):
    if fallback:
        e = fallback if fallback.startswith(".") else "." + fallback
        return e.lower()
    base = os.path.basename(path or "")
    if base.lower() in ("dockerfile", "makefile"):
        return "." + base.lower()
    e = os.path.splitext(base)[1].lower()
    return e or "(none)"


def category(path, ext):
    if path and GENERATED.search(path):
        return "generated"
    if ext in CODE_EXT:
        return "code"
    if ext in DOC_EXT:
        return "docs"
    if ext in DATA_EXT:
        return "data"
    return "other"


GITHUB_REMOTE = re.compile(r"(?:github\.com[/:])([^/\s]+/[^/\s]+?)(?:\.git)?/?$", re.I)


class RepoResolver:
    """Map a file path to the repository it belongs to, by walking up to .git."""

    def __init__(self, scratch_roots):
        self.cache = {}
        self.roots = {}
        self.scratch = [os.path.normcase(os.path.abspath(p)) for p in scratch_roots if p]

    def _remotes(self, root):
        if root in self.roots:
            return self.roots[root]
        slugs = []
        try:
            out = subprocess.run(["git", "-C", root, "config", "--get-regexp", r"^remote\..*\.url$"],
                                 capture_output=True, text=True, timeout=20).stdout
        except (OSError, subprocess.SubprocessError):
            out = ""
        origin = None
        for line in out.splitlines():
            parts = line.split(None, 1)
            if len(parts) != 2:
                continue
            m = GITHUB_REMOTE.search(parts[1].strip())
            if m:
                slug = m.group(1)
                if parts[0] == "remote.origin.url":
                    origin = slug
                if slug not in slugs:
                    slugs.append(slug)
        if origin:
            slugs.remove(origin)
            slugs.insert(0, origin)
        self.roots[root] = slugs
        return slugs

    def resolve(self, path):
        """Return (repo_key, remotes). repo_key is owner/name, local:<folder> or scratch."""
        if not path:
            return "unknown", []
        p = os.path.normcase(os.path.abspath(path))
        for s in self.scratch:
            if p.startswith(s + os.sep) or p == s:
                return "scratch", []
        d = os.path.dirname(p)
        probe, seen = d, []
        while probe and probe not in self.cache:
            seen.append(probe)
            if os.path.exists(os.path.join(probe, ".git")):
                slugs = self._remotes(probe)
                key = (slugs[0] if slugs else "local:" + os.path.basename(probe))
                self.cache[probe] = (key, slugs)
                break
            parent = os.path.dirname(probe)
            if parent == probe:
                self.cache[probe] = None
                break
            probe = parent
        hit = self.cache.get(probe)
        for s in seen:
            self.cache[s] = hit
        if hit:
            return hit
        parts = [x for x in re.split(r"[\\/]", path) if x]
        # A deleted worktree under "<repo>.worktrees" belongs to the sibling checkout "<repo>".
        for i, part in enumerate(parts[:-1]):
            if part.lower().endswith(".worktrees") and len(part) > len(".worktrees"):
                sib = os.sep.join(parts[:i] + [part[:-len(".worktrees")]])
                if re.match(r"^[A-Za-z]:$", parts[0]):
                    sib = parts[0] + os.sep + os.sep.join(parts[1:i] + [part[:-len(".worktrees")]])
                elif path.startswith(("/", "\\")):
                    sib = os.sep + sib
                if os.path.exists(os.path.join(sib, ".git")):
                    slugs = self._remotes(sib)
                    return (slugs[0] if slugs else "local:" + os.path.basename(sib)), slugs
        # No checkout on disk (deleted or moved): name the top folder under a dev root.
        for i, part in enumerate(parts[:-1]):
            if part.lower() in ("dev", "src", "repos", "code", "projects", "github", "work"):
                if i + 1 < len(parts) - 1:
                    return "local:" + parts[i + 1], []
        return "local:" + (parts[-2] if len(parts) > 1 else "unknown"), []


class Agg:
    """Aggregate rows keyed by a tuple of dimensions."""

    def __init__(self, dims, metrics):
        self.dims, self.metrics, self.rows = dims, metrics, {}

    def add(self, key, **vals):
        row = self.rows.get(key)
        if row is None:
            row = self.rows[key] = dict(zip(self.dims, key), **{m: 0 for m in self.metrics})
        for k, v in vals.items():
            if v:
                row[k] = row.get(k, 0) + v

    def dump(self):
        return list(self.rows.values())


def norm_model(m):
    if not m:
        return "unknown"
    m = str(m).strip()
    if "/" in m:
        m = m.rsplit("/", 1)[-1]
    m = m.split(":")[0].strip().lower().replace(" ", "-")
    m = re.sub(r"^claude-(opus|sonnet|haiku)-(\d+)-(\d+)(?=$|-\d{8})", r"claude-\1-\2.\3", m)
    m = re.sub(r"-\d{8}$", "", m)
    return m


DETAIL_MODEL = re.compile(r"^\s*(.+?)\s*[\u2022\u00b7\ufffd|]+\s*(.+?)\s*$")


def parse_details(details):
    """'Claude Opus 4.6 • 3x' / 'GPT-5.3-Codex • 63.6 credits' -> (model, multiplier, credits)."""
    if not details:
        return None, None, None
    m = DETAIL_MODEL.match(details)
    name, tail = (m.group(1), m.group(2)) if m else (details, "")
    mult = credits = None
    x = re.search(r"([\d.]+)\s*x\b", tail)
    if x:
        mult = float(x.group(1))
    c = re.search(r"([\d.,]+)\s*credits?", tail)
    if c:
        credits = float(c.group(1).replace(",", ""))
    return norm_model(name), mult, credits


# ---------------------------------------------------------------- sources

def copilot_cli(since, until, resolver, edits, usage, sessions, cov):
    base = os.environ.get("COPILOT_HOME") or os.path.join(HOME, ".copilot")
    ss = os.path.join(base, "session-state")
    files = sorted(glob.glob(os.path.join(ss, "*", "events.jsonl")))
    c = cov.setdefault("copilot-cli", {"event_logs": len(files), "edit_calls": 0, "failed_edit_calls": 0,
                                        "usage_rows_db": 0, "usage_rows_events": 0, "db_reconcile_mismatches": 0,
                                        "sessions": 0, "first": None, "last": None, "errors": []})
    WANT = ('{"type":"session.start"', '{"type":"session.resume"', '{"type":"tool.execution_start"',
            '{"type":"tool.execution_complete"', '{"type":"session.shutdown"', '{"type":"session.usage_record"')
    ev_usage = {}
    for f in files:
        sid = os.path.basename(os.path.dirname(f))
        info = sessions.setdefault(("copilot-cli", sid), {"source": "copilot-cli", "session": sid,
                                                          "repos": {}, "first": None, "last": None,
                                                          "client_lines": None})
        starts, ctx_repo = {}, None
        try:
            fh = open(f, encoding="utf-8", errors="replace")
        except OSError as e:
            c["errors"].append(str(e))
            continue
        with fh:
            for line in fh:
                if not line.startswith(WANT):
                    continue
                try:
                    ev = json.loads(line)
                except ValueError:
                    continue
                t, d = ev.get("type"), ev.get("data") or {}
                when = parse_ts(ev.get("timestamp"))
                if t in ("session.start", "session.resume"):
                    cx = d.get("context") or {}
                    root = cx.get("gitRoot") or cx.get("cwd")
                    if root:
                        k, _ = resolver.resolve(os.path.join(root, "_"))
                        if k not in ("unknown",):
                            ctx_repo = k
                    elif cx.get("repository"):
                        ctx_repo = cx["repository"]
                    continue
                if not when or when < since or when > until:
                    continue
                info["first"] = min(info["first"] or when.isoformat(), when.isoformat())
                info["last"] = max(info["last"] or when.isoformat(), when.isoformat())
                if t == "tool.execution_start":
                    starts[d.get("toolCallId")] = (d.get("toolName"), d.get("model"),
                                                   bool(d.get("parentToolCallId")))
                elif t == "tool.execution_complete":
                    tel = d.get("toolTelemetry") or {}
                    met = tel.get("metrics") or {}
                    if "linesAdded" not in met and "linesRemoved" not in met:
                        continue
                    if d.get("success") is False:
                        c["failed_edit_calls"] += 1
                        continue
                    tool, smodel, sub = starts.get(d.get("toolCallId"), (None, None, False))
                    model = norm_model(d.get("model") or smodel)
                    props, rp = tel.get("properties") or {}, tel.get("restrictedProperties") or {}
                    blocks = _jl(props.get("codeBlocks")) or []
                    paths = _jl(rp.get("filePaths")) or []
                    parts = []
                    if blocks and len(blocks) == len(paths):
                        parts = [(p, b.get("fileExt"), b.get("linesAdded") or 0, b.get("linesRemoved") or 0)
                                 for p, b in zip(paths, blocks)]
                    elif blocks:
                        for b in blocks:
                            p = next((x for x in paths if ext_of(x) == ext_of("", b.get("fileExt"))), paths[0] if paths else None)
                            parts.append((p, b.get("fileExt"), b.get("linesAdded") or 0, b.get("linesRemoved") or 0))
                    else:
                        parts = [(paths[0] if paths else None, None, met.get("linesAdded") or 0, met.get("linesRemoved") or 0)]
                    day = local_day(when)
                    for i, (p, e, a, r) in enumerate(parts):
                        repo, _ = resolver.resolve(p) if p else (ctx_repo or "unknown", [])
                        if repo == "unknown" and ctx_repo:
                            repo = ctx_repo
                        ex = ext_of(p, e)
                        edits.add(("copilot-cli", sid, day, model, repo, category(p, ex), ex),
                                  added=int(a), removed=int(r), calls=1 if i == 0 else 0,
                                  sub_added=int(a) if sub else 0)
                        info["repos"][repo] = info["repos"].get(repo, 0) + int(a)
                    c["edit_calls"] += 1
                elif t == "session.usage_record":
                    u = d.get("usage") or {}
                    cu = u.get("copilotUsage") or {}
                    ev_usage.setdefault(sid, []).append({
                        "when": when, "model": norm_model(u.get("model")),
                        "nano": int(cu.get("totalNanoAiu") or 0),
                        "input": int(u.get("inputTokens") or 0), "output": int(u.get("outputTokens") or 0),
                        "cache_read": int(u.get("cacheReadTokens") or 0),
                        "cache_write": int(u.get("cacheWriteTokens") or 0),
                        "reasoning": int(u.get("reasoningTokens") or 0),
                        "duration_ms": int(u.get("duration") or 0), "repo": ctx_repo})
                elif t == "session.shutdown":
                    cc = (d.get("accountingSnapshot") or {}).get("codeChanges") or {}
                    if cc.get("linesAdded") is not None:
                        info["client_lines"] = (info["client_lines"] or 0) + int(cc.get("linesAdded") or 0)
        info["context_repo"] = ctx_repo
    c["sessions"] = sum(1 for k in sessions if k[0] == "copilot-cli")

    # Billed requests: the store reconciles to the cent; events fill sessions it lacks.
    db = os.environ.get("COPILOT_SESSION_STORE") or os.path.join(base, "session-store.db")
    in_db = set()
    if os.path.exists(db):
        tmp = tempfile.mkdtemp(prefix="ai-ledger-")
        try:
            for x in ("", "-wal", "-shm"):
                if os.path.exists(db + x):
                    shutil.copy2(db + x, os.path.join(tmp, "s.db" + x))
            con = sqlite3.connect(os.path.join(tmp, "s.db"))
            cwd_repo = {}
            for sid, cwd, repo in con.execute("SELECT id, cwd, repository FROM sessions"):
                k = None
                if cwd:
                    k, _ = resolver.resolve(os.path.join(cwd, "_"))
                    if k == "unknown" or (k.startswith("local:") and repo):
                        k = repo or k
                cwd_repo[sid] = k or repo or "unknown"
            for row in con.execute(
                    "SELECT session_id, model, total_nano_aiu, token_details_json, input_tokens, output_tokens, "
                    "cache_read_tokens, cache_write_tokens, reasoning_tokens, duration_ms, created_at "
                    "FROM assistant_usage_events"):
                sid, model, total, details = row[0], row[1], row[2] or 0, row[3]
                when = parse_ts(row[10])
                if not when or when < since or when > until:
                    continue
                nano, toks = total, {"input": row[4] or 0, "output": row[5] or 0,
                                     "cache_read": row[6] or 0, "cache_write": row[7] or 0}
                if details:
                    try:
                        chans = {}
                        calc = 0
                        for e in json.loads(details):
                            per = e["costPerBatch"] // e["batchSize"]
                            calc += e["tokenCount"] * per
                            chans[e["tokenType"]] = chans.get(e["tokenType"], 0) + e["tokenCount"]
                        if calc != total:
                            c["db_reconcile_mismatches"] += 1
                        toks = {k: chans.get(k, 0) for k in ("input", "output", "cache_read", "cache_write")}
                    except (ValueError, KeyError, TypeError, ZeroDivisionError):
                        c["db_reconcile_mismatches"] += 1
                in_db.add(sid)
                usage.add(("copilot-cli", sid, local_day(when), norm_model(model), cwd_repo.get(sid, "unknown"), "db"),
                          requests=1, nano_aiu=int(nano), reasoning=int(row[8] or 0),
                          duration_ms=int(row[9] or 0), **{k: int(v) for k, v in toks.items()})
                c["usage_rows_db"] += 1
            con.close()
        except sqlite3.Error as e:
            c["errors"].append("session-store.db: %s" % e)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    for sid, rows in ev_usage.items():
        if sid in in_db:
            continue
        for u in rows:
            usage.add(("copilot-cli", sid, local_day(u["when"]), u["model"], u["repo"] or "unknown", "events"),
                      requests=1, nano_aiu=u["nano"], reasoning=u["reasoning"], duration_ms=u["duration_ms"],
                      input=u["input"], output=u["output"], cache_read=u["cache_read"],
                      cache_write=u["cache_write"])
            c["usage_rows_events"] += 1
    for (src, sid), info in sessions.items():
        if src == "copilot-cli" and info.get("first"):
            c["first"] = min(c["first"] or info["first"], info["first"])
            c["last"] = max(c["last"] or info["last"], info["last"])


def _jl(v):
    if isinstance(v, str):
        try:
            return json.loads(v)
        except ValueError:
            return None
    return v


def _vs_roots():
    if os.name == "nt":
        base = os.environ.get("APPDATA", os.path.join(HOME, "AppData", "Roaming"))
    elif sys.platform == "darwin":
        base = os.path.join(HOME, "Library", "Application Support")
    else:
        base = os.environ.get("XDG_CONFIG_HOME", os.path.join(HOME, ".config"))
    return [os.path.join(base, n, "User") for n in ("Code", "Code - Insiders", "VSCodium")]


def _replay(path):
    state = None
    with open(path, encoding="utf-8", errors="replace") as fh:
        for line in fh:
            try:
                o = json.loads(line)
            except ValueError:
                continue
            if state is None and "kind" not in o:
                return o
            k = o.get("kind")
            if k == 0:
                state = o["v"]
                continue
            try:
                cur = state
                for p in o["k"][:-1]:
                    cur = cur[p]
                last = o["k"][-1]
                if k == 1:
                    if isinstance(cur, list) and isinstance(last, int) and last >= len(cur):
                        cur.extend([None] * (last - len(cur)) + [o["v"]])
                    else:
                        cur[last] = o["v"]
                elif k == 2:
                    if isinstance(cur, dict) and last not in cur:
                        cur[last] = []
                    arr = cur[last]
                    if "i" in o:
                        del arr[o["i"]:]
                    arr.extend(o.get("v") or [])
            except (IndexError, KeyError, TypeError):
                continue
    return state


def _uri_path(u):
    if isinstance(u, str):
        u = {"path": urllib.parse.urlparse(u).path}
    if not isinstance(u, dict):
        return None
    if u.get("fsPath"):
        return u["fsPath"]
    p = u.get("path")
    if not p:
        return None
    p = urllib.parse.unquote(p)
    if re.match(r"^/[A-Za-z]:", p):
        p = p[1:].replace("/", "\\")
    return p


def _norm_path(p):
    if not p:
        return p
    p = p.replace("/", os.sep) if os.name == "nt" else p
    return os.path.normpath(p[0].upper() + p[1:] if re.match(r"^[a-z]:", p) else p)


def _flatten_text(o, out):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ("text", "value") and isinstance(v, str):
                out.append(v)
            else:
                _flatten_text(v, out)
    elif isinstance(o, list):
        for v in o:
            _flatten_text(v, out)
    return out


def _edit_range_lines(e):
    t = (e.get("text") or "").replace("\r\n", "\n")
    r = e.get("range") or {}
    s, sc = r.get("startLineNumber", 1), r.get("startColumn", 1)
    en, ec = r.get("endLineNumber", s), r.get("endColumn", sc)
    nl = t.count("\n")
    if s == en and sc == ec:
        if not t:
            return 0, 0
        return (nl, 0) if (sc == 1 and t.endswith("\n")) else (nl + 1, 1)
    if sc == 1 and ec == 1 and en > s:
        return nl + (0 if (not t or t.endswith("\n")) else 1), en - s
    return nl + 1, en - s + 1


VS_EDIT_TOOLS = {"create_file", "replace_string_in_file", "multi_replace_string_in_file", "apply_patch",
                 "insert_edit_into_file", "edit_file", "replace_string_in_function", "edit_notebook_file"}


def vscode(since, until, resolver, edits, vsreq, cov):
    c = cov.setdefault("vscode", {"session_logs": 0, "requests": 0, "edit_calls": 0, "failed_edit_calls": 0,
                                   "range_fallback_files": 0, "undone_lines": 0, "first": None, "last": None,
                                   "errors": []})
    for root in _vs_roots():
        if not os.path.isdir(root):
            continue
        logs = [(f, os.path.dirname(os.path.dirname(f)))
                for f in glob.glob(os.path.join(root, "workspaceStorage", "*", "chatSessions", "*.json*"))]
        logs += [(f, None) for f in glob.glob(os.path.join(root, "globalStorage", "emptyWindowChatSessions", "*.json*"))]
        for f, ws in logs:
            c["session_logs"] += 1
            try:
                s = _replay(f)
            except OSError as e:
                c["errors"].append(str(e))
                continue
            if not isinstance(s, dict):
                continue
            sid = s.get("sessionId") or os.path.splitext(os.path.basename(f))[0]
            reqs = [r for r in (s.get("requests") or []) if isinstance(r, dict)]
            per_req = []
            for r in reqs:
                when = parse_ts(r.get("timestamp"))
                res = r.get("result") or {}
                md = res.get("metadata") or {}
                dmodel, mult, credits = parse_details(res.get("details"))
                model = norm_model(r.get("modelId"))
                if model in ("auto", "unknown") and dmodel:
                    model = dmodel
                results = md.get("toolCallResults") or {}
                files = {}
                for rnd in md.get("toolCallRounds") or []:
                    for tc in rnd.get("toolCalls") or []:
                        name = tc.get("name")
                        if name not in VS_EDIT_TOOLS:
                            continue
                        txt = " ".join(_flatten_text(results.get(tc.get("id")), []))
                        if txt and "successfully" not in txt and re.search(r"ERROR while calling tool|failed|Could not", txt):
                            c["failed_edit_calls"] += 1
                            continue
                        a = _jl(tc.get("arguments")) or {}
                        got = []
                        if name == "create_file":
                            got = [(a.get("filePath"), line_count(a.get("content")), 0)]
                        elif name in ("replace_string_in_file", "replace_string_in_function"):
                            got = [(a.get("filePath"),) + diff_lines(a.get("oldString"), a.get("newString"))]
                        elif name == "multi_replace_string_in_file":
                            got = [(x.get("filePath"),) + diff_lines(x.get("oldString"), x.get("newString"))
                                   for x in a.get("replacements") or [] if isinstance(x, dict)]
                        elif name == "apply_patch":
                            got = [(p, v[0], v[1]) for p, v in patch_counts(a.get("input")).items()]
                        elif name == "edit_notebook_file":
                            got = [(a.get("filePath"), line_count(a.get("newCode") or a.get("content")), 0)]
                        else:
                            got = [(a.get("filePath"), None, None)]  # measured from edit ranges below
                        if got:
                            c["edit_calls"] += 1
                        for i, (p, ad, rm) in enumerate(got):
                            p = _norm_path(p)
                            slot = files.setdefault(p, {"a": 0, "r": 0, "calls": 0, "ranges": ad is None})
                            if ad is not None:
                                slot["a"] += ad
                                slot["r"] += rm
                            if i == 0:
                                slot["calls"] += 1
                # Range-measured fallback for edits made without a parseable tool call.
                for part in r.get("response") or []:
                    if not isinstance(part, dict) or part.get("kind") not in ("textEditGroup", "notebookEditGroup"):
                        continue
                    p = _norm_path(_uri_path(part.get("uri")))
                    if p in files and not files[p]["ranges"]:
                        continue
                    a_ = r_ = 0
                    for batch in part.get("edits") or []:
                        for e in (batch if isinstance(batch, list) else [batch]):
                            if isinstance(e, dict):
                                x, y = _edit_range_lines(e)
                                a_ += x
                                r_ += y
                    slot = files.setdefault(p, {"a": 0, "r": 0, "calls": 0, "ranges": True})
                    if slot["ranges"]:
                        slot["a"] += a_
                        slot["r"] += r_
                        c["range_fallback_files"] += 1
                undone = {_norm_path(_uri_path(e.get("uri"))) for e in r.get("editedFileEvents") or []
                          if isinstance(e, dict) and e.get("eventKind") == 2}
                per_req.append((r, when, model, mult, credits, md, files, undone))
            last_editor = {}
            undone_by_req = {}
            for idx, (_, _, _, _, _, _, files, undone) in enumerate(per_req):
                for p in undone:
                    j = last_editor.get(p)
                    if j is not None:
                        undone_by_req.setdefault(j, set()).add(p)
                for p in files:
                    last_editor[p] = idx
            for idx, (r, when, model, mult, credits, md, files, _) in enumerate(per_req):
                if not when or when < since or when > until:
                    continue
                c["requests"] += 1
                iso = when.isoformat()
                c["first"] = min(c["first"] or iso, iso)
                c["last"] = max(c["last"] or iso, iso)
                day = local_day(when)
                req_repo = None
                for p, v in files.items():
                    repo, _ = resolver.resolve(p)
                    req_repo = req_repo or repo
                    ex = ext_of(p)
                    und = p in undone_by_req.get(idx, set())
                    if und:
                        c["undone_lines"] += v["a"]
                    edits.add(("vscode", sid, day, model, repo, category(p, ex), ex),
                              added=v["a"], removed=v["r"], calls=v["calls"],
                              undone_added=v["a"] if und else 0, range_added=v["a"] if v["ranges"] else 0)
                acct = None
                vsreq.add(("vscode", sid, day, model, req_repo or "none"),
                          requests=1, multiplier=mult or 0, credits=credits or 0,
                          credits_known=1 if credits is not None else 0,
                          prompt_tokens=int(md.get("promptTokens") or 0),
                          output_tokens=int(md.get("outputTokens") or 0),
                          elapsed_ms=int(((r.get("result") or {}).get("timings") or {}).get("totalElapsed") or 0),
                          tool_rounds=len(md.get("toolCallRounds") or []))


def claude_code(since, until, resolver, edits, usage, cov):
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
    c = cov.setdefault("claude-code", {"transcripts": 0, "messages": 0, "edit_calls": 0, "failed_edit_calls": 0,
                                        "stats_cache_days": 0, "first": None, "last": None, "errors": []})
    files = glob.glob(os.path.join(base, "projects", "**", "*.jsonl"), recursive=True)
    c["transcripts"] = len(files)
    seen_msgs, failed = set(), set()
    for f in files:
        try:
            with open(f, encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    if '"is_error":true' in line.replace(" ", ""):
                        try:
                            o = json.loads(line)
                            for b in (o.get("message") or {}).get("content") or []:
                                if isinstance(b, dict) and b.get("type") == "tool_result" and b.get("is_error"):
                                    failed.add(b.get("tool_use_id"))
                        except ValueError:
                            pass
        except OSError:
            continue
    covered_days = set()
    for f in files:
        try:
            fh = open(f, encoding="utf-8", errors="replace")
        except OSError as e:
            c["errors"].append(str(e))
            continue
        with fh:
            for line in fh:
                if '"assistant"' not in line:
                    continue
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                if o.get("type") != "assistant":
                    continue
                msg = o.get("message") or {}
                when = parse_ts(o.get("timestamp"))
                if not when or when < since or when > until:
                    continue
                sid = o.get("sessionId") or os.path.splitext(os.path.basename(f))[0]
                model = norm_model(msg.get("model"))
                day = local_day(when)
                cwd_repo = resolver.resolve(os.path.join(o["cwd"], "_"))[0] if o.get("cwd") else "unknown"
                mid = msg.get("id") or o.get("uuid")
                if mid and mid not in seen_msgs:
                    seen_msgs.add(mid)
                    u = msg.get("usage") or {}
                    usage.add(("claude-code", sid, day, model, cwd_repo, "transcript"), requests=1,
                              input=int(u.get("input_tokens") or 0) + int(u.get("cache_read_input_tokens") or 0)
                              + int(u.get("cache_creation_input_tokens") or 0),
                              output=int(u.get("output_tokens") or 0),
                              cache_read=int(u.get("cache_read_input_tokens") or 0),
                              cache_write=int(u.get("cache_creation_input_tokens") or 0))
                    c["messages"] += 1
                    covered_days.add(day)
                    iso = when.isoformat()
                    c["first"] = min(c["first"] or iso, iso)
                    c["last"] = max(c["last"] or iso, iso)
                for b in msg.get("content") or []:
                    if not isinstance(b, dict) or b.get("type") != "tool_use":
                        continue
                    if b.get("id") in seen_msgs:
                        continue
                    seen_msgs.add(b.get("id"))
                    name, inp = b.get("name"), b.get("input") or {}
                    got = []
                    if name == "Write":
                        got = [(inp.get("file_path"), line_count(inp.get("content")), 0)]
                    elif name == "Edit":
                        got = [(inp.get("file_path"),) + diff_lines(inp.get("old_string"), inp.get("new_string"))]
                    elif name == "MultiEdit":
                        got = [(inp.get("file_path"),) + diff_lines(e.get("old_string"), e.get("new_string"))
                               for e in inp.get("edits") or [] if isinstance(e, dict)]
                    elif name == "NotebookEdit":
                        got = [(inp.get("notebook_path"), line_count(inp.get("new_source")), 0)]
                    if not got:
                        continue
                    if b.get("id") in failed:
                        c["failed_edit_calls"] += 1
                        continue
                    c["edit_calls"] += 1
                    for i, (p, a, r) in enumerate(got):
                        repo = resolver.resolve(p)[0] if p else cwd_repo
                        ex = ext_of(p)
                        edits.add(("claude-code", sid, day, model, repo, category(p, ex), ex),
                                  added=a, removed=r, calls=1 if i == 0 else 0)
    stats = os.path.join(base, "stats-cache.json")
    if os.path.exists(stats):
        try:
            s = json.load(open(stats, encoding="utf-8"))
            for d in s.get("dailyModelTokens") or []:
                day = d.get("date")
                if not day or day < since.date().isoformat() or day > until.date().isoformat() or day in covered_days:
                    continue
                for m, n in (d.get("tokensByModel") or {}).items():
                    usage.add(("claude-code", "stats-cache", day, norm_model(m), "unknown", "stats-cache"),
                              output=int(n or 0))
                c["stats_cache_days"] += 1
            for d in s.get("dailyActivity") or []:
                day = d.get("date")
                if day and since.date().isoformat() <= day <= until.date().isoformat() and day not in covered_days:
                    usage.add(("claude-code", "stats-cache", day, "unknown", "unknown", "stats-cache-activity"),
                              requests=int(d.get("messageCount") or 0), tool_calls=int(d.get("toolCallCount") or 0),
                              sessions=int(d.get("sessionCount") or 0))
        except (OSError, ValueError) as e:
            c["errors"].append("stats-cache: %s" % e)


def codex(since, until, resolver, edits, usage, cov):
    base = os.environ.get("CODEX_HOME") or os.path.join(HOME, ".codex")
    files = glob.glob(os.path.join(base, "sessions", "**", "*.jsonl"), recursive=True) + \
        glob.glob(os.path.join(base, "archived_sessions", "**", "*.jsonl"), recursive=True)
    c = cov.setdefault("codex", {"rollouts": len(files), "edit_calls": 0, "first": None, "last": None, "errors": []})
    for f in files:
        model, cwd, sid = "unknown", None, os.path.splitext(os.path.basename(f))[0]
        try:
            fh = open(f, encoding="utf-8", errors="replace")
        except OSError as e:
            c["errors"].append(str(e))
            continue
        with fh:
            for line in fh:
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                p = o.get("payload") or {}
                if o.get("type") == "session_meta":
                    sid = p.get("id") or sid
                    cwd = p.get("cwd") or cwd
                if o.get("type") == "turn_context":
                    model = norm_model(p.get("model")) or model
                    cwd = p.get("cwd") or cwd
                when = parse_ts(o.get("timestamp"))
                if not when or when < since or when > until:
                    continue
                if o.get("type") != "response_item" or p.get("type") not in ("function_call", "custom_tool_call"):
                    continue
                raw = p.get("input") or p.get("arguments") or ""
                if "*** Begin Patch" not in raw:
                    continue
                try:
                    a = json.loads(raw)
                    raw = a.get("input") or " ".join(a.get("command") or []) if isinstance(a, dict) else raw
                except ValueError:
                    pass
                counts = patch_counts(raw)
                if not counts:
                    continue
                c["edit_calls"] += 1
                iso = when.isoformat()
                c["first"] = min(c["first"] or iso, iso)
                c["last"] = max(c["last"] or iso, iso)
                for i, (path, (a_, r_)) in enumerate(counts.items()):
                    full = path if os.path.isabs(path) or not cwd else os.path.join(cwd, path)
                    repo = resolver.resolve(full)[0]
                    ex = ext_of(path)
                    edits.add(("codex", sid, local_day(when), model, repo, category(path, ex), ex),
                              added=a_, removed=r_, calls=1 if i == 0 else 0)


AGENT_PATTERNS = [
    ("copilot", re.compile(r"copilot|198982749\+|223556219\+", re.I)),
    ("claude", re.compile(r"claude|anthropic", re.I)),
    ("codex", re.compile(r"codex|chatgpt|openai", re.I)),
    ("cursor", re.compile(r"cursor(agent)?@|cursor agent", re.I)),
    ("gemini", re.compile(r"gemini|google-labs-jules|jules", re.I)),
    ("devin", re.compile(r"devin", re.I)),
    ("aider", re.compile(r"aider", re.I)),
]
BOT = re.compile(r"\[bot\]|github-actions|dependabot|renovate|noreply@github\.com$", re.I)


def agent_of(*idents):
    for ident in idents:
        for name, pat in AGENT_PATTERNS:
            if ident and pat.search(ident):
                return name
    return None


def h(email):
    return hashlib.sha256((email or "").strip().lower().encode()).hexdigest()[:16]


def local_git(since, until, roots, cov, commits):
    c = cov.setdefault("git", {"roots": roots, "repos": 0, "commits": 0, "unpushed": 0, "no_remote_repos": 0,
                                "errors": []})
    found = []
    for root in roots:
        root = os.path.abspath(os.path.expanduser(root))
        if not os.path.isdir(root):
            continue
        base = root.rstrip("\\/").count(os.sep)
        for cur, dirs, files in os.walk(root):
            depth = cur.rstrip("\\/").count(os.sep) - base
            if ".git" in dirs or ".git" in files:
                found.append(cur)
                dirs[:] = [d for d in dirs if d.endswith(".worktrees") or d == "worktrees"]
                continue
            dirs[:] = [d for d in dirs if not d.startswith(".") and d not in (
                "node_modules", "dist", "build", "vendor", "venv", ".venv", "AppData", "Library",
                "__pycache__", "target")]
            if depth >= 4:
                dirs[:] = []
    seen_objects = set()
    resolver = RepoResolver([])
    uniq = {}
    for f in found:
        uniq.setdefault(os.path.normcase(os.path.abspath(f)), os.path.abspath(f))
    for _, repo in sorted(uniq.items()):
        try:
            common = subprocess.run(["git", "-C", repo, "rev-parse", "--git-common-dir"], capture_output=True,
                                    text=True, timeout=20).stdout.strip()
            common = os.path.normcase(os.path.abspath(os.path.join(repo, common)))
            if common in seen_objects:
                continue  # a worktree of a repository already scanned
            seen_objects.add(common)
            slugs = resolver._remotes(repo)
            key = slugs[0] if slugs else "local:" + os.path.basename(repo)
            c["repos"] += 1
            if not slugs:
                c["no_remote_repos"] += 1
            s_iso = since.strftime("%Y-%m-%dT%H:%M:%S%z")
            u_iso = until.strftime("%Y-%m-%dT%H:%M:%S%z")
            pushed = set(subprocess.run(["git", "-C", repo, "rev-list", "--remotes", "--since=" + s_iso],
                                        capture_output=True, text=True, timeout=120).stdout.split())
            fmt = "%x1e%H%x1f%aI%x1f%ae%x1f%an%x1f%ce%x1f%cn%x1f%P%x1f%(trailers:key=Co-authored-by,valueonly,separator=%x1d)"
            out = subprocess.run(["git", "-C", repo, "log", "--all", "--no-merges", "--since=" + s_iso,
                                  "--until=" + u_iso, "--numstat", "--no-renames", "--format=" + fmt],
                                 capture_output=True, text=True, timeout=600, encoding="utf-8",
                                 errors="replace").stdout
            for rec in out.split("\x1e")[1:]:
                head, _, body = rec.partition("\n")
                f_ = head.split("\x1f")
                if len(f_) < 8:
                    continue
                sha, adate, ae, an, ce, cn, parents, trailers = f_[:8]
                when = parse_ts(adate)
                if not when or when < since or when > until:
                    continue
                cats = {}
                nfiles = nbin = 0
                for ln in body.splitlines():
                    p = ln.split("\t")
                    if len(p) < 3:
                        continue
                    nfiles += 1
                    if p[0] == "-" or p[1] == "-":
                        nbin += 1
                        continue
                    ex = ext_of(p[2])
                    k = category(p[2], ex)
                    v = cats.setdefault(k, [0, 0])
                    v[0] += int(p[0])
                    v[1] += int(p[1])
                commits.append({
                    "repo": key, "remotes": slugs, "sha": sha, "day": local_day(when),
                    "author_hash": h(ae), "author_name": an if agent_of(an, ae) or BOT.search(an + " " + ae) else None,
                    "agent": agent_of(an, ae, cn, ce) or agent_of(*(trailers.split("\x1d") if trailers else [])),
                    "agent_role": "author" if agent_of(an, ae) else "committer" if agent_of(cn, ce)
                    else "trailer" if agent_of(*(trailers.split("\x1d") if trailers else [])) else None,
                    "trailer_hashes": [h(re.sub(r".*<|>.*", "", t)) for t in trailers.split("\x1d") if t] if trailers else [],
                    "bot": bool(BOT.search(an + " " + ae)) and not agent_of(an, ae),
                    "pushed": sha in pushed, "cats": cats, "files": nfiles, "binary": nbin})
                c["commits"] += 1
                if sha not in pushed:
                    c["unpushed"] += 1
        except (OSError, subprocess.SubprocessError) as e:
            c["errors"].append("%s: %s" % (os.path.basename(repo), e))


def default_roots():
    cands = [os.path.join(HOME, n) for n in ("Dev", "dev", "src", "source", "code", "Code", "projects",
                                               "Projects", "repos", "GitHub", "Documents/GitHub", "work")]
    if os.name == "nt":
        cands += ["C:\\Dev", "D:\\Dev", "C:\\src", "C:\\code", os.path.join(HOME, "source", "repos")]
    seen, out = set(), []
    for c in cands:
        n = os.path.normcase(os.path.abspath(c))
        if os.path.isdir(c) and n not in seen:
            seen.add(n)
            out.append(c)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--since", default="2026-01-01", help="local date, inclusive (default 2026-01-01)")
    ap.add_argument("--until", default=None, help="local date, inclusive (default: now)")
    ap.add_argument("--scan-root", action="append", default=None, help="folder to search for Git repositories")
    ap.add_argument("--out", default=".", help="output directory")
    ap.add_argument("--machine", default=None, help="label for this machine (default: hostname)")
    ap.add_argument("--skip", action="append", default=[], choices=["copilot-cli", "vscode", "claude-code", "codex", "git"])
    a = ap.parse_args(argv)
    tz = dt.datetime.now().astimezone().tzinfo
    since = dt.datetime.fromisoformat(a.since).replace(tzinfo=tz)
    until = (dt.datetime.fromisoformat(a.until).replace(tzinfo=tz) + dt.timedelta(days=1, microseconds=-1)
             if a.until else dt.datetime.now().astimezone())
    roots = a.scan_root or default_roots()
    scratch = [os.path.join(HOME, ".copilot"), tempfile.gettempdir(), os.path.join(HOME, ".claude"),
               os.path.join(HOME, ".codex")]
    resolver = RepoResolver(scratch)
    edits = Agg(("source", "session", "day", "model", "repo", "cat", "ext"),
                ("added", "removed", "calls", "sub_added", "undone_added", "range_added"))
    usage = Agg(("source", "session", "day", "model", "repo", "basis"),
                ("requests", "nano_aiu", "input", "output", "cache_read", "cache_write", "reasoning", "duration_ms"))
    vsreq = Agg(("source", "session", "day", "model", "repo"),
                ("requests", "multiplier", "credits", "credits_known", "prompt_tokens", "output_tokens",
                 "elapsed_ms", "tool_rounds"))
    sessions, cov, commits = {}, {}, []
    steps = [("copilot-cli", lambda: copilot_cli(since, until, resolver, edits, usage, sessions, cov)),
             ("vscode", lambda: vscode(since, until, resolver, edits, vsreq, cov)),
             ("claude-code", lambda: claude_code(since, until, resolver, edits, usage, cov)),
             ("codex", lambda: codex(since, until, resolver, edits, usage, cov)),
             ("git", lambda: local_git(since, until, roots, cov, commits))]
    for name, fn in steps:
        if name in a.skip:
            cov[name] = {"skipped": True}
            continue
        print("reading %s ..." % name, flush=True)
        try:
            fn()
        except Exception as e:  # never fail the whole export for one source
            cov.setdefault(name, {}).setdefault("errors", []).append("%s: %s" % (type(e).__name__, e))
    machine = a.machine or socket.gethostname()
    doc = {
        "schema": SCHEMA, "contains_prompt_text": False, "contains_file_paths": False,
        "generated_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "machine": {"label": machine, "os": platform.system(), "tz": str(dt.datetime.now().astimezone().tzname()),
                    "utc_offset_min": int(dt.datetime.now().astimezone().utcoffset().total_seconds() // 60)},
        "window": {"since": since.isoformat(), "until": until.isoformat()},
        "coverage": cov,
        "edits": edits.dump(), "usage": usage.dump(), "vscode_requests": vsreq.dump(),
        "sessions": list(sessions.values()),
        "commits": commits,
    }
    os.makedirs(a.out, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9_.-]+", "-", machine)
    path = os.path.join(a.out, "ai-ledger-export-%s-%s.json" % (safe, dt.date.today().strftime("%Y%m%d")))
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, separators=(",", ":"))
    tot = {}
    for r in doc["edits"]:
        t = tot.setdefault(r["source"], [0, 0])
        t[0] += r["added"]
        t[1] += r["removed"]
    print("\nwrote %s" % path)
    for k, (ad, rm) in sorted(tot.items()):
        print("  %-12s +%s / -%s lines" % (k, format(ad, ","), format(rm, ",")))
    print("  git          %d commits in %d repositories (%d not on any remote)" % (
        cov.get("git", {}).get("commits", 0), cov.get("git", {}).get("repos", 0), cov.get("git", {}).get("unpushed", 0)))
    print("Review before sharing: the file names repositories and local folders, but no prompts or paths.")
    return path


if __name__ == "__main__":
    main()
