# Duet Garden · 给 AI 助手的工作说明

两个人一起照料的 3D 小花园（three.js + Vite，部署在 Vercel，状态存在 Neon）。
这份文件把「怎么做功能、怎么做美术资产、怎么验收」固定下来，任何 agent 开工前先读一遍。

**强制：开始任何 Duet Garden 任务或代码评审之前，先完整阅读本文件及同目录的 `DESIGN.md`。** 涉及可见模型、场景或界面的任务，还要先查 `../../assets/garden/catalog.json` 及其子索引、`public/models/` 和 `src/scene/`，不得绕过视觉规范。如果无法读取 `DESIGN.md`，停止美术修改并报告，不得自定风格。纯逻辑任务按对应规则完成。

## 1. 目录和命令

| 位置 | 内容 |
| --- | --- |
| `src/sim.ts` | 游戏规则（客户端和 `api/garden/*` 共用）。所有改状态的操作都走这里的 op，服务端用同一份代码校验 |
| `src/main.ts` | UI、面板、needs 提供者 |
| `src/scene/*` | 3D 场景：`artisan.ts`（调色板 `P` 和手作风材质）、`world.ts`（场景装配、拾取）、`props.ts`/`decor-fancy.ts`（代码建模的装饰）、`dog.ts`、`plants.ts`、`home.ts` |
| `src/loading.ts` | 进度条 + 统一的 `loadModel(url, step)`（带 meshopt 解码） |
| `DESIGN.md` | Duet Garden 全世界统一的童话绘本 Low Poly 美术规范（必须阅读） |
| `src/needs.ts` | 「花园需要你」提示条，各系统用 `addNeeds()` 注册 |
| `src/changelog.ts` | 「最近更新」，玩家看得到的改动都要加一条 |
| `public/models/` | 运行时加载的 .glb |
| `assets/garden/blender/` | Blender 源文件（.blend）|
| `assets/garden/reference/` | 参考图（风格板、概念图）|
| `assets/garden/catalog.json` | 素材库索引入口，引用 Quaternius 等逐资产登记表 |
| `scripts/assets/check_garden_catalog.py` | 检查素材库路径和结构 |
| `scripts/assets/find_garden_asset.py` | 按素材编号、来源、状态检索已有素材；先搜索再建模 |
| `scripts/blender/` | 无界面 Blender 脚本 |
| `tests/` | 规则和交互测试 |

在仓库根目录运行：

```bash
npm test                 # 全部测试
npm run typecheck        # 类型检查
npm run build            # 构建到 dist/（含模型压缩、小屋家具拆分）
npm run dev:garden:local # 本地完整服务器 http://localhost:4321（内存版 API，见下）
```

本地服务器带调试接口，方便截图和复现：
`POST /api/dev/skip?h=6`（时间快进）、`/api/dev/weather?desc=..&rain=..`、`/api/dev/petals?n=999`、
`/api/dev/growth?plot=0&t=0.5`、`/api/dev/js`（请求体是一段 JS，参数 `g`、`now`，直接改花园状态）。

提交前：`npm test && npm run typecheck && npm run build` 都要通过。

## 2. 美术流程（固定步骤）

### 2.1 先做概念图，再做建模四视图

需要**原创设计或显著改造外观**的新物件、新动物、新区域，先确定概念设计，再制作必要的 3D 建模参考图。**已批准的现成素材直接复用时，不必重新生成概念图或建模四视图。** 概念图和建模参考图用途不同，不能互相替代。任何方案先对照 `DESIGN.md`。

#### A. 概念图：决定外观和氛围

1. agent 为每个主题写 **2–4 条概念图提示词**，覆盖不同设计方案或展示角度；说明物件的尺寸感、所在位置、颜色、轮廓和关键细节。
2. 每条提示词都包含项目风格：
   *low-poly, flat shading, soft pastel vertex colours, cozy, rounded silhouettes, no textures, isometric 3/4 view*。
