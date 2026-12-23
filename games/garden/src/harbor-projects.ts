// BD-330 adds only the missing projects. factory_2 and volcano_anchor belong to BD-227 / PR #111.
import type { ProjectInfo } from './expansion.js';
export type PlatformId = 'sailboat' | 'cable' | 'airport';
export type HarborProjectId = 'factory_3' | `${PlatformId}_platform_${1 | 2 | 3}`;
export const PLATFORM_NAMES: Record<PlatformId, string> = { sailboat: '帆船码头', cable: '缆车站', airport: '机场栈桥' };
export const PLATFORM_SP = [30, 80, 160] as const;
export const PLATFORM_RATE = [15, 30, 60] as const;
export const platformProject = (id: PlatformId, level: number) => `${id}_platform_${level}` as HarborProjectId;
export const HARBOR_PROJECTS: ProjectInfo[] = [
  { id: 'factory_3', name: '完整工业港', blurb: '铺设港区步道，安装小吊机与灯笼，预留机场接口', island: 'factory', level: 3,
    petals: 360, materials: { plank: 32, brick: 32, glass: 16, metal: 12, ice: 8 }, hours: 24, requires: ['factory_2', 'cable_platform_1'], harborDelivery: 'cable-car' },
  ...(['sailboat', 'cable', 'airport'] as const).flatMap(id => ([1, 2, 3] as const).map((level): ProjectInfo => ({
    id: platformProject(id, level), ...(id === 'cable' && level === 1 ? { harborDelivery: 'lava-airship' as const } : {}), name: `${PLATFORM_NAMES[id]} Lv${level}`,
    blurb: `暂存 ${PLATFORM_SP[level - 1]} SP · 装卸 ${PLATFORM_RATE[level - 1]} SP/小时，载具运量独立升级`,
    island: 'factory', level: 1, petals: level * 60, hours: 12,
    materials: level === 1 ? { plank: 8, brick: 8, ...(id === 'cable' ? { metal: 6 } : {}) }
      : level === 2 ? { plank: 12, glass: 8, metal: 4 } : { brick: 16, metal: 8, ice: 4, ...(id === 'airport' ? { seed: 8 } : {}) },
    // Every workshop that makes a listed material is an explicit prerequisite, so the plan order matches what can really start.
    requires: level > 1 ? [platformProject(id, level - 1), ...(id === 'sailboat' && level === 2 ? ['glass_workshop', 'blacksmith'] as const : []),
      // Ice and seeds come from their own islands, so the tier that needs them opens once those stand.
      ...(level === 3 ? [id === 'airport' ? 'resource-tropical' as const : 'resource-snow' as const] : [])]
      : id === 'sailboat' ? ['factory', 'sawmill', 'brick_kiln']
      : id === 'cable' ? ['factory_2', 'blacksmith'] : ['factory_3', 'runway_1', 'runway_2', 'runway_3'],
  }))),
];
