// Read-only rule audit. Does not connect to any database or read environment secrets.
import { MATERIALS, type MaterialId, type Stock, SP, stockSP } from '../games/garden/src/materials';
import { FACTORIES, recipeFor } from '../games/garden/src/industry';
import { SELL_PRICE, EMERGENCY_CATALOG } from '../games/garden/src/market';
import { PROJECTS } from '../games/garden/src/expansion';
import { materialDetails } from '../games/garden/src/warehouse';
import { newGarden } from '../games/garden/src/sim';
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
  return { raw, rawSP: stockSP(raw), factoryHours, parallelWorkDays: Math.max(...Object.values(factoryHours)) / 24 };
}
const runway = PROJECTS.find(p => p.id === 'runway_1')!;
const catalogue = MATERIALS.map(m => ({ id: m.id, name: m.name, status: m.soon ? 'planned' : 'implemented', sp: SP[m.id],
  sell: SELL_PRICE[m.id] ?? null, emergency: EMERGENCY_CATALOG[m.id as keyof typeof EMERGENCY_CATALOG] ?? null,
  ...materialDetails(m.id) }));
const allRunways = Object.fromEntries(Object.entries(runway.materials).map(([id, n]) => [id, n! * 3]));
const airportBuildings = PROJECTS.filter(p => ['airport_terminal', 'airport_tower'].includes(p.id));
const airportMaterials: Stock = {};
for (const p of airportBuildings) for (const [id, n] of Object.entries(p.materials)) airportMaterials[id as MaterialId] = (airportMaterials[id as MaterialId] ?? 0) + n!;
console.log(JSON.stringify({
  evidence: 'Code-derived lower bounds, not live balances or a normal-play time prediction. Excludes unlock costs, queues between player visits, fuel, weather and transport pauses. Batch surplus is included in raw inputs.',
  catalogue,
  storage: { centralSP: [100, 200, 400], portSP: 160, trainSP: [16, 32, 64],
    runwayOneMaterialsSP: stockSP(runway.materials), runwayAllMaterialsSP: stockSP(allRunways), airportBuildingMaterialsSP: stockSP(airportMaterials) },
  runway: { first: [2, 3].map(level => ({ level, ...expand(runway.materials, level) })),
    all: [2, 3].map(level => ({ level, ...expand(allRunways, level) })) },
  airport: { buildings: airportBuildings.map(({ id, petals, materials, hours }) => ({ id, petals, materials, hours })),
    totalPetals: airportBuildings.reduce((n, p) => n + p.petals, 0), totalMaterials: airportMaterials,
    travelPetals: TRAVEL_PRICE, travelHours: [24, 48],
    scope: 'One shared passenger aircraft; companion/fish/cultivar imports retain existing prices. Passenger ownership is distinct from the purchased resource freighter.' },
  tropical: { purchasePetals: FREIGHTER_PRICE, purchaseMaterials: FREIGHTER_MATERIALS, planeSP: PLANE_SP,
    localSP: LOCAL_SP, stationSP: STATION_SP, producerUnitsPerHour: PRODUCTION_RATE, handlingSPPerHour: HANDLING_RATE,
    legMinutes: LEG_MS / 60_000, bridgeCrossingMinutes: BRIDGE_MS / 60_000,
    scope: 'Seed producer and alternating spirit-herb/wood producer are independent. Real cargo follows island → owned plane → airport depot → reserved bridge transit → port → train → warehouse. Aircraft-specific fuel quantities remain unconfirmed; lighthouse navigation fuel is active.' },
  unresolved: ['Snow-island ice production and cable logistics are implemented; cold_ore and jade processing recipes remain future work.',
    'Terminal/tower passenger travel and imports, tropical hard unlock and purchased resource freighter are implemented. The hangar has its own construction project after the tower.',
    'Seed/spirit_herb/spirit_wood have ordinary supply, surplus sales and expensive procurement. Spirit-resource processing recipes and separate aircraft fuel costs remain future balance decisions.'],
}, null, 2));
