# DUET-175 主岛花卉精修验收

> 验收截图没有提交进仓库，保存在本 PR 的原始提交 [`ad285b8`](https://github.com/yongkang-yang/game-center/tree/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288) 中，下面的链接都指向那里。

对应 [Linear DUET-175](https://app.plane.so/yongkang/browse/DUET-175)，承接 GitHub #17、#21、#22。基于 main `7a622292ea7aeac82515ad8edca6eb82b3d4bf11`。

## 范围与美术路线

按用户最新范围，绣球、玫瑰和蓝玫瑰走 **A：代码建模**，直接精修现有程序化植物；不创建 Blender/AI 3D 模型，不新增外部资产或贴图。用户已明确无需重新建模，因此沿用现有设计与调色板，不再等待概念图或生成建模参考。下方四视图是代码植物的实际渲染验收图，不是新模型制作参考；没有新增 GLB，故以运行时植物正交渲染替代 GLB 的 Blender 检查。

- 绣球：四个交叠的大绿球改为三个高低错落的花序；小花沿穹面及侧下方排列，花色内核填补空隙；叶片移至花序下方，保留花叶之间的空间。
- 玫瑰及蓝玫瑰：去掉重复叠加的通用叶簇，保留两组舒展复叶；花头错高错位，三层杯状花瓣与小卷心区分内外层；配色由现有品种颜色与 `P` 调色板柔和混合。
- 玩家公告只描述可见花卉变化；不涉及剧情或解锁内容。

## 四项重新建模装饰：已在 main

四项均由 `4c8e84c`（PR #30）引入，已包含于上述 main。`world.ts` 的 `MODEL_DECOR` 已列出四项，并由 `cachedModel('decor/<kind>')` 加载；失败时沿用代码占位。本 PR 不改变装饰模型、接线、比例、动画或交互。

| 资产 | main 中的运行时源文件 | 三角面 | 构建后 meshopt 大小 |
| --- | --- | ---: | ---: |
| 稻草人 | `games/garden/public/models/decor/scarecrow.glb` | 50,000 | 366.6 KiB |
| 花拱门 | `games/garden/public/models/decor/arch.glb` | 50,000 | 367.3 KiB |
| 秋千 | `games/garden/public/models/decor/swing.glb` | 50,000 | 393.3 KiB |
| 风车 | `games/garden/public/models/decor/windmill.glb` | 50,000 | 385.2 KiB |

**既有预算偏差**：四项均超过 AGENTS.md 小装饰的 20k 三角面 / 250 KB 预算。这里只记录现状，按用户要求不重新制作或清理它们。主岛截图保留这四个已接入模型。

## 植物性能证据

同一 Node/Three.js 环境下，固定成熟状态，逐个比较种子 1–32；统计实际输出 geometry 的索引数 / 3（不是生成参数的估算）。独立代码审查另外覆盖了种子 0–199。

| 植物 | main 每株最大三角面 | 精修后每株最大三角面 | 变化 |
| --- | ---: | ---: | ---: |
| 绣球 | 7,168 | 3,104 | -56.7% |
| 玫瑰 | 2,894 | 2,558 | -11.6% |
| 蓝玫瑰 | 2,894 | 2,558 | -11.6% |

每株仍为一个 mesh、一个共享的顶点色 `plantMaterial`，没有额外 draw call、贴图、GLB 下载或首屏加载等待。新增测试限制三角面、有限坐标/法线/颜色、高度和横向范围，并覆盖三种植物的五阶段、干旱及收割再生。

独立审查发现扩大的复叶使极端干旱玫瑰侵入邻床的风险，已将枝干展开半径与外层花瓣稍微收回。修复后种子 0–199 的世界 X 包络：正常 `[-0.530830, 0.550525]`，干旱 `[-0.495713, 0.695411]`。床中心距 1.23 时最紧混合组合仍留 0.003760 间隙；`seed=7` 干旱 + `seed=51` 正常被加入专门回归用例。

这些数据证明几何与资源预算改善，**没有将无头软件渲染器的速度当成真实手机 FPS**；仍需在真实移动设备上确认手感与温度。

## 固定机位截图

本地内存 API，未连接或修改线上花园。固定品种循环（绣球、玫瑰、蓝玫瑰）、种子 100–119、成熟且已浇水；四个已有装饰使用固定位置。白天 12:00 / 夜晚 22:00，晴天，低画质路径；桌面 1440×1000、手机 390×844。保留正常游戏 UI 和花朵徽标，前后使用同一套机位。为了无头软件渲染的稳定性，暂停连续动画，在每个机位手动推进游戏帧并截图；没有用这些帧计时做 FPS 声明。外部字体不可用时使用浏览器后备字体。

| 机位 | 改前 | 改后 |
| --- | --- | --- |
| 桌面 / 白天 / 全景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/1440-12-wide.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/1440-12-wide.png) |
| 桌面 / 白天 / 近景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/1440-12-close.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/1440-12-close.png) |
| 桌面 / 夜晚 / 全景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/1440-22-wide.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/1440-22-wide.png) |
| 桌面 / 夜晚 / 近景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/1440-22-close.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/1440-22-close.png) |
| 手机 / 白天 / 全景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/390-12-wide.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/390-12-wide.png) |
| 手机 / 白天 / 近景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/390-12-close.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/390-12-close.png) |
| 手机 / 夜晚 / 全景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/390-22-wide.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/390-22-wide.png) |
| 手机 / 夜晚 / 近景 | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/before/390-22-close.png) | [截图](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/game/after/390-22-close.png) |

