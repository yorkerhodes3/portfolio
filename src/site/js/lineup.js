export function selectLineup(entries, search) {
  const values = new URLSearchParams(search).getAll('reels');
  if (values.length > 1) throw new Error('Specify reels once; separate selections with commas.');
  const value = (values[0] ?? 'all').trim();
  const features = entries.filter(p => p.format === 'epic' || p.format === 'reel');
  const items = entries.filter(p => !p.format);
  const projectCuts = format => new Map(features.filter(p => p.projectCut && p.format === format).map(p => [p.id, p]));
  const reels = projectCuts('reel');
  const program = items.map(p => reels.get(p.id) || p);
  if (!items.length) throw new Error('There are no approved projects to show.');
  if (value === 'all') return program;
  if (value === 'project-reels' || value === 'project-epics') {
    const cuts = projectCuts(value === 'project-reels' ? 'reel' : 'epic');
    const selected = items.map(p => cuts.get(p.id)).filter(Boolean);
    if (!selected.length) throw new Error('No approved project cuts for this program.');
    return selected;
  }
  if (value === 'films') {
    const films = items.filter(p => p.video);
    if (!films.length) throw new Error('There are no edited films in this collection.');
    return films;
  }
  const selected = new Set();
  for (const raw of value.split(',')) {
    const token = raw.trim();
    const byId = items.find(p => p.id === token) || features.find(p => `${p.format}:${p.id}` === token);
    if (byId) { selected.add(byId); continue; }
    const range = /^([1-9]\d*)(?:-([1-9]\d*))?$/.exec(token);
    if (!range) throw new Error(`Unknown or empty reel selection: "${token}".`);
    const first = Number(range[1]), last = Number(range[2] || range[1]);
    if (last < first || last > items.length) throw new Error(`Range "${token}" must be ascending and within 1–${items.length}.`);
    for (let i = first - 1; i < last; i++) selected.add(program[i]);
  }
  return [...selected];
}
