import { settleFarm } from './farm';
import { FARM, ISLAND_DESIGN } from './islands';
import { HOME_PROJECTS, syncHomeProgress } from './home-expansion';
import { boardToday, hiddenManorScenery, newGarden, PLOTS, shownIslands, type SpeciesId } from './sim';
import { buildPlant } from './scene/plants';
import type { World } from './scene/world';

const FLOWERS: SpeciesId[] = ['daisy', 'lavender', 'tulip', 'hydrangea', 'sunflower', 'rose', 'lily'];

export function createDemoScene(world: World) {
  // This fixture only feeds the renderer. It never becomes the active garden.
  world.demoMode = true;
  const now = Date.now();
  const preview = newGarden('花园演示', { id: 'preview', nick: '访客' }, now);
  preview.isletOpen = true;
  preview.islands.push({ ...ISLAND_DESIGN[FARM], level: 3 });
  preview.expansion.built = ([...HOME_PROJECTS, 'farm', 'pigsty', 'barn'] as const).map(project => ({ project, at: now, by: [], names: [] }));
  syncHomeProgress(preview);
  settleFarm(preview, now);

  const updateExpansion = () => {
    world.setIsletOpen(true);
    world.setHomeExpansion(preview);
  };
  updateExpansion();
  world.setIslands(shownIslands(preview));
  world.syncManor(preview, now, false);
  world.setLandscape(hiddenManorScenery(preview));
  world.setFish(preview.fish, now, false, false, false);
  world.dog.setLifeContext('preview', now);
  world.dog.setGarden(preview);
  const dogState = { visible: true, age: 1, hungry: false, night: false, waiting: false, mopey: false };
  world.dog.setState({ ...dogState, patrol: true });
  world.board.set({ ...boardToday(preview, now), big: 'Duet Garden', small: '花园演示' }, preview.chalk);

  for (let i = 0; i < PLOTS; i++) {
    const { mesh, height } = buildPlant({ species: FLOWERS[i % FLOWERS.length], seed: 137 + i * 31, t: 1, stage: 4, thirsty: false, cut: false });
    world.setPlant(i, mesh, height);
    world.setSoil(i, 'dry');
  }
  world.flyTo('overview', true);

  const originalHour = world.hourOverride;
  return {
    updateExpansion,
    setWet(wet: boolean) {
      for (let i = 0; i < PLOTS; i++) world.setSoil(i, wet ? 'wet' : 'dry');
    },
    dispose() {
      world.demoMode = false;
      world.dog.setState({ ...dogState, visible: false });
      world.wfx.precipitation.position.set(0, 0, 0);
      for (let i = 0; i < PLOTS; i++) world.setPlant(i, null);
      world.hourOverride = originalHour;
      world.setWeather(null, 0, true);
    },
  };
}
