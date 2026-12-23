// `?date=2027-06-21` previews the garden on another day, `?month=6` on the 15th of a month: season, sun and solar term.
/** The previewed day at noon, or null for today. Junk is ignored. */
export function previewDate(search = typeof location === 'undefined' ? '' : location.search): Date | null {
  const q = new URLSearchParams(search), d = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(q.get('date') ?? ''), m = Number(q.get('month'));
  if (d) { const at = new Date(+d[1], +d[2] - 1, +d[3], 12); return at.getMonth() === +d[2] - 1 && at.getDate() === +d[3] ? at : null; }
  return Number.isInteger(m) && m >= 1 && m <= 12 ? new Date(new Date().getFullYear(), m - 1, 15, 12) : null;
}
