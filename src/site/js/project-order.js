const rolePriority = role => ['built', 'co-built'].includes(role) ? 0 : role === 'advisor-prof' ? 1 : 2;

export function compareProjects(a, b, sort = 'newest') {
  return rolePriority(a.contribution.role) - rolePriority(b.contribution.role)
    || (sort === 'title' ? 0 : b.contribution.date.localeCompare(a.contribution.date))
    || a.title.localeCompare(b.title)
    || a.id.localeCompare(b.id);
}