3. 用户使用自己选择的图像生成工具（Image 2.5 或其他）生成概念图，并选定设计。**概念图可以使用 3/4 视角，但不能直接代替建模四视图。**

概念图提示词模板（按实际资产替换方括号）：

```text
Concept art of [subject] for Duet Garden, a cozy low-poly 3D floating-island
garden game. [Approximate size and placement in the scene].
[Shape, proportions, colours, material feel, and distinctive details].
Low-poly, flat shading, soft pastel vertex colours, cozy,
rounded silhouettes, no textures, isometric 3/4 view.
Original design, no logos or real-world brand marks.
```

#### B. 建模参考图：一个资产、一条提示词、四张独立图片

**每个单体 3D 资产只编写一条完整的建模提示词**。这条提示词应在同一处写清资产的具体造型、尺寸比例、颜色、关键特征和中性姿势，并直接要求输出**前（front）、后（back）、左（left）、右（right）四张独立图片文件**。**不需要维护四条内容重复的方向提示词，也不能把四张图拼成一张四宫格、拼图或接触表。**

四张图的共同约束：

- 基于**同一个已经选定的概念设计**；四张图的造型、颜色、比例、部件位置和细节一致。左右视图必须是不同的真实观察方向，不能以简单镜像代替。
- **正交投影（orthographic projection）**，镜头与对应观察面垂直，不使用透视、广角、等距或 3/4 视角。镜头高度与主体占画面的比例尽量一致。
- 四张图片**每张只包含一个完整的同一主体**（尾巴、耳朵、屋顶、枝叶等不裁切）；纯色背景、均匀光照，无文字、箭头、尺寸线、道具或其他主体。
- 四张图保持**同一个中性姿势**：四足动物自然站立，鸟或鸡自然站立；人形角色可按需要用 T-pose / A-pose。行走、睡觉、啄食、翻滚、飞行等动作另外生成**单独的动作参考图**，不混入基础四视图。
- 模型坐标遵循第 2.5 节：Y 轴向上，模型正面朝 +Z，原点在脚底中心；视角以资产自身的前后左右为准。
- 若生成的四张图相互矛盾（如耳朵、尾巴、腿、花瓣数量或门窗位置不一致），先修正，不让建模 agent 猜测结构。

**统一提示词模板**（对每个资产填写一次完整描述，连同四个方向的输出要求一起复制给图像工具）：

```text
[Describe exactly ONE approved asset in detail: shape, proportions,
colour blocks, parts, distinctive features and neutral pose.]

Cozy low-poly 3D game art style, flat shading, soft pastel solid colours,
rounded cute shapes, no textures, no realistic fur or surface detail.

Create FOUR SEPARATE IMAGES of this exact same [asset]:
1. Front view
2. Back view
3. Left side view
4. Right side view

Each image must contain ONLY ONE [asset] in the SAME neutral pose.
Use orthographic projection, identical proportions, colours, details
and pose across all views. Show the whole subject including every
protruding part. Plain background and even lighting.
Do not mirror one side to fake the other side.

Output four individual images, NOT a collage, grid, contact sheet
or combined image.
```

如果图像工具支持一次任务输出四个独立文件，就使用**这一条提示词一次提交**。如果工具只能输出单图、经常把四视图拼成一张，**复用同一条资产提示词**，分四次指定输出 front / back / left / right 视角，确保最终是四张单独文件；这只是工具调用的兼容办法，不是需要在 Linear Issue 中维护四份提示词。

资产类型的补充要求：

| 类型 | 四视图需特别明确的细节 |
| --- | --- |
| 动物 / 角色 | 身体比例、耳朵、尾巴、四肢、面部标记；统一站姿；动作另出图 |
| 植物 | 茎、叶、花瓣的数量与分布、根部位置；不同生长阶段另外出图 |
| 建筑 / 区域构件 | 门窗、屋顶、入口、正反面布局、与地面连接的位置；必要时另补俯视图 |
| 小道具 / 装饰 | 把手、开口、连接件、前后左右可见的装饰；必要时另补细节图 |

