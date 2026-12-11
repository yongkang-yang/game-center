import { activeSites, PARALLEL_SITE_CAPABILITY } from '../games/garden/src/expansion.js';
import { homeDone } from '../games/garden/src/home-expansion.js';
import { HOME } from '../games/garden/src/islands.js';
import type { Garden } from '../games/garden/src/sim.js';
import { HttpError } from './game-db.js';
import { memberView } from './garden-mysteries.js';

// Frozen snapshot of the projects understood by deployed pages that do not send x-garden-sites.
const legacySites = new Set([
  'home_land', 'home_cottage', 'home_pond', 'home_final_land', 'home_landscape', 'manor_fountain', 'manor_woodshop',
  'factory_3', 'sailboat_platform_1', 'sailboat_platform_2', 'sailboat_platform_3',
  'cable_platform_1', 'cable_platform_2', 'cable_platform_3', 'airport_platform_1', 'airport_platform_2', 'airport_platform_3',
  'runway_1', 'runway_2', 'runway_3', 'airport_terminal', 'airport_tower', 'airport_hangar',
  'farm', 'pigsty', 'barn', 'factory', 'sawmill', 'resource-beach', 'factory_2', 'volcano_anchor',
  'resource-volcano', 'resource-tropical', 'resource-snow', 'refinery', 'blacksmith', 'mixer',
  'blacksmith_2', 'blacksmith_3', 'mixer_2', 'mixer_3', 'refinery_2', 'refinery_3', 'brick_kiln', 'glass_workshop',
]);

export function requireSupportedGardenSite(g: Pick<Garden, 'expansion'>, advertisedSites?: string | null, settleThrough?: number) {
  const sites = activeSites(g.expansion).filter(site => settleThrough === undefined || !site.readyAt || site.readyAt > settleThrough);
  const supported = advertisedSites == null ? legacySites : new Set(advertisedSites.split(','));
  if ((sites.length > 1 && !supported.has(PARALLEL_SITE_CAPABILITY)) || sites.some(site => !supported.has(site.project))) {
    throw new HttpError(409, '花园有新版本了，请刷新页面后再继续', 'refresh_required');
  }
}

export function gardenClientView(g: Garden, who: string, advertisedSites?: string | null, now?: number) {
  const view = memberView(g, who, now);
  if (advertisedSites != null) return view;
  // Old pages read island.level and land project records for terrain. Preserve their view of legacy land.
  const home = view.islands.find(i => i.id === HOME);
  if (home?.terrainLevel && home.terrainLevel > home.level
    && !homeDone(view, home.terrainLevel === 3 ? 'home_final_land' : 'home_land')) home.level = home.terrainLevel;
  return view;
}
