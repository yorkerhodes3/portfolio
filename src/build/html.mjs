import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = ym => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const longDate = d => { const [y, m, day] = d.split('-'); return `${MONTHS[Number(m) - 1]} ${Number(day)}, ${y}`; };
export const PORTFOLIO_TITLE = 'Open Source & Case Study Portfolio';
export const PORTFOLIO_SCOPE = 'Publicly visible open-source work and explicitly approved case studies with private source. Private code and unapproved proprietary work are not published.';

// GitHub Pages lets browsers cache CSS and JS for ten minutes. Versioning their URLs by content keeps a
// freshly deployed page from rendering with a stylesheet or script cached from the previous deploy.
const versionedSources = [
  ...['css', 'js'].flatMap(dir => readdirSync(new URL(`../site/${dir}/`, import.meta.url)).sort().map(f => new URL(`../site/${dir}/${f}`, import.meta.url))),
  new URL('./showcase.mjs', import.meta.url), // builds assets/js/showcase.js
];
export const ASSET_VERSION = versionedSources.reduce((h, f) => h.update(readFileSync(f)), createHash('sha256')).digest('hex').slice(0, 10);
export const asset = path => `${path}?v=${ASSET_VERSION}`;

export function frameworkSummaries(projects, counts, vocab) {
  const methods = { ...counts.byMethod };
  delete methods.blockchain;
  delete methods.ethereum;
  const blockchain = projects.filter(p => p.methodTags.some(tag => tag === 'blockchain' || tag === 'ethereum')).length;
  if (blockchain) methods['blockchain,ethereum'] = blockchain;
  const domains = Object.fromEntries(Object.entries(counts.byDomain).filter(([tag]) => !['collaboration', 'creative-media'].includes(tag)));
  return {
    methods: { counts: methods, labels: { ...vocab.facets.method.tags, 'blockchain,ethereum': 'Blockchain & Ethereum' } },
    domains: { counts: domains, labels: vocab.facets.domain.tags },
  };
}

export function depthRoles(counts, roles) {
  return [
    ['Built / Co-built', (counts.built || 0) + (counts['co-built'] || 0)],
    ...Object.entries(roles).filter(([key]) => !['built', 'co-built'].includes(key))
      .map(([key, label]) => [label, counts[key] || 0]),
  ].filter(([, count]) => count > 0);
}

export function featuredProjects(config, projects) {
  const ids = config?.enabled ? config.projects : [];
  if (!Array.isArray(ids) || ids.length > 3 || new Set(ids).size !== ids.length) throw new Error('Featured projects must be a list of at most three distinct IDs');
  return ids.map(id => {
    const project = projects.find(p => p.id === id);
    if (!project) throw new Error(`Featured project not found: ${id}`);
    return project;
  });
}

export function head({ title, description, canonical, image, imageAlt, prefix, extra = '' }) {
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Yorke E. Rhodes III · Portfolio">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:alt" content="${esc(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="icon" href="${prefix}assets/brand/favicon.svg" type="image/svg+xml">
<link rel="icon" href="${prefix}assets/brand/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${prefix}assets/brand/apple-touch-icon.png">
<meta name="theme-color" content="#120c1a">
<link rel="stylesheet" href="${prefix}${asset('assets/css/tokens.css')}">
<link rel="stylesheet" href="${prefix}${asset('assets/css/site.css')}">
${extra}`;
}

export function siteHeader(prefix, current, cutoff) {
  const link = (href, label, key) => `<a href="${prefix}${href}"${current === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<a class="skip" href="#main">Skip to content</a>
<header class="site-head"><div class="wrap">
  <div class="site-identity">
    <a class="brand" href="${prefix}./">Yorke E. <span>Rhodes III</span></a>
    <p class="site-subtitle">${esc(PORTFOLIO_TITLE)} · work since ${esc(monthLabel(cutoff.slice(0, 7)))}</p>
  </div>
  <nav class="nav" aria-label="Site">${link('./#framework', 'Framework', 'framework')}${link('./#work', 'Work', 'work')}${link('./#downloads', 'Downloads', 'downloads')}${link('ai-ledger/', 'AI ledger', 'ledger')}<a href="https://www.linkedin.com/in/yorkerhodes">LinkedIn</a><a href="https://github.com/yorkerhodes3">GitHub</a></nav>
</div></header>`;
}

export function siteFooter(snapshot, colabUrl, prefix = '') {
  return `<footer class="site-foot"><div class="wrap">
  <div class="footer-grid">
    <div class="footer-identity">
      <p class="footer-name">Yorke E. <span>Rhodes III</span></p>
      <p>Making complex decisions testable through open-source work and approved case studies.</p>
      <p class="footer-period">Work since ${esc(monthLabel(snapshot.cutoff.slice(0, 7)))}</p>
    </div>
    <nav aria-labelledby="footer-navigate-h">
      <p class="footer-heading" id="footer-navigate-h">Navigate</p>
      <ul class="footer-links">
        <li><a href="${prefix}./#framework">Framework</a></li>
        <li><a href="${prefix}./#work">Work</a></li>
        <li><a href="${prefix}./#downloads">Downloads</a></li>
        <li><a href="${prefix}ai-ledger/">AI ledger</a></li>
      </ul>
    </nav>
    <nav aria-labelledby="footer-connect-h">
      <p class="footer-heading" id="footer-connect-h">Connect</p>
      <ul class="footer-links">
        <li><a href="https://www.linkedin.com/in/yorkerhodes">LinkedIn</a></li>
        <li><a href="https://github.com/yorkerhodes3">GitHub</a></li>
        <li><a href="${esc(colabUrl)}">Ethical Tech CoLab</a></li>
      </ul>
    </nav>
  </div>
  <div class="footer-meta">
    <span>© ${new Date().getUTCFullYear()} Yorke E. Rhodes III</span>
    <span>Inventory as of <strong>${esc(longDate(snapshot.inventoryDate))}</strong></span>
    <a href="https://github.com/yorkerhodes3/portfolio">Source & corrections</a>
  </div>
  <div class="footer-notes">
    <p>${esc(PORTFOLIO_SCOPE)} The catalog covers work in <a href="https://github.com/yorkerhodes3">yorkerhodes3</a> and <a href="https://github.com/Ethical-Tech-CoLab">Ethical-Tech-CoLab</a> created or substantively advanced since ${esc(longDate(snapshot.cutoff))}.${snapshot.complete ? '' : ' <strong>The last refresh could not list every repository; coverage is incomplete.</strong>'}</p>
    <p>Each project's <code>portfolio.json</code> records its evidence, role and credits, drawn from repository history, project documentation, or explicit owner confirmation for curated case studies. Student work is credited to the students, with Yorke as Advisor/Prof. Screenshots come from the projects' own sites or the owner.</p>
  </div>
</div></footer>`;
}