#### C. 保存和交接

1. 对需要原创建模的资产，用户生成并确认概念图，以及 **front / back / left / right 四张独立建模参考图**。需要时可以补充俯视、底视或细节图，但不能用它们替代基础四视图。
2. agent 将用户提供的参考图存到 `assets/garden/reference/<主题>/`，分别命名为 `<资产>-concept.png`、`<资产>-front.png`、`<资产>-back.png`、`<资产>-left.png`、`<资产>-right.png`。
3. 在相应 Linear Issue 中记录**最初实际使用的完整提示词**、**最后经用户同意的效果图/路径**、所需的建模参考图路径和未定细节。**不记录中间 AI 多次微调的提示词版本**。参考图只用于制作依据，**不要直接贴进游戏**。

不要使用真实品牌的名字、Logo、涂装（例如航空公司），一律做原创设计。

### 2.2 资产分流：每个资产选一条路

| 路线 | 适用 | 谁做 |
| --- | --- | --- |
| **A. 代码建模** | 简单几何的小物件、装饰、特效（花、灯、木牌、箱子） | agent，写在 `src/scene/` |
| **B. 合法授权的现成资产** | 有风格合适、许可允许游戏中使用的模型（如 Quaternius） | agent 先查库与许可，必要时用 Blender 脚本适配 |
| **C. AI 生成 3D** | 形状复杂但不需要精细动画的物件 | 用户用自己选的 3D 生成工具出初模 → agent 用无界面 Blender 清理 |
| **D. Blender 手工** | 主角动物、小屋室内、需要骨骼动画的东西 | **用户本人**；agent 只做检查、减面、导出 |

选择路线前，**必须先查内部已批准素材库与现有程序化模型**；能满足需求的资产优先复用。树木、花草、道路和岩石需要提升精致程度时，可以优先使用风格合适的第三方模型，而不是坚持代码建模。第三方素材入库前验证来源、许可、比例、材质与性能；无合适资产才决定代码或原创建模。
路线 C 的初模一律由用户在自己电脑上用 AI 3D 工具生成；agent 不要照着参考图在 Blender 里自己建 3D 模型，
无界面 Blender 只用来检查、清理、减面、统一风格和导出。主角级别（小狗、未来的农场动物、小屋）走 D。
在对应 Linear Issue 里记录制作路线，并跟踪资产而非只记录效果图：

- 稳定 Asset ID、名称、所属世界、已查素材库及复用决定；
- **首次实际使用的完整提示词**（不用提示词则填不适用）和**最终用户确认的效果图**，不保存中间修订记录；
- Checkbox：是否真正生成模型、源文件是否就绪、是否导出 GLB、是否入库、是否接入游戏、是否通过美术和性能验收；最终概念图不代表模型已生成；
- 参考图、源文件、GLB、素材库索引和接入代码的**真实路径**，以及第三方来源与许可。

**Linear 原生 Issue 模板由用户另行设置，不在 GitHub 创建对应模板文件。**

### 2.3 风格规则

**必须遵循 `DESIGN.md` 的整体美术标准。** 全游戏统一采用温暖、精致、自然、可居住的童话绘本 Low Poly：只参考用户目标图的美术品质与氛围，**不模仿其地图、建筑摆放或玩家布置**。

- 保留低多边形切面与圆润丰满的轮廓，避免写实细节、过硬岩石边缘和灰黑死阴影。
- 默认使用顶点色/纯色材质与平面着色；若成熟素材需要少量手绘贴图才能达到视觉目标，必须先确认例外并按 BD-222 控制大小与性能，不直接导入照片级纹理。
- `src/scene/artisan.ts` 的调色板 `P` 是**现有代码基准，不是已确认的最终目标色值**；任何修改都通过实际截图审核。
- 工业岛、资源岛、修仙大陆和上界可使用自己的地区色调，但应保持共同的轮廓、材质、细节层次与尺度语言。
- 发光部分使用独立材质供 `world.ts` 调整；不得用光晕掩盖结构，也不得改动玩家自由布局与功能。

