// 「最近更新」: a hand-written, player-facing changelog (newest first). Add an entry at the top whenever a
// change ships that players would notice; `id` changes → the ⋯ menu shows a little dot until it's opened.
export interface ChangeEntry { id: string; date: string; title: string; items: string[] }

export const CHANGELOG: ChangeEntry[] = [
  {
    id: '2026-10-14-board', date: '2026-10-14', title: '门口的小黑板',
    items: [
      '小黑板变小了，立在门廊上、门的左边',
      '每天写着“在一起第几天”；生日和纪念日当天会写在黑板上',
      '整百天和 520、521、1314 这些日子，黑板上有彩笔画，还会放烟花',
      '在「花园设置」里可以记下你们的纪念日和生日',
    ],
  },
  {
    id: '2026-10-14-view', date: '2026-10-14', title: '更自由的视角',
    items: [
      '拖动可以像地图一样挪动视图，右键（手机上双指）旋转',
      '滚轮或捏合会朝指着的地方缩放，可以凑得更近',
      '视角跑远了会出现「复位」按钮，一键回来',
    ],
  },
  {
    id: '2026-10-14-settings', date: '2026-10-14', title: '花园设置和新的手作风',
    items: [
      '可以给花园改名、改自己的昵称，挑一个喜欢的头像',
      '成员列表能看到谁什么时候加入、最近来过',
      '木牌、纸条、留言板、许愿板和小店换上了纸张和木头的质感',
    ],
  },
  {
    id: '2026-10-14-wishes', date: '2026-10-14', title: '许愿板',
    items: [
      '许下的愿望会认真收下，进度会显示「收到了 / 计划中 / 做好了」',
      '许愿不再限制次数',
    ],
  },
  {
    id: '2026-10-14-pace', date: '2026-10-14', title: '花开得更快了，还能种树',
    items: [
      '花几个小时就能开，雏菊最快约 3 小时，蓝玫瑰约半天',
      '每次开花前要浇 3 次水，下雨也算一次',
      '小狗可以一直摸，每天前几次有花瓣奖励',
      '樱花、枫树、橘子树改成种在草地上，慢慢长大，长大后可以摇下花瓣',
    ],
  },
  {
    id: '2026-10-14-seasons', date: '2026-10-14', title: '四季和天气',
    items: [
      '跟着真实季节变化：春天飘花瓣，秋天落叶，夏夜有萤火虫，冷天烟囱冒烟',
      '下雪时屋顶和篱笆会积雪；草会随真实的风摆动',
      '天气跟着你们选的地点走，晴雨都会出现在花园里',
    ],
  },
  {
    id: '2026-10-14-look', date: '2026-10-14', title: '画面更温暖',
    items: [
      '重新画了花、小屋、小岛和装饰，光影更柔和',
      '夜晚的灯光更清晰，不再糊成一片',
      '池塘有了小鱼和水面的光纹',
    ],
  },
];

export const LATEST_CHANGE = CHANGELOG[0]?.id ?? '';