### 单株近景与正交四视图

固定 seed=101，同一个渲染器、照明、相机、尺寸及生长状态。正面为 +Z，背面为 -Z，左侧为 -X，右侧为 +X。每个方向是独立图片，三种植物均有改前/改后四视图和日夜近景；另附改后的长叶 / 花苞阶段。完整文件在 [study/](study/)。

| 品种 | 改前近景 | 改后近景 | 夜间改后 | 正交四视图（改后） |
| --- | --- | --- | --- | --- |
| 绣球 | [日间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/before-hydrangea-three.png) | [日间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-hydrangea-three.png) | [夜间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-hydrangea-night.png) | [正](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-hydrangea-front.png) · [背](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-hydrangea-back.png) · [左](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-hydrangea-left.png) · [右](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-hydrangea-right.png) |
| 玫瑰 | [日间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/before-rose-three.png) | [日间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-rose-three.png) | [夜间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-rose-night.png) | [正](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-rose-front.png) · [背](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-rose-back.png) · [左](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-rose-left.png) · [右](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-rose-right.png) |
| 蓝玫瑰 | [日间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/before-bluerose-three.png) | [日间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-bluerose-three.png) | [夜间](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-bluerose-night.png) | [正](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-bluerose-front.png) · [背](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-bluerose-back.png) · [左](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-bluerose-left.png) · [右](https://github.com/yongkang-yang/game-center/blob/ad285b8f165a9b539851843f58dd7f59f38a5fc1/docs/reviews/bd-288/study/after-bluerose-right.png) |

## 独立审查与修正

美术审查 agent 未参与制作，只收到截图及 AGENTS.md 第 2.3/2.4 节规则，没有读取实现；另有独立代码审查 agent 检查实际 diff 和有限种子边界。

首轮美术审查指出绣球紫色底球裸露、花瓣裂隙、叶片偏小/裸茎过长、花团重叠和夜间枝叶过暗。已缩小/统一花色内核、补足侧下方花瓣、降低瓣尖反差、错开花团高度、扩大并抬高复叶、调整叶角度和枝叶明度。最终单株复审无必须修复项（5 为最高）：

| 品种 | 风格 | 比例 | 遮挡 | 可读性 | 夜间 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 绣球 | 4 | 3 | 4 | 4 | 3 |
| 玫瑰 | 4 | 3 | 4 | 4 | 3 |
| 蓝玫瑰 | 4 | 3 | 4 | 4 | 3 |

**最终主岛独立审查：通过，无必须修复项。** 审查 agent 实际查看了最终 8 张 after，并逐项对照 8 张 before，覆盖 1440px / 390px、日夜、远近。最终评分：风格 4、比例 3、遮挡 4、可读性 4、夜间 3（满分 5）。

审查确认：绣球花序连续、圆润，绿色裸球、紫色底碗及明显裂隙已解决；玫瑰层瓣、复叶与花间空隙更清楚；主岛未观察到明显穿插或邻床花叶拥挤。

剩余非阻塞项：枝干仍偏直长、枝叶略稀；既有花朵徽标遮住部分花头，390px 远景尤其明显，但本次没有明显加重；夜间暗处枝叶与蓝玫瑰内层仍较暗，近景可辨、远景依赖色块轮廓。这些保留为后续画面调优建议。图像不能证明性能，几何及资源结论另由上方统计与测试提供。

代码独立审查也未发现阻塞；其发现的极端干旱横向占地问题已修复并复查种子 0–199，通过新增回归用例。

## 自动验证

最终源状态已通过：

- `npm test`（含新增花卉几何、花床占地和极端干旱邻床回归用例，以及既有规则/浇水/再生/存档/交互测试）
- `npm run typecheck`
- `npm run build`（含 meshopt 压缩与小屋家具拆分）
- `git diff --check`

测试环境 Node 24.19.0 / npm 11.9.0。main 的 lockfile 在该 npm 版本下因可选平台包记录缺失而无法 `npm ci`，本次用 `npm install --no-save --package-lock=false` 安装并完成上述检查；没有修改 lockfile，也没有借此扩大依赖修复范围。所有图片在 docs 中，不进入游戏构建或首屏下载。
