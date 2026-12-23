// Read-only rule audit. Does not connect to any database or read environment secrets.
import { MATERIALS, type MaterialId, type Stock, SP, stockSP, landscapeMaterials } from '../games/garden/src/materials';
import { FACTORIES, recipeFor } from '../games/garden/src/industry';
import { SELL_PRICE, EMERGENCY_CATALOG } from '../games/garden/src/market';
import { PROJECTS, projectOf, homeSubproject, projectClosed, type ProjectId, type ProjectInfo } from '../games/garden/src/expansion';
import { materialDetails, UPGRADE_COSTS } from '../games/garden/src/warehouse';
import { STORAGE_CAPS } from '../games/garden/src/warehouse-capacity';
import { newGarden } from '../games/garden/src/sim';
import { LANDSCAPE } from '../games/garden/src/landscape';
import { AMENITIES } from '../games/garden/src/manor-amenities';
import { TRAVEL_PRICE } from '../games/garden/src/airport-operations';
import { FREIGHTER_PRICE, FREIGHTER_MATERIALS, PLANE_SP, LOCAL_SP, STATION_SP, PRODUCTION_RATE, HANDLING_RATE, LEG_MS, BRIDGE_MS } from '../games/garden/src/tropical-island';

const g = newGarden('Audit fixture', { id: 'audit', nick: 'Audit' }, Date.UTC(2026, 10, 17));
g.expansion.built = PROJECTS.map(p => ({ project: p.id, at: g.createdAt, by: ['audit'], names: ['Audit'] }));

function expand(stock: Stock, level: number) {
  const raw: Stock = {}, factoryHours: Record<string, number> = {};
  const visit = (id: MaterialId, n: number) => {
    const f = FACTORIES.find(f => f.recipes.some(r => r.output === id));
    if (!f) { raw[id] = (raw[id] ?? 0) + n; return; }
    const base = f.recipes.find(r => r.output === id)!;
    // Select a real tier, preserving the same tuning used by queueFactory.
    const fixture = structuredClone(g);
    fixture.expansion.built = fixture.expansion.built.filter(p => !p.project.startsWith(`${f.id}_`) || Number(p.project.at(-1)) <= level);
    const r = recipeFor(fixture, f.id, base), batches = Math.ceil(n / r.amount);
    factoryHours[f.id] = (factoryHours[f.id] ?? 0) + batches * r.minutes / 60;
    for (const [input, amount] of Object.entries(r.inputs)) visit(input as MaterialId, batches * amount!);
  };
  for (const [id, n] of Object.entries(stock)) visit(id as MaterialId, n!);
  return { raw, rawSP: stockSP(raw), factoryHours, parallelWorkDays: Math.max(0, ...Object.values(factoryHours)) / 24 };
}

function sumStock(stocks: Stock[]) {
  const total: Stock = {};
  for (const stock of stocks) for (const [id, n] of Object.entries(stock) as [MaterialId, number][]) {
    total[id] = (total[id] ?? 0) + n;
  }
  return total;
}