### 2.4 预算（BD-222）

| 类型 | 三角面 | 压缩后 .glb |
| --- | --- | --- |
| 小零件（图标、灯、风向袋、食物）| ≤ 5k | ≤ 60 KB |
| 小装饰 / 道具 | ≤ 20k | ≤ 250 KB |
| 小型建筑（工厂、站台、栏舍）| ≤ 50k | ≤ 600 KB |
| 动物（含骨骼动画）| ≤ 50k | ≤ 800 KB |
| 鱼、远景简化版（LOD）| ≤ 10k | ≤ 150 KB |
| 建筑外壳（小屋级）| ≤ 150k | ≤ 1.5 MB |
| 首屏总下载（页面 + 小屋 + 小狗）| — | ≤ 5 MB |

同屏会出现很多只的（农场动物、鱼）共用一份模型；远处的岛一律换 LOD。
超出就先减面或拆分（参考小屋：外壳先加载，家具 `cottage-home.furniture.glb` 延后加载）。
非首屏的东西一律延迟加载，不要加进 `loading.ts` 的启动等待。

### 2.5 glTF 规范

- 单位米，Y 轴朝上，模型正面朝 +Z，原点在脚底中心。
- 节点名用英文小写加连字符（`cow-body`、`bell`），不要用中文或空格；代码里按名字找节点。
- 动画 clip 名用动词（`idle`、`walk`、`eat`、`sleep`），同一种动物的不同模型保持同一套名字。
- 源文件 .blend 放 `assets/garden/blender/`，导出的 .glb 放 `public/models/<类别>/`。
- 不要提交用户的私人照片（例如自家房子）；参考照片只放本地。

### 2.6 无界面 Blender

云端工作区里可以直接用 Blender（Python 模块 `bpy` 5.0.1，没有窗口）：

```bash
bash games/garden/scripts/blender/setup.sh   # 一次性安装到 .blender-venv/（已在 .gitignore）
.blender-venv/bin/python games/garden/scripts/blender/inspect_and_preview.py model.glb out/
```

`inspect_and_preview.py` 会打印文件大小、物体数、三角面、材质是否用了贴图、动画列表，
并渲染正面 / 侧面 / 3/4 / 俯视四张预览图（Workbench 渲染，不需要显卡；EGL 警告可以忽略）。
新的处理步骤（减面、改材质为纯色、重命名节点、统一缩放）都写成 `scripts/blender/` 下的脚本，
不要在对话里临时拼一次性命令，这样下次能重复用。

现成的例子是小金毛：`scripts/blender/golden_from_ai.py` 把 AI 初模清理成静态网格（`assets/garden/blender/golden-retriever-ai.glb`），
`bash games/garden/scripts/build-golden.sh` 绑骨骼、迁移 `assets/garden/blender/golden-clips/` 里的全部动作、自动抬尾巴和身体防穿地，
输出 `public/models/dog/golden.glb`（幼犬、少年、成犬都用这一个模型，游戏按年龄整体缩放，不再分开建模）。换新的狗模型时照这个流程走。

### 2.7 接入游戏

- 模型放进 `public/models/` 后，`npm run build` 会自动做 meshopt 压缩；客户端一律用 `loadModel()` 加载。
- 需要拆分或额外处理的模型，在 `scripts/build.mjs` 里加步骤，不要手工提交压缩后的文件。
- 加载失败时要有降级（代码建模的占位或直接不显示），不能让整个花园打不开。

## 3. 验收：固定机位截图 + 独立审查

每个美术或场景改动都要过这一步：

1. `npm run build && npm run dev:garden:local`，用 Playwright（已预装 Chromium）打开 `http://localhost:4321`，
   用 `/api/dev/*` 把花园调到要看的状态（时间、天气、生长阶段）。
