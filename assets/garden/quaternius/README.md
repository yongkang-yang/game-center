# BD-188 · Quaternius 备用 3D 资产

保存用户提供的四个资源包中整理过的模型，供后续需求选用。本次没有接入游戏：全部文件位于 `assets/`，没有放进 `games/*/public/`，不修改场景、商店、动画加载器或玩法，也不增加网页入口。金毛模型、设计图、制作草稿及其生成器不包含在本目录或本次 PR 中。

## 内容与约定

| 目录 | 数量 | 内容 | 坐标与尺寸 |
| --- | ---: | --- | --- |
| `library/animals/` | 12 | Animated Animals 原包动物 | Y 向上、+Z 朝前，脚底在 y=0，按物种设定游戏高度（见下） |
| `library/farm/` | 7 | 农场动物，留待 BD-201 选用 | 同上 |
| `library/monsters/` | 50 | 怪物，留待 BD-208 选用 | 同上 |
| `library/fish/` | 3 | 小丑鱼、河豚、灯鱼候选 | Y 向上、+X 朝前（与 `pond.ts` 一致），原点在鱼身中心，0.3 单位长 |
| `library/fish-variants/` | 7 | 为现有鱼品种准备的配色/体形变体及透明 PNG 缩略图 | 同上，长度与 `pond.ts` 现有鱼一致（0.22–0.4） |

共 **79 个 GLB，56,040,676 字节（约 53 MiB）**，另有 7 张鱼类缩略图。原包中的柴犬、哈士奇和巴哥仍作为原物种保存；它们不是金毛改造稿。四个资源包的全部原始文件不在此次保存范围内。

模型包含骨架、动画、材质和所需纹理，缓冲区及纹理内嵌，无外部路径依赖。转换时清理隐藏建模残留与无面顶点，统一哑光材质、朝向和尺度；保持原有模型细节与骨骼。陆生动作名转为小写连字符，鱼只保留 `swim` / `swim_fast`。GLB 优化脚本复用重复数据并减少冗余动画采样，无需增加运行时解码器。

`catalog.json` 是完整索引：包含资源路径、原素材相对路径、候选状态、许可证、坐标约定、字节数、三角形数、动作名和 SHA-256。`candidate` / `reserved` 均表示尚未应用，不能据此视为美术验收或玩法已完成。

## 游戏比例

所有模型都按花园世界单位导出，**放进场景时缩放为 1**，不需要再乘系数（参照：成年金毛约 1.31 高，小屋 3.95 高）。
陆生动物的头顶高度写在 `catalog.json` 的 `game_height`，来自 `prepare_quaternius.py` 的 `HEIGHTS` 表：宠物按约 1.5 倍真实大小画，
大型动物适当压缩，马不会接近屋檐。

| 物种 | 高度 | 物种 | 高度 |
| --- | ---: | --- | ---: |
| 巴哥 | 0.75 | 驴 | 1.7 |
| 狐狸 / 猪 | 0.9 | 鹿 / 牛 | 1.8 |
| 柴犬 | 1.0 | 羊驼 / 公牛 | 1.9 |
| 绵羊 | 1.1 | 马 / 斑马 | 2.0 |
| 哈士奇 / 狼 | 1.2 | 雄鹿（含角） | 2.2 |

怪物暂按类型给默认高度：big 1.6、blob 0.9、flying 1.1（飞行怪物的悬停由动作决定，静止姿态脚底也在 y=0）。
鱼按 `length` 等比缩放，不再压扁高度；Quaternius 的鱼鳍偏高，池塘已加深到 -0.45（`pond.ts` 的 `POND_BOTTOM`），按鱼的实际高度决定游动深度，长到最大也不会露出水面；`check_library.py` 会检查每条鱼放得下。

## 鱼类变体说明

| 变体 ID | 原素材 | 调整与限制 |
| --- | --- | --- |
| `kohaku` / `sanke` / `ogon` | Koi | 红白锦鲤 / 大正三色 / 黄金锦鲤配色 |
| `ryukin` | Goldfish | 琉金配色 |
| `guppy` | BlueGoldfish | 蓝银配色近似；原包没有孔雀鱼 |
| `betta` | Betta | 蓝紫配色 |
| `angel` | MoorishIdol | 增高收窄及黑白配色近似；原包没有淡水神仙鱼 |

鱼类变体长度与现有池塘鱼一致，等比缩放（高度 0.18–0.32）。没有兰寿：原包只有带背鳍的金鱼，做不出兰寿，池塘继续用代码生成的兰寿。两个近似品种均在 `library/fish-variants/manifest.json` 与总索引中标记 `approximation: true`。新增鱼未设定售价或稀有度。PNG 缩略图从相同 GLB 离线渲染。

## 来源与许可证

四个 ZIP 均由用户提供，包内许可为 **CC0 1.0**；原文保存在 `licenses/{animals,farm,fish,monsters}.txt`。`sources.json` 记录原始 ZIP 文件名、大小与 SHA-256，便于追溯。模型作者为 Quaternius，本目录包含转换与配色/体形调整版本。

## 重建与校验

1. 将四个资源包（原始 ZIP，或 `sources.json` 中 `rebuilt_from` 记录的 tar.xz 重新打包版）解压至同一个临时目录，保留包内的顶层目录名；原始压缩包不提交仓库。
2. 使用 Blender 5.x 转换（`--repo` 指向当前检出）：

   ```sh
   blender --background --factory-startup --python scripts/assets/prepare_quaternius.py -- \
     --sources /path/to/extracted-packs --repo /path/to/game-center
   ```

   可以添加 `--only library|farm|fish|fish-candidates` 分批转换；所有输出都位于本备用库。

3. 压缩导出的模型；仅对两种鱼类游动动作修复循环接缝：

   ```sh
   python3 scripts/assets/optimize_glb.py assets/garden/quaternius/library
   python3 scripts/assets/optimize_glb.py assets/garden/quaternius/library/fish assets/garden/quaternius/library/fish-variants --repair-loops
   ```

4. 在 Blender 中从鱼类变体生成缩略图：

   ```sh
   blender --background --factory-startup --python scripts/assets/render_portraits.py -- --repo /path/to/game-center
   ```

5. 转换或优化后刷新索引，再执行只读校验：

   ```sh
   python3 scripts/assets/check_library.py --update-catalog
   python3 scripts/assets/check_library.py
   ```

校验覆盖全部 GLB 的二进制边界、内嵌资源、有限数值、三角形索引、骨架引用、动画采样及索引哈希；按蒙皮后的静止姿态检查陆生模型脚底在 y=0、高度与 `game_height` 相差不超过 2%，鱼长度与 `length` 一致且竖直居中；所有非骨骼节点等比缩放，每个材质都有颜色，鱼长到最大时放得进池塘，并确认模型全部编入索引、7 张缩略图有效。它不替代未来接入时的动画效果、品种外观和性能验收。BD-188 的金毛及游戏应用仍不在本次交付范围内。