const projects = (ids: ProjectId[]) => ids.map(id => projectOf(id)!);
const manorLevel2 = projects(['farm', 'home_land', 'home_cottage', 'home_pond']);
const manorIndustry = projects(['pigsty', 'barn', 'factory', 'sawmill', 'brick_kiln']);
const manorLevel3 = projects(['home_final_land', 'home_landscape']);
const manorOptional = projects(Object.values(AMENITIES).map(a => a.project));
function projectTotals(projects: ProjectInfo[]) {
  const materials = sumStock(projects.map(p => p.materials));
  return { petals: projects.reduce((n, p) => n + p.petals, 0), constructionHours: projects.reduce((n, p) => n + p.hours, 0),
    materials, materialsSP: stockSP(materials), ...expand(materials, 1) };
}
function manorStage(projects: ProjectInfo[]) {
  return {
    projects: projects.map(project => {
      const { id, requires, petals, materials, hours } = project;
      const lineSP = Object.fromEntries(Object.entries(materials).map(([item, n]) => [item, n! * SP[item as MaterialId]]));
      return { id, requires, closed: projectClosed({}, project), petals, hours, materials, lineSP, materialsSP: stockSP(materials),
        maxSingleMaterialLineSP: Math.max(...Object.values(lineSP)), stagedSingleUnitSP: Math.max(...Object.keys(materials).map(id => SP[id as MaterialId])),
        foundation: homeSubproject(id) ? 'single opener' : 'one stone per member' };
    }),
    totals: projectTotals(projects),
  };
}
function cleanupUpperBound(items: typeof LANDSCAPE) {
  return { materials: sumStock(items.map(landscapeMaterials)), petals: items.reduce((n, item) => n + item.reward, 0) };
}
const homeScenery = LANDSCAPE.filter(item => item.island === 'home' || item.island === 'flower-islet');
const manor = {
  warehouse: { capacitySP: STORAGE_CAPS, optionalUpgradeCosts: UPGRADE_COSTS },
  level2IncludingFarm: manorStage(manorLevel2), industryPrerequisites: manorStage(manorIndustry),
  level3Candidates: manorStage(manorLevel3), optionalCandidates: manorStage(manorOptional),
  cumulativeThroughLevel3: projectTotals([...manorLevel2, ...manorIndustry, ...manorLevel3]),
  firstCleanupUpperBounds: {
    homeAndFlowerIslet: cleanupUpperBound(homeScenery.filter(item => !item.minHomeLevel)),
    outerLand: cleanupUpperBound(homeScenery.filter(item => item.minHomeLevel)),
    farm: cleanupUpperBound(LANDSCAPE.filter(item => item.island === 'farm')),
    factory: cleanupUpperBound(LANDSCAPE.filter(item => item.island === 'factory')),
  },
};
const runway = PROJECTS.find(p => p.id === 'runway_1')!;
const catalogue = MATERIALS.map(m => ({ id: m.id, name: m.name, status: m.soon ? 'planned' : 'implemented', sp: SP[m.id],
  sell: SELL_PRICE[m.id] ?? null, emergency: EMERGENCY_CATALOG[m.id as keyof typeof EMERGENCY_CATALOG] ?? null,
  ...materialDetails(m.id) }));
const allRunways = Object.fromEntries(Object.entries(runway.materials).map(([id, n]) => [id, n! * 3]));
const airportBuildings = PROJECTS.filter(p => ['airport_terminal', 'airport_tower'].includes(p.id));
const airportMaterials = sumStock(airportBuildings.map(p => p.materials));
console.log(JSON.stringify({
  evidence: 'Code-derived lower bounds, not live balances or a normal-play time prediction. Excludes unlock costs, queues between player visits, fuel, weather and transport pauses. Batch surplus is included in raw inputs.',
  catalogue,
  storage: { centralSP: STORAGE_CAPS, portSP: 160, trainSP: [16, 32, 64],
    runwayOneMaterialsSP: stockSP(runway.materials), runwayAllMaterialsSP: stockSP(allRunways), airportBuildingMaterialsSP: stockSP(airportMaterials) },
  runway: { first: [2, 3].map(level => ({ level, ...expand(runway.materials, level) })),
    all: [2, 3].map(level => ({ level, ...expand(allRunways, level) })) },
  manor,
  airport: { buildings: airportBuildings.map(({ id, petals, materials, hours }) => ({ id, petals, materials, hours })),
    totalPetals: airportBuildings.reduce((n, p) => n + p.petals, 0), totalMaterials: airportMaterials,
    travelPetals: TRAVEL_PRICE, travelHours: [24, 48],
    scope: 'One shared passenger aircraft; companion/fish/cultivar imports retain existing prices. Passenger ownership is distinct from the purchased resource freighter.' },
  tropical: { purchasePetals: FREIGHTER_PRICE, purchaseMaterials: FREIGHTER_MATERIALS, planeSP: PLANE_SP,
    localSP: LOCAL_SP, stationSP: STATION_SP, producerUnitsPerHour: PRODUCTION_RATE, handlingSPPerHour: HANDLING_RATE,
    legMinutes: LEG_MS / 60_000, bridgeCrossingMinutes: BRIDGE_MS / 60_000,
    scope: 'Seed producer and alternating spirit-herb/wood producer are independent. Real cargo follows island → owned plane → airport depot → reserved bridge transit → port → train → warehouse. Aircraft-specific fuel quantities remain unconfirmed; lighthouse navigation fuel is active.' },
  unresolved: ['Snow-island ice production and cable logistics are implemented; cold_ore and jade are used by the woodshop\'s crafts and the harbour orders.',
    'Terminal/tower passenger travel and imports, tropical hard unlock and purchased resource freighter are implemented. The hangar has its own construction project after the tower.',
    'Seed/spirit_herb/spirit_wood have ordinary supply, surplus sales and expensive procurement. Spirit herb speeds a bloom up, spirit wood builds a pavilion and both can be asked for by harbour orders; separate aircraft fuel costs remain a future balance decision.'],
}, null, 2));
