import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from './game-db.js';

const digest = (token: string) => createHash('sha256').update(token).digest();
export const tokensMatch = (actual: string, expected: string) => timingSafeEqual(digest(actual), digest(expected));

function ledgerAdminToken() {
  const token = process.env.GARDEN_LEDGER_ADMIN_TOKEN;
  return token && token.length >= 32 ? token : null;
}

export function hasLedgerAdminToken(req: Request) {
  const expected = ledgerAdminToken();
  const actual = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  return expected !== null && tokensMatch(actual, expected);
}

export function authorizeLedger(req: Request) {
  if (!ledgerAdminToken()) throw new HttpError(503, 'Ledger administrator access is not configured');
  if (!hasLedgerAdminToken(req)) throw new HttpError(403, 'Administrator access required');
}
