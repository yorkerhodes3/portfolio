const rolePriority = role => ['built', 'co-built'].includes(role) ? 0 : role === 'advisor-prof' ? 1 : 2;

export function compareProjects(a, b, sort = 'newest') {
  return rolePriority(a.contribution.role) - rolePriority(b.contribution.role)
    || (sort === 'title' ? 0 : b.contribution.date.localeCompare(a.contribution.date))
    || a.title.localeCompare(b.title)
    || a.id.localeCompare(b.id);
}

// Default order: role priority and newest contribution, then any curated placements from config/project-order.json.
export function orderProjects(projects, placeAfter = {}) {
  let ordered = [...projects].sort(compareProjects);
  for (const [anchorId, ids] of Object.entries(placeAfter || {})) {
    const anchor = ordered.find(p => p.id === anchorId);
    if (!anchor) continue;
    const moving = ids.map(id => ordered.find(p => p.id === id))
      .filter((p, i, list) => p && p !== anchor && list.indexOf(p) === i && rolePriority(p.contribution.role) === rolePriority(anchor.contribution.role));
    ordered = ordered.filter(p => !moving.includes(p));
    ordered.splice(ordered.indexOf(anchor) + 1, 0, ...moving);
  }
  return ordered;
}
