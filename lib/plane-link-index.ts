// Persistent URL associations only. No work item lifecycle is mirrored here.
import { gameDb, HttpError } from './game-db.js';
import { PLANE_PROJECT } from './plane.js';
type Sql = ReturnType<typeof gameDb>;

export async function indexReady(sql: Sql) {
  const rows = await sql`SELECT bootstrap_complete FROM garden_plane_link_index WHERE project_id = ${PLANE_PROJECT}::uuid`;
  return rows[0]?.bootstrap_complete === true;
}
export async function replaceItemLinks(sql: Sql, id: string, urls: string[], observedAt: string) {
  await sql`INSERT INTO garden_plane_wish_links (project_id, work_item_id, wish_urls, observed_at)
    VALUES (${PLANE_PROJECT}::uuid, ${id}::uuid, ${JSON.stringify(urls)}::jsonb, ${observedAt}::timestamptz)
    ON CONFLICT (project_id, work_item_id) DO UPDATE
      SET wish_urls = EXCLUDED.wish_urls, observed_at = EXCLUDED.observed_at
      WHERE garden_plane_wish_links.observed_at <= EXCLUDED.observed_at`;
}
export async function itemUrls(sql: Sql, id: string): Promise<string[]> {
  const rows = await sql`SELECT wish_urls FROM garden_plane_wish_links WHERE project_id = ${PLANE_PROJECT}::uuid AND work_item_id = ${id}::uuid`;
  return (rows[0]?.wish_urls as string[] | undefined) ?? [];
}
export async function associationsFor(sql: Sql, urls: string[]) {
  if (!await indexReady(sql)) throw new HttpError(503, 'Plane link index is not initialized');
  const out = new Map<string, string[]>();
  for (const url of urls) {
    const rows = await sql`SELECT work_item_id FROM garden_plane_wish_links
      WHERE project_id = ${PLANE_PROJECT}::uuid AND wish_urls @> ${JSON.stringify([url])}::jsonb`;
    out.set(url, rows.map((row) => row.work_item_id as string));
  }
  return out;
}
