/**
 * NavLink ignores the query string, so links like /driver and /driver?view=mine
 * would all light up. When a list has links that differ only by query, the
 * query decides which one is active.
 */
export function queryAwareClass(link, links, location, base = '') {
  const [path, query = ''] = link.to.split('?');
  const siblings = links.filter((l) => l.to.split('?')[0] === path);
  if (siblings.length < 2) return undefined; // plain NavLink behaviour
  const current = new URLSearchParams(location.search);
  const wanted = new URLSearchParams(query);
  const active =
    location.pathname === path &&
    (query ? [...wanted.entries()].every(([k, v]) => current.get(k) === v) : !siblings.some((s) => s.to.includes('?') && [...new URLSearchParams(s.to.split('?')[1]).entries()].every(([k, v]) => current.get(k) === v)));
  return `${base}${active ? ' active' : ''}`.trim();
}