2. 按 `DESIGN.md` 固定机位截图：默认视角、拉近、白天、夜晚，手机宽度（390px）和桌面宽度各一套。受天气或季节影响时另测；改造前后保持相同镜头与条件。
   模型本身再附上 `inspect_and_preview.py` 的四视图。
3. 把截图交给一个**没参与制作**的子 agent 审查，提供截图、已有参考图、`DESIGN.md` 和本文件第 2.4 节，
   让它按风格、比例、遮挡、可读性、夜间效果逐条打分并指出问题。不要让做的人自己给自己打分。
4. 修完问题再提交；截图发给用户看。新素材库变更运行 `python3 scripts/assets/check_garden_catalog.py`；按需执行原有 Quaternius 检查，并严格遵守 BD-222 按需加载与性能要求。

## 4. 游戏设计原则

- **温柔、不惩罚**：花不会死，宠物不会离开，错过了只是少一点奖励。不要加倒计时压力或扣分。
- **两个人 + 各自的进度**：双人任务两个人各自在方便的时候完成即可（不要求同时在线）；
  同时给每个人留出可以独自推进的事。
- **一打开就知道做什么**：新系统（农场动物、材料、工厂……）要在 `needs.ts` 注册提供者，
  在提示条里给出一键操作；场景里能直接点的标记优先于藏在面板里的按钮。
- **改动要让玩家知道**：玩家看得到的变化，在 `changelog.ts` 顶部加一条（新 `id` 会让菜单出现小红点），用玩家的语言写，不写技术细节。
- **公开更新不能剧透**：`src/changelog.ts` 会随客户端发布，只写已经可见的操作改进、画面变化、错误修复。**不写**隐藏区域或人物的名称、解锁条件、具体触发步骤、任务物品来源、妖物动机、剧情真相、分支选择和结局。即使内容已经实现，也不等于玩家已经发现。旧公告也要遵守此规则。
- **人工审核每条公告**：发布时人工添加独立 `id`，不要从 Git 提交、Pull Request、Issue、任务定义或剧情文档直接自动生成玩家公告。发布前运行 `games/garden/tests/news.test.ts` 的公开信息检查，并以新玩家视角再检查一遍；该测试只能覆盖常见敏感词，不能替代人工阅读。
- **更新与经历分开**：`最近更新` 介绍版本变化；`花园纪事` 只收录玩家已经完成的扩建事件。未解锁的建筑、岛屿和人物不能因为更新被提前列出。两类消息各自保留已读状态。
- **探索提示按进度出现**：`花园需要你` 的一键操作适用于日常照料；未发现的探索内容不能提前出现在提示栏。发现线索后，优先提醒玩家当前已经知道的目标，不直接交代解谜答案。
- **剧情文档与玩家公告隔离**：内部故事草案、人物传记、隐藏剧情和未来版本规划不要放进游戏的公告文本。若仓库公开，提交到仓库的剧情文件本身也可能被外部查阅；需要真正保密的剧透信息应放在权限受控的非公开位置。
- **纪念日与庆祝**：重要日子通过门口的小黑板表现。
- **许愿流程**：游戏里的许愿会建成 Linear issue（团队 Build，项目 Duet Garden），状态回传到许愿板。
  规划和讨论记在 Linear 对应 issue 里。
- **规则改动**：改 `sim.ts` 时保证老存档能被 `normalize()` 正常读入；要重置某个系统就提升它的版本号，不要直接改数据库。
- **线上客户端可能是旧版本**：服务器要能接受旧客户端的请求；新部署后页面会提示刷新。

## 5. 安全规则

- 不要读取、打印或提交任何密钥：数据库连接串、`LINEAR_API_KEY`、`GITHUB_TOKEN`、`LINEAR_WEBHOOK_SECRET` 等。
- 不要直接改线上数据库里的花园数据，除非用户明确要求，并且先说明要改什么。
- 永久删除（Linear issue、数据库数据、文件）交给用户本人操作。
- 合并 PR 由用户来做；agent 可以开 PR、写说明。
- 不使用真实品牌的名称、Logo 和涂装。
- 不提交用户的私人照片。
