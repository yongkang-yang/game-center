// Preset avatars: little round portraits in the garden's soft storybook style. Pure SVG strings so they
// stay crisp at 24px and need no image files. Two sets (男生 / 女生), anyone can pick any.
export interface Avatar { id: string; group: 'boy' | 'girl'; name: string }
export const AVATARS: Avatar[] = [
  { id: 'b1', group: 'boy', name: '短发' }, { id: 'b2', group: 'boy', name: '眼镜' },
  { id: 'b3', group: 'boy', name: '小卷毛' }, { id: 'b4', group: 'boy', name: '毛线帽' },
  { id: 'g1', group: 'girl', name: '长发' }, { id: 'g2', group: 'girl', name: '波波头' },
  { id: 'g3', group: 'girl', name: '丸子头' }, { id: 'g4', group: 'girl', name: '马尾' },
];
export const avatarOk = (id: string) => AVATARS.some((a) => a.id === id);

const BG: Record<string, string> = { b1: '#9eb8ca', b2: '#a9c7a0', b3: '#e8c48f', b4: '#b8b0d8', g1: '#b493ac', g2: '#f0b7a4', g3: '#a7c4d9', g4: '#c9d89a' };
const SHIRT: Record<string, string> = { b1: '#f5ebd6', b2: '#f3d9a4', b3: '#9fc1d8', b4: '#e9a48e', g1: '#f2d6c2', g2: '#fff3dd', g3: '#f6c7d3', g4: '#f5ebd6' };

export function avatarSvg(id: string): string {
  const bg = BG[id] ?? '#c9b79c', shirt = SHIRT[id] ?? '#f5ebd6';
  const skin = '#f1c8aa', hair = id === 'b3' ? '#7a4e2e' : id === 'g2' ? '#8b5a3c' : id === 'g4' ? '#5d3d2c' : '#4f3a30';
  let back = '', front = '', extra = '';
  switch (id) {
    case 'b1': front = `<path d="M21 42q-3-24 19-25q22 1 19 25q-3-9-11-11q-8 4-17 1q-7 3-10 10z" fill="${hair}"/>`; break;
    case 'b2':
      front = `<path d="M21 42q-2-24 20-25q21 1 18 24q-10-12-30-9q-5 3-8 10z" fill="${hair}"/>`;
      extra = `<g fill="none" stroke="#4a403a" stroke-width="2"><rect x="25" y="39" width="12" height="9" rx="3.5"/><rect x="43" y="39" width="12" height="9" rx="3.5"/><path d="M37 43h6"/></g>`; break;
    case 'b3': front = `<g fill="${hair}">${[[24, 32], [31, 25], [40, 22], [49, 25], [56, 32], [27, 38], [53, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.5"/>`).join('')}</g>`; break;
    case 'b4': front = `<path d="M19 40q0-23 21-23t21 23z" fill="#d9634f"/><rect x="18" y="35" width="44" height="8" rx="4" fill="#f3e2c4"/><circle cx="40" cy="15" r="5" fill="#f3e2c4"/>`; break;
    case 'g1':
      back = `<path d="M18 46q-4-30 22-30t22 30v24q-6 4-12 0V48H30v22q-6 4-12 0z" fill="${hair}"/>`;
      front = `<path d="M21 42q0-22 19-23q19 1 19 23q-8-10-19-11q-11 1-19 11z" fill="${hair}"/>`; break;
    case 'g2':
      back = `<path d="M17 52q-4-34 23-34t23 34q-4 6-10 4V44H27v12q-6 2-10-4z" fill="${hair}"/>`;
      front = `<path d="M22 40q4-17 18-18q14 1 18 18q-6-6-12-6q-3 4-12 4q-8 0-12 2z" fill="${hair}"/>`; break;
    case 'g3':
      front = `<circle cx="26" cy="20" r="8" fill="${hair}"/><circle cx="54" cy="20" r="8" fill="${hair}"/><path d="M21 42q0-22 19-23q19 1 19 23q-7-9-19-9q-12 0-19 9z" fill="${hair}"/>`; break;
    case 'g4':
      back = `<path d="M56 30q14 6 10 30q-6-4-8-12z" fill="${hair}"/>`;
      front = `<path d="M21 42q0-22 19-23q19 1 19 23q-9-11-19-11q-10 0-19 11z" fill="${hair}"/>`;
      extra = `<path d="M55 27l7-5v10zM55 27l-1 8 6-3z" fill="#e8607a"/>`; break;
  }
  return `<svg viewBox="0 0 80 80" aria-hidden="true"><rect width="80" height="80" fill="${bg}"/>${back}
    <path d="M13 80q3-22 27-22t27 22" fill="${shirt}"/><rect x="35" y="52" width="10" height="9" rx="3" fill="${skin}"/>
    <ellipse cx="40" cy="43" rx="18" ry="19" fill="${skin}"/>${front}
    <circle cx="32" cy="45" r="2.2" fill="#3f342e"/><circle cx="48" cy="45" r="2.2" fill="#3f342e"/>
    <ellipse cx="28" cy="51" rx="3.2" ry="1.8" fill="#eaa898" opacity=".8"/><ellipse cx="52" cy="51" rx="3.2" ry="1.8" fill="#eaa898" opacity=".8"/>
    <path d="M36 53q4 3.5 8 0" stroke="#a96d5c" stroke-width="2" fill="none" stroke-linecap="round"/>${extra}</svg>`;
}
