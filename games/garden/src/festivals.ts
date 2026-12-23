// Traditional festivals that follow the lunar calendar, as fixed dates. Browsers' own Chinese calendars are not used: they
// put the new year of 2027 a day late, because that new moon falls four minutes before midnight in Beijing.
export interface Festival { name: string; line: string }
/** In the order of DATES. */
export const FESTIVALS: readonly Festival[] = [
  { name: '春节', line: '正月初一，新的一年开始了，新春快乐。' },
  { name: '元宵节', line: '正月十五，看花灯，吃汤圆。' },
  { name: '端午节', line: '五月初五，吃粽子，门前挂一把艾草。' },
  { name: '七夕', line: '七月初七，牛郎织女相会的日子。' },
  { name: '中秋节', line: '八月十五，月亮最圆，一起赏月吃月饼。' },
  { name: '重阳节', line: '九月初九，登高望远，赏菊花。' },
];
/** The last evening of the lunar year: always the day before 春节. */
export const NEW_YEAR_EVE: Festival = { name: '除夕', line: '今年的最后一晚，一起守岁迎新年。' };

/** Month and day of each festival by year. Two independent lunar calendar libraries agree on every one of them. */
export const DATES: Readonly<Record<number, string>> = {
  2026: '0217 0303 0619 0819 0925 1018',
  2027: '0206 0220 0609 0808 0915 1008',
  2028: '0126 0209 0528 0826 1003 1026',
  2029: '0213 0227 0616 0816 0922 1016',
  2030: '0203 0217 0605 0805 0912 1005',
  2031: '0123 0206 0624 0824 1001 1024',
  2032: '0211 0225 0612 0812 0919 1012',
  2033: '0131 0214 0601 0801 0908 1001',
  2034: '0219 0305 0620 0820 0927 1020',
  2035: '0208 0222 0610 0810 0916 1009',
  2036: '0128 0211 0530 0828 1004 1027',
  2037: '0215 0301 0618 0817 0924 1017',
  2038: '0204 0218 0607 0807 0913 1007',
  2039: '0124 0207 0527 0826 1002 1026',
  2040: '0212 0226 0614 0814 0920 1014',
  2041: '0201 0215 0603 0803 0910 1003',
  2042: '0122 0205 0622 0822 0928 1022',
  2043: '0210 0224 0611 0811 0917 1011',
  2044: '0130 0213 0531 0731 1005 1029',
  2045: '0217 0303 0619 0819 0925 1018',
  2046: '0206 0220 0608 0808 0915 1008',
  2047: '0126 0209 0529 0827 1004 1027',
  2048: '0214 0228 0615 0816 0922 1016',
  2049: '0202 0216 0604 0805 0911 1005',
  2050: '0123 0206 0623 0823 0930 1024',
};
const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const on = (day: number) => { const d = new Date(day * DAY); return FESTIVALS[(DATES[d.getUTCFullYear()] ?? '').split(' ').indexOf(pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()))] ?? null; };
/** The festival on a calendar day (days since 1970), if any. */
export function festivalOn(day: number): Festival | null {
  return on(day) ?? (on(day + 1) === FESTIVALS[0] ? NEW_YEAR_EVE : null);
}
