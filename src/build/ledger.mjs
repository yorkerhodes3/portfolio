// Renders the AI ledger page (dist/ai-ledger/index.html) from catalog/ai-ledger.json.
// Both tones are rendered; <html data-tone> chooses one, set from ?tone=serious|roast before first paint.
import { esc, head, siteHeader, siteFooter, longDate, monthLabel } from './html.mjs';

export const TONES = ['serious', 'roast'];
const n = v => Math.round(Number(v) || 0).toLocaleString('en-US');
const usd = v => `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
export const compact = v => {
  const x = Number(v) || 0;
  if (x >= 1e9) return `${(x / 1e9).toFixed(1)}B`;
  if (x >= 1e6) return `${(x / 1e6).toFixed(2)}M`;
  if (x >= 1e4) return `${Math.round(x / 1e3)}K`;
  return n(x);
};
// t(): inline copy in both tones. Arguments are trusted HTML built from escaped values.
const t = (serious, roast) => `<span data-tone="serious">${serious}</span><span data-tone="roast">${roast}</span>`;
const tp = (serious, roast, cls = '') => `<p data-tone="serious"${cls ? ` class="${cls}"` : ''}>${serious}</p><p data-tone="roast"${cls ? ` class="${cls}"` : ''}>${roast}</p>`;

const VENDOR_CLASS = { Anthropic: 'v-anthropic', OpenAI: 'v-openai', xAI: 'v-xai', Google: 'v-google', 'Microsoft AI': 'v-mai', Mistral: 'v-mistral', Unrecorded: 'v-unrecorded', None: 'v-none', Other: 'v-other' };
const vclass = v => VENDOR_CLASS[v] || 'v-other';
const CAT_LABEL = { code: 'Code', docs: 'Docs & prose', data: 'Data & config', other: 'Other files', generated: 'Generated & vendored' };
const LANG = { '.md': 'Markdown', '.ts': 'TypeScript', '.tsx': 'TypeScript (JSX)', '.js': 'JavaScript', '.mjs': 'JavaScript (ESM)', '.py': 'Python', '.css': 'CSS', '.html': 'HTML', '.json': 'JSON', '.go': 'Go', '.yml': 'YAML', '.yaml': 'YAML', '.svg': 'SVG', '.sol': 'Solidity', '.txt': 'Text', '.csv': 'CSV', '.ps1': 'PowerShell', '.sh': 'Shell', '.jsx': 'JavaScript (JSX)', '.gltf': 'glTF 3D', '.sql': 'SQL', '.ipynb': 'Notebook' };
const lang = ext => LANG[ext] || ext;
const BASIS = {
  trailer: ['Commit trailer', 'A Co-authored-by trailer names the assistant (and sometimes the model).'],
  agent: ['Agent author', 'The commit was authored by an AI agent working in Yorke’s repository, or merged from its pull request.'],
  joined: ['Telemetry join', `Inferred: the same repository's edit telemetry from that day or the previous days, split by model.`],
  receipt: ['Receipt join', 'Inferred: a published Usage Calc receipt from a machine not yet exported, for the same repository and days, split by its models’ share of requests.'],
  none: ['No AI evidence', 'No trailer, no agent author, no telemetry and no receipt. Could be typed by hand, or by a machine this ledger cannot see.'],
};
const BASIS_ORDER = ['trailer', 'agent', 'joined', 'receipt', 'none'];
const SOURCE_LABEL = { 'copilot-cli': 'Copilot CLI', vscode: 'VS Code Copilot Chat', 'claude-code': 'Claude Code', codex: 'Codex' };

function barRows(rows, { value = r => r.added, label, color = r => vclass(r.vendor), max, title = r => r.title || r.label || r.name } = {}) {
  const top = max || Math.max(1, ...rows.map(value));
  return `<div class="bars ledger-bars">${rows.map(r => `<div class="bar"><span class="lbl" title="${esc(title(r) || '')}">${label(r)}</span><div class="track" aria-hidden="true"><div class="fill ${color(r)}" style="width:${Math.max(0.6, (100 * value(r)) / top).toFixed(1)}%"></div></div><span class="v">${compact(value(r))}</span></div>`).join('')}</div>`;
}

function stack(parts, total, label) {
  const sum = total || parts.reduce((a, p) => a + p.value, 0) || 1;
  return `<div class="stack" role="img" aria-label="${esc(label)}">${parts.filter(p => p.value > 0).map(p => `<span class="seg ${p.cls}" style="width:${((100 * p.value) / sum).toFixed(2)}%" title="${esc(`${p.name}: ${n(p.value)} (${pct(p.value, sum)})`)}"></span>`).join('')}</div>
<ul class="legend">${parts.filter(p => p.value > 0).map(p => `<li><span class="dot ${p.cls}" aria-hidden="true"></span>${esc(p.name)} <b>${compact(p.value)}</b> <span class="muted">${pct(p.value, sum)}</span></li>`).join('')}</ul>`;
}

const VENDOR_ORDER = ['Anthropic', 'OpenAI', 'xAI', 'Google', 'Microsoft AI', 'Mistral', 'Unrecorded', 'Other', 'None'];

