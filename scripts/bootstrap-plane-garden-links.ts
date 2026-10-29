// Run offline after applying db/garden-plane-links.sql, with the webhook disabled.
// Credentials are process-environment only; never pass or print their values.
import { setTimeout as delay } from 'node:timers/promises';
import { gameDb } from '../lib/game-db.js';
import { projectItems, issueLinks, PLANE_PROJECT } from '../lib/plane.js';
import { replaceItemLinks } from '../lib/plane-link-index.js';
import { wishUrlsIn } from '../lib/wish-sync.js';

async function main() {
  if (!process.argv.includes('--apply')) {
    console.log('Plan only: apply the SQL on a disposable branch first; then use --apply --confirm-hook-disabled --confirm-project-quiescent with PLANE_API_KEY and GARDEN_DATABASE_URL injected. This command indexes references only, never task states or GitHub progress.');
    return;
  }
  if (!process.argv.includes('--confirm-hook-disabled') || !process.argv.includes('--confirm-project-quiescent')) throw new Error('Disable the Plane webhook and pause DUET link/description edits during bootstrap; pass --confirm-hook-disabled --confirm-project-quiescent.');
  const sql = gameDb('garden');
  await sql`INSERT INTO garden_plane_link_index (project_id, bootstrap_complete) VALUES (${PLANE_PROJECT}::uuid, false)
    ON CONFLICT (project_id) DO UPDATE SET bootstrap_complete = false, updated_at = now()`;
  const items = await projectItems();
  let indexed = 0;
  for (const item of items) {
    const started = new Date().toISOString();
    let links;
    for (;;) {
      try { links = await issueLinks(item.id, item); break; }
      catch (error) {
        const wait = (error as { retryAfter?: number }).retryAfter;
        if (!wait) throw error;
        await delay(Math.min(wait, 120) * 1000);
      }
    }
    await replaceItemLinks(sql, item.id, wishUrlsIn(links.description, links.urls), started);
    indexed++;
    console.log(JSON.stringify({ indexed, total: items.length }));
    // Body is already in the project list; one link request per item stays below 60/minute.
    await delay(1300);
  }
  // Refuse to certify a moving project snapshot. Rerun rather than losing a new association.
  const current = await projectItems();
  if (current.length !== items.length || current.some((item) => !items.some((old) => old.id === item.id && old.updated_at === item.updated_at && old.description_html === item.description_html))) throw new Error('Project changed during bootstrap; leave the index disabled and rerun.');
  await sql`DELETE FROM garden_plane_wish_links WHERE project_id = ${PLANE_PROJECT}::uuid
    AND work_item_id NOT IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(current.map((item) => item.id))}::jsonb))`;
  await sql`UPDATE garden_plane_link_index SET bootstrap_complete = true, updated_at = now() WHERE project_id = ${PLANE_PROJECT}::uuid`;
  console.log(JSON.stringify({ bootstrapComplete: true, indexed }));
}
main().catch(() => { console.error('Plane link bootstrap failed; the index remains incomplete and no GitHub issue was closed.'); process.exitCode = 1; });
