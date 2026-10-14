// GET /api/garden/weather            -> { stations: [{ id, name, lat, lon, region }] }   (for the location picker)
// GET /api/garden/weather?lat=&lon=  -> { weather }                                       (preview a place)
import { json, fail, HttpError } from '../../lib/game-db.js';
import { buienradarFeed } from '../../lib/buienradar.js';
import { listStations, weatherFrom } from '../../games/garden/src/weather.js';

export async function GET(req: Request) {
  try {
    const feed = await buienradarFeed();
    if (!feed) throw new HttpError(502, '暂时拿不到 Buienradar 的天气');
    const q = new URL(req.url).searchParams;
    if (q.has('lat')) {
      const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new HttpError(400, '位置不对');
      return json({ weather: weatherFrom(feed, lat, lon, Date.now()) });
    }
    return json({ stations: listStations(feed) });
  } catch (e) { return fail(e); }
}