function monthChart(months) {
  const W = 1000, H = 330, L = 58, R = 12, T = 18, B = 42;
  const max = Math.max(1, ...months.map(m => Math.max(m.written, m.landed_attributable)));
  const step = [1e4, 2.5e4, 5e4, 1e5, 2e5, 2.5e5, 5e5, 1e6].find(s => max / s <= 5) || 1e6;
  const top = Math.ceil(max / step) * step;
  const y = v => T + (H - T - B) * (1 - v / top);
  const colW = (W - L - R) / months.length;
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(`<g class="tick"><line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${compact(v)}</text></g>`);
  const cols = months.map((m, i) => {
    const x0 = L + i * colW;
    const bw = colW * 0.34;
    let acc = 0;
    const segs = VENDOR_ORDER.filter(v => m.written_by_vendor[v]).map(v => {
      const h = y(acc) - y(acc + m.written_by_vendor[v]);
      acc += m.written_by_vendor[v];
      return `<rect class="${vclass(v)}" x="${(x0 + colW * 0.12).toFixed(1)}" y="${y(acc).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}"><title>${esc(`${monthLabel(m.month)} · ${v}: ${n(m.written_by_vendor[v])} lines written`)}</title></rect>`;
    }).join('');
    const lh = y(0) - y(m.landed_attributable);
    const landed = m.landed_attributable ? `<rect class="landed" x="${(x0 + colW * 0.54).toFixed(1)}" y="${y(m.landed_attributable).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, lh).toFixed(1)}"><title>${esc(`${monthLabel(m.month)} · ${n(m.landed_attributable)} code and docs lines landed in ${n(m.commits)} commits`)}</title></rect>` : '';
    const gap = !m.telemetry ? `<rect class="nodata" x="${x0.toFixed(1)}" y="${T}" width="${colW.toFixed(1)}" height="${H - T - B}"><title>${esc(`${monthLabel(m.month)}: no AI telemetry on any exported machine`)}</title></rect>` : '';
    return `${gap}${segs}${landed}<text class="mlabel" x="${(x0 + colW / 2).toFixed(1)}" y="${H - B + 18}" text-anchor="middle">${monthLabel(m.month).slice(0, 3)}</text>`;
  }).join('');
  return `<svg class="month-chart" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="month-chart-title"><title id="month-chart-title">Lines written by models (stacked by vendor) and code and docs lines landed in commits, by month of 2026</title><defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="rgba(255,255,255,0.02)"/><line x1="0" y1="0" x2="0" y2="8" stroke="rgba(189,177,214,0.16)" stroke-width="3"/></pattern></defs>${ticks.join('')}${cols}<line class="axis" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
}

export function renderLedger({ site, snapshot, data, config }) {
  const prefix = '../';
  const w = data.written, l = data.landed, s = data.spend, cov = data.coverage;
  const W = w.added, top = w.by_model[0] || { label: '—', added: 0 }, second = w.by_model[1] || { added: 0 };
  const activeDays = w.days || 1;
  const perDay = W / activeDays;
  const pages = W / 50;
  const vendors = w.by_vendor.filter(v => v.added > 0);
  const expected = Number(config?.expectedMachines) || data.machines.length;
  const exported = data.machines.length;
  const missingMachines = Math.max(0, expected - exported);
  const cli = s.cli, vs = s.vscode, rc = s.receipts;
  const priced = cli.models.filter(m => m.usd_per_kloc != null);
  const cheapest = [...priced].sort((a, b) => a.usd_per_kloc - b.usd_per_kloc)[0];
  const priciest = [...priced].sort((a, b) => b.usd_per_kloc - a.usd_per_kloc)[0];
  const deleter = [...w.by_model].sort((a, b) => b.removed - a.removed)[0];
  const mean = s.resources.find(r => r.scenario === 'mean');
  const householdDays = mean ? mean.kwh / (s.household_kwh_year / 365) : 0;
  const dataLines = l.by_category.data + l.by_category.other;
  const peakIdx = data.months.reduce((best, m, i) => (m.written > data.months[best].written ? i : best), 0);
  const peakMonth = data.months[peakIdx], afterPeak = data.months[peakIdx + 1];
  const untilLabel = longDate(data.window.until);
  const canonical = new URL('ai-ledger/', site.siteUrl).href;
  const title = `AI ledger 2026 · ${site.name}`;
  const description = `${n(W)} lines written by ${w.models} AI models at ${site.shortName}'s direction in 2026, ${n(l.commits)} commits landed, and what the count cannot see.`;
  const glance = [
    { k: 'Lines written by models', v: n(W), s: `Measured from edit-tool telemetry; ${n(w.code_added)} of them code.`, r: `About ${n(perDay)} a day on the ${n(activeDays)} days he turned up. The keyboard has never been so well rested.` },
    { k: 'Lines landed on GitHub', v: compact(l.added), s: `Added in ${n(l.commits)} commits; ${n(l.attributable)} are code and docs.`, r: `${compact(dataLines)} of them are data: JSON, CSV, bridge geometry${l.uploaded_added ? ` and ${compact(l.uploaded_added)} lines of uploaded SEC filings` : ''}. A man of letters, and numbers, and more numbers.` },
    { k: 'Models that wrote code', v: n(w.models), s: `From ${vendors.length} vendors. The top two wrote ${pct(top.added + second.added, W)} of the measured lines.`, r: `${n(w.models)} models. Commitment issues, but make it multi-vendor.` },
    { k: 'Top model', v: esc(top.label), small: true, s: `${n(top.added)} lines, ${pct(top.added, W)} of everything measured.`, r: `${esc(top.label)} wrote ${compact(top.added)} lines between ${esc(longDate(top.first))} and ${esc(longDate(top.last))}. It has asked for a sabbatical.` },
    { k: 'List-price equivalent', v: usd(s.total_usd), s: `Copilot CLI ${usd(cli.usd)} on this machine${rc.usd ? `, ${usd(rc.usd)} recovered from the other machine’s published receipt` : ''} and ${usd(vs.credits / 100)} in VS Code credits where recorded. Not an invoice.`, r: 'Not an invoice. Just a very persuasive argument for one.' },
    { k: 'Context re-read from cache', v: `${compact(cli.cache_read)} tokens`, small: true, s: 'Cache reads, billed at a fraction of fresh input. They are why the bill is not ten times larger.', r: `The models re-read ${compact(cli.cache_read)} tokens of his projects from cache. Nobody else has read them once.` },
    { k: 'Busiest day', v: esc(longDate(w.peak_day.day)), small: true, s: `${n(w.peak_day.added)} lines written in one day.`, r: w.peak_day.day === '2026-08-09' ? `${n(w.peak_day.added)} lines in a day, across four bridge projects. The bridges went up; his blood pressure did not.` : `${n(w.peak_day.added)} lines in a day. Something got built; his blood pressure did not.` },
    { k: 'Commits found vs. GitHub graph', v: `${n(cov.found_commits)} / ${n(cov.github_graph_commits)}`, small: true, s: `Commits found by scanning every repository, against the ${n(cov.github_graph_commits)} GitHub's contribution graph credits. Most were authored with an unlinked work email.`, r: `GitHub's graph saw ${n(cov.github_graph_commits)}. The real number is ${n(cov.found_commits)}. Even his green squares are under-reporting.` },
  ];

  const modelRows = w.by_model.filter(m => m.added > 0);
  const repoRows = w.by_repo.map(r => ({ ...r, link: r.project ? `${prefix}p/${esc(r.project)}/` : r.url }));
  const unlistedW = w.unlisted;
  const landedModels = l.by_model.filter(m => m.added > 0);
  const basisParts = BASIS_ORDER.map(k => ({ name: BASIS[k][0], value: l.by_basis[k] || 0, cls: `b-${k}` }));
  const catW = ['code', 'docs', 'data', 'other'].map(k => ({ name: CAT_LABEL[k], value: w.by_category[k] || 0, cls: `c-${k}` }));
  const catL = ['code', 'docs', 'data', 'other'].map(k => ({ name: CAT_LABEL[k], value: l.by_category[k] || 0, cls: `c-${k}` }));
  const srcRows = Object.entries(w.by_source).sort((a, b) => b[1] - a[1]);

  const gaps = [
    { status: rc.sessions ? 'partial' : missingMachines ? 'pending' : 'recovered',
      label: rc.sessions ? 'Partly recovered' : missingMachines ? 'Pending export' : 'Merged',
      title: 'A second machine',
      fact: `${rc.sessions ? `A published Usage Calc receipt from that machine (${rc.sessions === 1 ? 'one session' : `${n(rc.sessions)} sessions`}, ${esc(longDate(rc.first))} – ${esc(longDate(rc.last))}) recovers ${n(rc.requests)} requests and ${usd(rc.usd)} at list price, now in the totals, and splits ${n(l.by_basis.receipt || 0)} landed lines in that repository by model. ${n(cov.receipts.skipped_measured)} more sessions in the same receipts were already in this machine’s logs and were skipped. ` : ''}${n(cov.copilot_unrecorded_added)} landed lines still carry a Copilot trailer with no telemetry or receipt behind them.`,
      fix: 'Run <code>tools/ai-ledger/ai_ledger_export.py</code> on that machine and copy its file into <code>.work/ai-ledger/exports/</code>, or drop any Usage Calc receipt or <code>usage-calc export</code> file into <code>.work/ai-ledger/receipts/</code>. Sessions are de-duplicated by ID.' },
    { status: 'partial', label: 'Commits only', title: 'January to March',
      fact: `No commits in January. ${n(cov.pre_telemetry_landed)} code and docs lines landed in ${n(cov.pre_telemetry_commits)} commits before the first telemetry (VS Code from ${esc(longDate(cov.sources.vscode?.first || data.window.since))}, Copilot CLI from ${esc(longDate(cov.sources['copilot-cli']?.first || data.window.since))}).`,
      fix: "Only commit trailers and agent authors can attribute this period, unless the other machine's VS Code history reaches back further." },
    { status: 'partial', label: 'Counted, model unknown', title: 'Copilot cloud agent and GitHub merges',
      fact: `${n(cov.cloud_agent_commits)} commits (${n(cov.cloud_agent_added)} code and docs lines) came from the Copilot coding agent; ${n(cov.cloud_agent_sessions)} remote sessions were started this year. They are counted, but their logs do not record a model. In all, ${n(cov.via_github.commits)} of Yorke’s commits (${n(cov.via_github.added)} lines) were made through GitHub itself, as squash merges and web uploads, so no local log can say which machine wrote them.`,
      fix: 'Not recoverable from logs. GitHub’s premium-request usage report lists requests by model, not lines.' },
    { status: 'partial', label: 'Partly recovered', title: 'Claude Code transcripts',
      fact: `Claude Code deletes local transcripts after 30 days; only a March statistics cache survived here. Commit trailers still name Claude on ${n(cov.claude_unrecorded_added)} landed lines. Trailers that name a model in Ethical Tech CoLab repositories belong to students, and are excluded.`,
      fix: 'Raise <code>cleanupPeriodDays</code> in <code>~/.claude/settings.json</code>. The other machine may still hold transcripts; the exporter reads them.' },
    { status: 'recovered', label: 'Recovered', title: 'An unlinked commit email',
      fact: `GitHub’s contribution graph credits ${n(cov.github_graph_commits)} commits (plus ${n(cov.restricted_contributions)} private). Scanning all repositories against five known commit identities found ${n(cov.found_commits)}.`,
      fix: 'Add the work email to the GitHub account, or use the noreply address for personal repositories.' },
    { status: 'recovered', label: 'Shown separately', title: 'Work that never left the laptop',
      fact: `${n(l.local_only_commits)} commits (${n(l.local_only_added)} lines) made after their repository’s last push exist only on this machine’s disk and are not in the landed total. Another ${n(l.local_duplicate_commits)} local-only commits predate the last push; they look like squash-merged or rebased copies of work already counted, and are ignored.`,
      fix: 'Push or prune local branches; the exporter re-checks them on every run.' },
    { status: 'unknown', label: 'Unexplained', title: 'Landed lines with no AI evidence',
      fact: `${n(cov.no_marker_added)} code and docs lines landed with no trailer, agent, telemetry or receipt behind them. They could have been typed by hand, or written on a machine this ledger cannot see.${l.uploaded_added ? ` Separately, ${n(l.uploaded_added)} lines arrived through GitHub’s web uploader, mostly SEC filings converted to Markdown; they count as data and are never attributed to a model.` : ''}`,
      fix: 'The second machine’s export is the likeliest explanation; rebuild after merging it.' },
    { status: 'missing', label: 'Not measurable', title: 'Inline completions and next-edit suggestions',
      fact: 'Ghost-text completions accepted in the editor are not written to any local log.', fix: 'Copilot’s organization metrics API covers this only for managed seats with admin access.' },
    { status: 'missing', label: 'Under-counted', title: 'Files written by scripts and shells',
      fact: 'Agents that write files through PowerShell, Python or build steps bypass edit-tool telemetry. Those lines appear only in the landed lens.', fix: 'No reliable attribution from logs; treat the written lens as a floor.' },
    { status: 'missing', label: 'Not attributable', title: 'Web chat copy and paste',
      fact: 'Code pasted from ChatGPT, Claude.ai or Microsoft 365 Copilot carries no model fingerprint once it is in a file.', fix: 'Exports of those services show message counts, not lines.' },
    { status: 'excluded', label: 'Excluded', title: 'Off-GitHub folders and scratch space',
      fact: `${n(data.other_ledgers.offgithub.added)} lines written in local folders without a GitHub remote, and ${n(data.other_ledgers.scratch.added)} in agent scratch space, are measured but not counted here.`, fix: 'Publish a folder to GitHub and the next build counts it.' },
    { status: 'excluded', label: 'Separate ledger', title: 'Microsoft work',
      fact: 'Work in Microsoft accounts and organizations, and in repositories that mirror it, is tallied in a private ledger and excluded from every figure on this page.', fix: 'Kept off the public site by design.' },
    { status: 'pending', label: 'Needs consent', title: 'Account-wide billing',
      fact: 'GitHub’s billing API can report premium requests by model across every machine and surface, including the cloud agent.', fix: 'Run <code>gh auth refresh -h github.com -s user</code>; the collector can then fetch the report. It counts requests, not lines.' },
  ];

  const tableMonths = data.months.map(m => `<tr><th scope="row">${esc(monthLabel(m.month))}</th><td>${n(m.written)}</td><td>${m.top_model ? esc(m.top_model.label) : '—'}</td><td>${n(m.landed_attributable)}</td><td>${n(m.commits)}</td></tr>`).join('');

  return `<!doctype html><html lang="en" data-tone="serious"><head>
<script>(function(){var t=new URLSearchParams(location.search).get('tone');if(t==='roast'||t==='serious')document.documentElement.setAttribute('data-tone',t);})();</script>
${head({ title, description, canonical, image: new URL('assets/brand/og.png', site.siteUrl).href, imageAlt: `${site.name}: AI ledger 2026`, prefix, extra: `<link rel="stylesheet" href="${prefix}assets/css/ledger.css">` })}
</head><body class="ledger">
${siteHeader(prefix, 'ledger', snapshot.cutoff)}
<main id="main">
<section class="hero ledger-hero"><div class="grid-bg" aria-hidden="true"></div><div class="wrap" style="position:relative">
  <span class="eyebrow">AI ledger · ${esc(longDate(data.window.since))} – ${esc(untilLabel)}</span>
  <div class="tone-switch" role="group" aria-label="Tone of voice">
    <button type="button" class="chip" data-set-tone="serious" aria-pressed="true">Holy cow</button>
    <button type="button" class="chip" data-set-tone="roast" aria-pressed="false">Roast</button>
  </div>
  <h1>${t('Holy cow, that’s <span class="display-em">a lot of code</span>.', `He didn’t write ${compact(W)} lines. He <span class="display-em">approved</span> them.`)}</h1>
  ${tp(`From ${esc(longDate(data.window.since))} to ${esc(untilLabel)}, models working at Yorke’s direction wrote <strong>${n(W)}</strong> lines of code and prose across ${n(w.sessions)} sessions on ${n(w.models)} models. Over the same period, ${n(l.commits)} commits landed ${n(l.added)} lines in the repositories of yorkerhodes3 and Ethical Tech CoLab. Each figure below says whether it was measured or inferred, and the last section lists what this method cannot see.`,
    `A loving roast of 2026: ${n(w.models)} models, ${n(w.sessions)} sessions, and one man who discovered that “make it better” is a complete engineering specification. The robots did the typing. Yorke did the prompting, the reviewing and the pushing. On ${esc(longDate(w.peak_day.day))}, judging by the ${n(w.peak_day.added)} lines, he did nothing else.`, 'lede')}
  <p class="note">${t('Printed at 50 lines a page, the measured lines alone come to about ' + n(pages) + ' pages.', 'Printed at 50 lines a page that is ' + n(pages) + ' pages, or roughly ' + (pages / 1225).toFixed(1) + ' copies of <i>War and Peace</i>, with fewer duels.')} <a href="#gaps">What this cannot see</a> · <a href="#method">How it was counted</a> · <a href="ai-ledger.json" download>Data (JSON)</a></p>
</div></section>

<section class="band" aria-labelledby="glance-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">At a glance</span><h2 id="glance-h">${t('The year in <span class="display-em">eight numbers</span>', 'Eight numbers <span class="display-em">he cannot deny</span>')}</h2></div>
  <div class="glance">${glance.map(g => `<article class="panel glance-item"><span class="k">${esc(g.k)}</span><b class="${g.small ? 'small-v' : ''}">${g.v}</b>${tp(g.s, g.r, 'cap')}</article>`).join('')}</div>
  <p class="note">Machines exported: ${n(exported)} of ${n(expected)} known${missingMachines ? ' — every total is a floor until the other machine’s export is merged' : ''}. Microsoft work is excluded. Dollar values are list-price equivalents, not charges.</p>
</div></section>

<section class="band" id="models" aria-labelledby="models-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">01 · Who wrote it</span><h2 id="models-h">${t('Lines written, <span class="display-em">by model</span>', 'The <span class="display-em">leaderboard</span> nobody asked for')}</h2>
  ${tp(`Measured lines added through each model’s own edit, create and patch tool calls. Copilot CLI reports these counts itself; VS Code’s are counted from the edit arguments the model sent. Failed edits are excluded. ${n(w.subagent_added)} lines (${pct(w.subagent_added, W)}) came from sub-agents, which are attributed to their own model.`,
    `${esc(top.label)} and ${esc(second.label || '')} did ${pct(top.added + second.added, W)} of the work, which is either a strategy or a loyalty programme. ${esc(deleter?.label || '')} deleted ${n(deleter?.removed)} lines: the only one brave enough to remove anything.`, 'lede')}</div>
  <div class="model-grid">
    <article class="panel"><h3>Models</h3>${barRows(modelRows, { label: r => `<span class="dot ${vclass(r.vendor)}" aria-hidden="true"></span>${esc(r.label)}` })}
      <p class="note">Bars show lines added. Lines removed by all models: ${n(w.removed)} (net ${n(w.net)}).</p></article>
    <article class="panel"><h3>Vendors</h3>${stack(vendors.map(v => ({ name: v.vendor, value: v.added, cls: vclass(v.vendor) })), W, 'Share of measured lines by vendor')}
      <h3 style="margin-top:22px">Tools</h3>${stack(srcRows.map(([k, v], i) => ({ name: SOURCE_LABEL[k] || k, value: v, cls: `s-${i}` })), W, 'Share of measured lines by tool')}
      ${tp(`Copilot CLI recorded ${pct(w.by_source['copilot-cli'] || 0, W)} of the measured lines. VS Code Chat covers the spring, before the CLI log begins.`, 'The terminal did most of the work. VS Code mostly watched.', 'note')}</article>
  </div>
  <div class="table-wrap"><table class="ledger-table"><caption class="sr-only">Lines written by model</caption><thead><tr><th scope="col">Model</th><th scope="col">Vendor</th><th scope="col">Added</th><th scope="col">Removed</th><th scope="col">Edit calls</th><th scope="col">Sessions</th><th scope="col">Active</th></tr></thead><tbody>${modelRows.map(m => `<tr><th scope="row"><span class="dot ${vclass(m.vendor)}" aria-hidden="true"></span>${esc(m.label)}</th><td>${esc(m.vendor)}</td><td>${n(m.added)}</td><td>${n(m.removed)}</td><td>${n(m.calls)}</td><td>${n(m.sessions)}</td><td>${esc(longDate(m.first))} – ${esc(longDate(m.last))}</td></tr>`).join('')}</tbody></table></div>
</div></section>

<section class="band" id="months" aria-labelledby="months-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">02 · When</span><h2 id="months-h">${t('The year, <span class="display-em">month by month</span>', `${esc(monthLabel(peakMonth.month).slice(0, 3))}: a <span class="display-em">cry for help</span>`)}</h2>
  ${tp('Solid bars are lines written (measured, stacked by vendor). The outlined bar is code and docs that landed in commits that month. Hatched months have no AI telemetry on any exported machine: there the commit lens is the only witness.',
    `${esc(monthLabel(peakMonth.month))} alone produced ${n(peakMonth.written)} measured lines${afterPeak && afterPeak.written < peakMonth.written / 2 ? `. ${esc(monthLabel(afterPeak.month).slice(0, 3))} looked at ${esc(monthLabel(peakMonth.month).slice(0, 3))} and quietly took a nap` : ''}.`, 'lede')}</div>
  <div class="panel chart-panel">${monthChart(data.months)}
    <ul class="legend">${VENDOR_ORDER.filter(v => data.months.some(m => m.written_by_vendor[v])).map(v => `<li><span class="dot ${vclass(v)}" aria-hidden="true"></span>${esc(v)} (written)</li>`).join('')}<li><span class="dot landed" aria-hidden="true"></span>Landed in commits (code and docs)</li><li><span class="dot nodata" aria-hidden="true"></span>No telemetry</li></ul>
    <details><summary>Show the numbers</summary><div class="table-wrap"><table class="ledger-table"><thead><tr><th scope="col">Month</th><th scope="col">Lines written</th><th scope="col">Top model</th><th scope="col">Code and docs landed</th><th scope="col">Commits</th></tr></thead><tbody>${tableMonths}</tbody></table></div></details>
  </div>
</div></section>

<section class="band" id="what" aria-labelledby="what-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">03 · What and where</span><h2 id="what-h">${t('Code, prose and <span class="display-em">data</span>', 'He writes READMEs like <span class="display-em">novels</span>')}</h2>
  ${tp(`Of the measured lines, ${pct(w.by_category.code, W)} are code and ${pct(w.by_category.docs, W)} are prose, mostly Markdown. The landed lens is heavier in data: datasets, source documents and 3D geometry that a model did not type line by line. That is why model attribution below covers only code and docs.`,
    `${n(w.by_category.docs)} lines of Markdown. Some people document their code. Yorke codes his documentation. Meanwhile ${compact(l.by_category.data)} lines of data landed, mostly JSON, the official language of “I’ll clean this up later”.`, 'lede')}</div>
  <div class="model-grid">
    <article class="panel"><h3>Written, by kind</h3>${stack(catW, null, 'Measured lines by file kind')}<h3 style="margin-top:22px">Landed, by kind</h3>${stack(catL, null, 'Landed lines by file kind')}<p class="note">Generated and vendored files (bundles, lockfiles, build output) are excluded from both: ${n(w.generated_added)} written and ${n(l.generated_added)} landed.</p></article>
    <article class="panel"><h3>Languages written</h3>${barRows(w.by_language.slice(0, 12), { label: r => esc(lang(r.ext)), color: () => 'c-code' })}</article>
  </div>
  <article class="panel" style="margin-top:18px"><h3>Projects</h3>
    ${barRows(repoRows, { label: r => (r.link ? `<a href="${r.link}">${esc(r.title || r.name)}</a>` : esc(r.title || r.name)), color: r => vclass(r.models[0]?.vendor) })}
    <p class="note">Lines written per repository; the bar takes the colour of its leading model’s vendor. ${n(unlistedW.repos)} further repositories (${n(unlistedW.added)} lines) are private, withdrawn or not yet listed in the portfolio, and are counted without being named.</p></article>
</div></section>

<section class="band" id="landed" aria-labelledby="landed-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">04 · What landed</span><h2 id="landed-h">${t('From the editor <span class="display-em">into git</span>', 'Who gets <span class="display-em">the credit</span>?')}</h2>
  ${tp(`Every 2026 commit in the 96 repositories of yorkerhodes3 and Ethical Tech CoLab, on every branch, de-duplicated by commit. A commit counts if Yorke authored it, or if an agent authored it under his direction. Students’ and collaborators’ work is excluded, even when their trailers name a Claude model. ${pct((l.by_basis.trailer || 0) + (l.by_basis.agent || 0) + (l.by_basis.joined || 0) + (l.by_basis.receipt || 0), l.attributable)} of the landed code and docs can be tied to an assistant; the rest is labelled.`,
    `${n(l.commits)} commits, ${compact(l.added)} lines. Commits signed “Co-authored-by: Copilot” carried ${pct(l.by_label['ai-coauthored'] || 0, l.added)} of the landed lines. Yorke’s commit history reads like an acceptance speech: “I couldn’t have done it without my team.”`, 'lede')}</div>
  <div class="model-grid">
    <article class="panel"><h3>How each line was attributed</h3>${stack(basisParts, l.attributable, 'Landed code and docs by attribution basis')}
      <dl class="basis">${BASIS_ORDER.map(k => `<div><dt><span class="dot b-${k}" aria-hidden="true"></span>${esc(BASIS[k][0])}</dt><dd>${esc(BASIS[k][1])}</dd></div>`).join('')}</dl></article>
    <article class="panel"><h3>Landed code and docs, by model</h3>${barRows(landedModels.slice(0, 14), { label: r => `<span class="dot ${vclass(r.vendor)}" aria-hidden="true"></span>${esc(r.label)}` })}
      <p class="note">Telemetry joins split a commit’s lines by the models that edited the same repository within ${n(config?.joinWindowDays ?? 3)} days. They are inferences, not measurements.</p></article>
  </div>
  <article class="panel" style="margin-top:18px"><h3>Projects, by lines landed</h3>
    ${barRows(l.by_repo.map(r => ({ ...r, link: r.project ? `${prefix}p/${esc(r.project)}/` : r.url, vendor: r.top_model?.vendor })), { label: r => (r.link ? `<a href="${r.link}">${esc(r.title || r.name)}</a>` : esc(r.title || r.name)), color: r => vclass(r.vendor) })}
    <p class="note">Non-generated lines added, including data. ${n(l.unlisted.repos)} unnamed repositories add ${n(l.unlisted.added)} lines in ${n(l.unlisted.commits)} commits.</p></article>
</div></section>

<section class="band" id="cost" aria-labelledby="cost-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">05 · What it took</span><h2 id="cost-h">${t('Requests, tokens and <span class="display-em">list price</span>', 'The <span class="display-em">receipt</span>')}</h2>
  ${tp(`Copilot CLI writes a price into its local ledger for every request; this follows <a href="https://github.com/Ethical-Tech-CoLab/usage-calc">Usage Calc</a> and reads channel prices from the ledger, converting at GitHub’s documented 1 AI credit = US$0.01. VS Code records credits only on newer requests (${n(vs.credits_known)} of ${n(vs.requests)} here).${rc.sessions ? ` The other machine’s published receipt is priced the same way.` : ''} Together that is ${usd(s.total_usd)}. None of this is an invoice, and subscription allowances are not modelled.`,
    `${usd(s.total_usd)} at list price. On this machine’s CLI that works out to ${usd(cli.usd / Math.max(1, (w.by_source['copilot-cli'] || 0) / 1000))} per thousand lines. The cheapest model, ${esc(cheapest?.label || '—')}, cost ${usd(cheapest?.usd_per_kloc)} per thousand lines. ${esc(priciest?.label || '—')} charged ${usd(priciest?.usd_per_kloc)}: artisanal, small-batch code.`, 'lede')}</div>
  <div class="glance">
    <article class="panel glance-item"><span class="k">Copilot CLI requests</span><b>${n(cli.requests)}</b><p class="cap">${usd(cli.usd)} list-price equivalent · ${n(cli.hours)} hours of summed request time (not elapsed time)</p></article>
    <article class="panel glance-item"><span class="k">VS Code agent requests</span><b>${n(vs.requests)}</b><p class="cap">${n(vs.credits)} AI credits where recorded (${usd(vs.credits / 100)}) · ${n(vs.premium)} premium-request units on older requests</p></article>
    <article class="panel glance-item"><span class="k">Other machine, from its receipt</span><b>${rc.sessions ? n(rc.requests) : '—'}</b><p class="cap">${rc.sessions ? `${usd(rc.usd)} list-price equivalent in ${rc.sessions === 1 ? 'one session' : `${n(rc.sessions)} sessions`}, ${esc(longDate(rc.first))} – ${esc(longDate(rc.last))}, mostly ${esc(rc.models[0]?.label || '')}. Requests and price only: a receipt records no lines.` : 'No receipt from an unexported machine yet.'}</p></article>
    <article class="panel glance-item"><span class="k">Fresh tokens in and out</span><b>${compact(cli.tokens)}</b><p class="cap">Copilot CLI, plus ${compact(cli.cache_read)} cache-read tokens. Input already includes cache traffic; nothing here is double-counted.</p></article>
  </div>
  <div class="table-wrap"><table class="ledger-table"><caption class="sr-only">Copilot CLI list-price equivalent by model</caption><thead><tr><th scope="col">Model</th><th scope="col">Requests</th><th scope="col">List-price equiv.</th><th scope="col">Lines written (CLI)</th><th scope="col">$ per 1,000 lines</th></tr></thead><tbody>${cli.models.map(m => `<tr><th scope="row"><span class="dot ${vclass(m.vendor)}" aria-hidden="true"></span>${esc(m.label)}</th><td>${n(m.requests)}</td><td>${usd(m.usd)}</td><td>${n(m.written)}</td><td>${m.usd_per_kloc == null ? '—' : usd(m.usd_per_kloc)}</td></tr>`).join('')}</tbody></table></div>
  <article class="panel" style="margin-top:18px"><h3>Electricity and water: estimated, not metered</h3>
    ${tp(`Applying OpenAI’s published per-query statistics (<a href="https://openai.com/index/how-much-water-and-electricity-does-ai-use/">9 December 2026</a>) to ${n(s.model_requests)} Copilot model requests (this machine’s CLI ledger${rc.sessions ? ' plus the other machine’s receipt' : ''}), at one request per study query, gives the scenarios below. VS Code chat requests are left out because each one bundles many model calls. The mean equals about ${householdDays.toFixed(1)} days of an average U.S. household’s electricity. These are scenarios, not bounds or measurements. The two water columns must not be added.`,
      `At the study’s mean, a year of prompting used about ${householdDays.toFixed(1)} days of an average U.S. home’s electricity. The real energy drain was reviewing ${n(W)} lines.`)}
    <div class="table-wrap"><table class="ledger-table"><thead><tr><th scope="col">Per-query scenario</th><th scope="col">Wh per request</th><th scope="col">Electricity</th><th scope="col">Data-center water</th><th scope="col">Generation water (U.S.)</th></tr></thead><tbody>${s.resources.map(r => `<tr><th scope="row">${esc(r.scenario)}</th><td>${r.wh_per_request}</td><td>${n(r.kwh)} kWh</td><td>${n(r.dc_water_l)} L</td><td>${n(r.grid_water_l)} L</td></tr>`).join('')}</tbody></table></div></article>
</div></section>

<section class="band" id="gaps" aria-labelledby="gaps-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">06 · What this cannot see</span><h2 id="gaps-h">${t('Gaps, and <span class="display-em">how to close them</span>', 'Excuses, <span class="display-em">itemised</span>')}</h2>
  ${tp('Missing evidence is not a zero. Each row states what is known, whether it was recovered, and the next step.',
    'Every great ledger has an alibi section. Here is his, in the order a forensic accountant would read it.', 'lede')}</div>
  <div class="gaps">${gaps.map(g => `<article class="panel gap"><div class="gap-head"><h3>${esc(g.title)}</h3><span class="badge st-${g.status}">${esc(g.label)}</span></div><p>${g.fact}</p><p class="fix"><b>Next step:</b> ${g.fix}</p></article>`).join('')}</div>
</div></section>

<section class="band" id="method" aria-labelledby="method-h"><div class="wrap">
  <div class="section-head"><span class="eyebrow">07 · Inspector’s notes</span><h2 id="method-h">How this was <span class="display-em">counted</span></h2></div>
  <div class="method panel"><ol>
    <li><b>Three lenses, never added together.</b> <i>Written</i> is measured on each machine from the assistants’ own edit telemetry. <i>Landed</i> is every 2026 commit Yorke authored or directed, read from GitHub on every branch and de-duplicated by commit. <i>Attributed</i> assigns landed code and docs to a model by commit trailer or agent author, or else by joining the commit to the same repository’s telemetry in the preceding ${n(config?.joinWindowDays ?? 3)} days, or to a published receipt from a machine not yet exported. Attribution is an inference.</li>
    <li><b>Written.</b> Copilot CLI records <code>linesAdded</code> and <code>linesRemoved</code> on every successful edit, create and patch call, with the issuing model; sub-agents carry their own model. VS Code Copilot Chat lines are counted from the edit arguments the model sent (created content, replaced strings, patch hunks), not from editor ranges, which inflate whole-file rewrites. Claude Code and Codex transcripts are read the same way when present.</li>
    <li><b>Landed.</b> Merge commits, bots and generated or vendored files (lockfiles, bundles, build output) are excluded, and so are ${n(l.squashed_commits)} branch commits of pull requests that were squash-merged, because the merged commit already carries their lines. ${n(l.unmerged_commits)} pushed commits (${n(l.unmerged_added)} lines) sit on branches never merged and are counted. A commit counts if one of Yorke’s five commit identities authored it, or if an AI agent authored it in his repository or under his direction (a trailer, a pull request or no other human author). Data and asset lines, including files added through GitHub’s web uploader, are counted but not attributed to a model.</li>
    <li><b>Scope.</b> Repositories owned by yorkerhodes3 and Ethical Tech CoLab, ${esc(longDate(data.window.since))} to ${esc(untilLabel)}, local midnight. Microsoft work is tallied in a separate private ledger. A repository is named only if it is public and not withdrawn from the portfolio, or is an approved case study; others are counted without names.</li>
    <li><b>Money.</b> Copilot CLI cost comes from <code>token_details_json</code>, which reconciles to the cent with each request’s recorded charge. One billion nano-AIU is one AI credit, and one AI credit is US$0.01. VS Code credits are added where the client recorded them. A published <a href="https://github.com/Ethical-Tech-CoLab/usage-calc">Usage Calc</a> receipt from a machine not yet exported adds that session’s requests and price by model, once: sessions already in an export are skipped, and each receipt day is assumed to follow the session’s overall model mix. These are list-price equivalents, not charges.</li>
    <li><b>Privacy.</b> The exports and this page carry counts only: no prompts, responses, file paths or commit messages. Identity emails are stored as hashes.</li>
    <li><b>Reproduce.</b> <code>python tools/ai-ledger/ai_ledger_export.py</code> on each machine (or copy that machine’s Usage Calc receipts into <code>.work/ai-ledger/receipts/</code>), <code>python tools/ai-ledger/collect_github.py yorkerhodes3 yorkerhodes3 Ethical-Tech-CoLab</code>, then <code>python tools/ai-ledger/build_ledger.py</code> and <code>npm run build</code>.</li>
  </ol>
  <p class="note">Method lineage: <a href="https://github.com/Ethical-Tech-CoLab/usage-calc">Usage Calc</a> · <a href="https://yorkerhodes3.github.io/earth-titans/methods.html">Earth Titans: Methods</a> · <a href="https://ethical-tech-colab.github.io/manhattan-bridge-noise-dumbo/usage/usage-dashboard.html">Silencing the Span: what this investigation cost</a>. Volume is not value: nothing here measures whether any line was worth writing. Ledger generated ${esc(longDate(data.generated))}.</p></div>
</div></section>
</main>
${siteFooter(snapshot, site.colabUrl, prefix)}
<script type="module" src="${prefix}assets/js/ledger.js"></script>
</body></html>`;
}
