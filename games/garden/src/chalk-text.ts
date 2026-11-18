// Shared, deterministic text cells: browser previews and server validation use the same bounds.
export interface ChalkText { text: string; x: number; y: number; size: number; columns: number; c: number }
export interface ChalkRect { x: number; y: number; w: number; h: number }
export interface ChalkFace { small: string; big: string; sub: string; theme: string }
/** Compare values rather than JSON key order (JSONB may reorder saved object keys). */
export function sameChalkText(a: ChalkText | null, b: ChalkText | null): boolean {
  return a === b || (!!a && !!b && a.text === b.text && a.x === b.x && a.y === b.y && a.size === b.size && a.columns === b.columns && a.c === b.c);
}
export const CHALK_TEXT_SIZES = [14, 18, 22];
export const CHALK_TEXT_LIMIT = 80;
export const CHALK_TEXT_FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';
export const overlaps = (a: ChalkRect, b: ChalkRect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });
/** Keep combining accents, flags, skin tones and ZWJ emoji in one cell. */
export const chalkCharacters = (text: string) => Array.from(segmenter.segment(text.replace(/\r\n?/g, '\n')), s => s.segment);
/** One visible character per square cell; explicit line breaks are preserved. */
export function chalkTextLines(t: ChalkText): string[][] {
  const lines: string[][] = [[]];
  for (const ch of chalkCharacters(t.text)) {
    if (ch === '\n') { lines.push([]); continue; }
    if (lines[lines.length - 1].length === t.columns) lines.push([]);
    lines[lines.length - 1].push(ch);
  }
  return lines;
}
export function chalkTextRect(t: ChalkText): ChalkRect {
  const lines = chalkTextLines(t);
  return { x: t.x, y: t.y, w: Math.max(1, ...lines.map(l => l.length)) * t.size, h: lines.length * t.size * 1.5 };
}
/** Conservative system-word and decoration reservations, independent of installed fonts. */
export function chalkTextKeep(b: ChalkFace): ChalkRect[] {
  const result: ChalkRect[] = [];
  for (const [text, y, size] of [[b.small, 384 * .2 + (b.theme === 'birthday' ? 26 : 0), 40], [b.big, b.theme === 'birthday' ? 192 : 384 * .48, 92], [b.sub, 384 * .74, 38]] as const) {
    if (text) result.push({ x: 65, y: y - size * .62 - 12, w: 382, h: size * 1.24 + 24 });
  }
  // Keep the heart's reservation inside the old construction theme's right edge (x = 462).
  if (b.theme === 'plain') result.push({ x: 396, y: 30, w: 66, h: 68 });
  else result.push({ x: 50, y: 0, w: 412, h: 105 }, { x: 50, y: 292, w: 412, h: 92 });
  return result;
}
export function chalkTextError(t: ChalkText, b: ChalkFace): string {
  if (!t || typeof t.text !== 'string' || !t.text.trim()) return '请先写一点文字';
  if (t.text.length > 1024 || chalkCharacters(t.text).length > CHALK_TEXT_LIMIT) return `文字最多 ${CHALK_TEXT_LIMIT} 个字符（含换行）`;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(t.text)) return '请不要输入控制字符';
  if (!CHALK_TEXT_SIZES.includes(t.size) || !Number.isInteger(t.columns) || t.columns < 2 || t.columns > 32 || !Number.isInteger(t.c) || t.c < 0 || t.c > 5) return '请选择有效的字号、每行字数和颜色';
  if (!Number.isInteger(t.x) || !Number.isInteger(t.y)) return '请在空白处选择文字位置';
  const r = chalkTextRect(t);
  if (chalkTextLines(t).length > 8 || r.x < 8 || r.y < 8 || r.x + r.w > 504 || r.y + r.h > 376) return '文字超出黑板了，请减少字数、缩小字号或换个位置';
  if (chalkTextKeep(b).some(k => overlaps(r, k))) return '这里要留给今天的日子和装饰，请选择空白处或减少每行字数';
  return '';
}
