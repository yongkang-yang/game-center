# BD-188 · Quaternius 备用 3D 资产

保存用户提供的四个资源包中整理过的模型，供后续需求选用。本次没有接入游戏：全部文件位于 `assets/`，没有放进 `games/*/public/`，不修改场景、商店、动画加载器或玩法，也不增加网页入口。金毛模型、设计图、制作草稿及其生成器不包含在本目录或本次 PR 中。

## 内容与约定

| 目录 | 数量 | 内容 | 坐标与尺寸 |
| --- | ---: | --- | --- |
| `library/animals/` | 12 | Animated Animals 原包动物 | Y 向上、+Z 朝前，静止姿态约 1 单位高 |
| `library/farm/` | 7 | 农场动物，留待 BD-201 选用 | 同上 |
| `library/monsters/` | 50 | 怪物，留待 BD-208 选用 | 同上 |
| `library/fish/` | 3 | 小丑鱼、河豚、灯鱼候选 | Y 向上、+X 朝前，约 0.3 单位长 |
| `library/fish-variants/` | 8 | 为现有鱼品种准备的配色/体形变体及透明 PNG 缩略图 | Y 向上、+X 朝前，0.24–0.4 单位长 |

共 **80 个 GLB，56,607,456 字节（约 54 MiB）**，另有 8 张鱼类缩略图。原包中的柴犬、哈士奇和巴哥仍作为原物种保存；它们不是金毛改造稿。四个资源包的全部原始文件不在此次保存范围内。

模型包含骨架、动画、材质和所需纹理，缓冲区及纹理内嵌，无外部路径依赖。转换时清理隐藏建模残留与无面顶点，统一哑光材质、朝向和尺度；保持原有模型细节与骨骼。陆生动作名转为小写连字符，鱼只保留 `swim` / `swim_fast`。GLB 优化脚本复用重复数据并减少冗余动画采样，无需增加运行时解码器。

`catalog.json` 是完整索引：包含资源路径、原素材相对路径、候选状态、许可证、坐标约定、字节数、三角形数、动作名和 SHA-256。`candidate` / `reserved` 均表示尚未应用，不能据此视为美术验收或玩法已完成。

## 鱼类变体说明

| 变体 ID | 原素材 | 调整与限制 |
| --- | --- | --- |
| `kohaku` / `sanke` / `ogon` | Koi | 红白锦鲤 / 大正三色 / 黄金锦鲤配色 |
| `ryukin` | Goldfish | 琉金配色 |
| `ranchu` | Goldfish | 圆短体形近似；不是原生兰寿 |
| `guppy` | BlueGoldfish | 蓝银配色近似；原包没有孔雀鱼 |
| `betta` | Betta | 蓝紫配色 |
| `angel` | MoorishIdol | 增高收窄及黑白配色近似；原包没有淡水神仙鱼 |

鱼类变体为此前浅池方案预留，竖向厚度约 0.1 单位；未来应用前应按目标场景复核比例。三个近似品种均在 `library/fish-variants/manifest.json` 与总索引中标记 `approximation: true`。新增鱼未设定售价或稀有度。PNG 缩略图从相同 GLB 离线渲染。

## 来源与许可证

四个 ZIP 均由用户提供，包内许可为 **CC0 1.0**；原文保存在 `licenses/{animals,farm,fish,monsters}.txt`。`sources.json` 记录原始 ZIP 文件名、大小与 SHA-256，便于追溯。模型作者为 Quaternius，本目录包含转换与配色/体形调整版本。

## 重建与校验

1. 将四个 ZIP 解压至同一个临时目录，保留包内的顶层目录名；原始 ZIP 不提交仓库。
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

校验覆盖全部 GLB 的二进制边界、内嵌资源、有限数值、三角形索引、骨架引用、动画采样及索引哈希，并确认模型全部编入索引、8 张缩略图有效。它不替代未来接入时的动画效果、品种外观和性能验收。BD-188 的金毛及游戏应用仍不在本次交付范围内。
