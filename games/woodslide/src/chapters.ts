// Ten chapters of 20 levels. Bigger boards, more and longer blocks, and longer solutions as you go;
// the 20th level of each chapter is a harder "challenge" level.
export interface Chapter { name: string; wood: string; n: number; need: number }

export const CHAPTERS: Chapter[] = [
  { name: '松木小院', wood: '#d9a86c', n: 6, need: 0 },
  { name: '杉木走廊', wood: '#c99561', n: 6, need: 30 },
  { name: '桦木仓库', wood: '#e2bf8a', n: 6, need: 65 },
  { name: '橡木工坊', wood: '#b9824f', n: 6, need: 100 },
  { name: '枫木庄园', wood: '#d79a5b', n: 7, need: 140 },
  { name: '柚木码头', wood: '#a8733f', n: 7, need: 180 },
  { name: '樱桃木阁楼', wood: '#b0603e', n: 7, need: 220 },
  { name: '胡桃木城堡', wood: '#7d5636', n: 8, need: 260 },
  { name: '乌木迷宫', wood: '#5a4232', n: 8, need: 305 },
  { name: '紫檀宝库', wood: '#7a3a32', n: 8, need: 350 },
];

export const PER_CHAPTER = 20;
export const chapterOf = (level: number) => Math.floor(level / PER_CHAPTER); // level is 0-based
export const isChallenge = (level: number) => level % PER_CHAPTER === PER_CHAPTER - 1;

/** Coins for first clearing a level. */
export const clearReward = (level: number) => (10 + 2 * chapterOf(level)) * (isChallenge(level) ? 3 : 1);
export const STAR_COINS = 5;
export const HINT_COST = 20;
export const START_COINS = 60;

export interface Skin { id: string; name: string; price: number; desc: string }
export const SKINS: Skin[] = [
  { id: 'pine', name: '原木', price: 0, desc: '浅色松木，清清爽爽' },
  { id: 'cherry', name: '樱木', price: 300, desc: '偏粉的樱桃木' },
  { id: 'walnut', name: '胡桃', price: 600, desc: '深色胡桃木，沉稳' },
  { id: 'bamboo', name: '青竹', price: 900, desc: '带竹节的竹片' },
  { id: 'slate', name: '石板', price: 1500, desc: '灰石板配铜色主块' },
  { id: 'neon', name: '霓虹', price: 2500, desc: '夜里发光的亚克力' },
];
