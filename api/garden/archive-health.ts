import { gameDb, HttpError, json } from '../../lib/game-db.js';
import { authorizeLedger } from './economy.js';
import { archiveHealth } from '../../lib/garden-archive.js';

export async function GET(req: Request) {
  try {
    authorizeLedger(req);
    return json({ enabled: process.env.GARDEN_ARCHIVE_ENABLED === 'true' && process.env.VERCEL_ENV === 'production',
      health: await archiveHealth(gameDb('garden')), budgetAlertsAreHardCap: false,
      requestAccounting: 'completed-invocations-only', objectInventory: 'verified-only' });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    return json({ error: 'Archive health is unavailable' }, 503);
  }
}
