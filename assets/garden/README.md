# Duet Garden · 内部可复用素材库

本目录是**源素材与长期登记**，不是游戏启动时需要下载的完整目录。运行时使用 `games/garden/public/models/` 中**已选、已优化**的资源。不要一次将整个第三方资源包复制到游戏的 `public/`。

## 先从这里找素材

1. `catalog.json` 是**库目录（library registry）**，告诉开发代理有哪些素材库；`libraries[].catalog` 指向该库的**逐资产索引**。可使用 `python3 scripts/assets/find_garden_asset.py <关键词>` 按素材 ID、来源或路径查询；不传关键词则列出所有已有索引资产。
2. 现有 `quaternius/catalog.json` 保留为已入库 79 个候选模型的权威逐资产记录；其 `candidate` / `reserved` **不代表已批准或已在游戏中使用**，不要将原索引批量重写为 approved。
3. `runtime/catalog.json` 是在 `games/garden/public/models/` 发现的 **25 个现有 GLB 文件清单**，状态为 `inventory`，表示“存在，但来源/许可/美术批准状态尚需核查”，**不代表确认在当前玩法中被加载**。日后查源码与原始记录后再逐一完善来源与状态。
4. `blender/` 存放源文件，`reference/` 存放经过允许保存的参考图和最终确认图；程序化素材可直接引用 `games/garden/src/scene/` 下的源代码。
5. `Stylized Nature MegaKit` 在总登记表中只是**研究候选**，尚未导入模型。正式使用前审查版本、许可证、源文件、预览和与 `games/garden/DESIGN.md` 的一致性。

## 新增一套第三方素材库时

- 给素材库分配稳定短 ID（如 `nature-foo`）；记录官方来源、许可证原文/允许范围、包版本或来源文件校验值。
- 在 `assets/garden/<library-id>/` 保存通过筛选的源模型（不强求保留完整下载包），新增独立 `catalog.json`；再修改本目录 `catalog.json` 添加对应路径。
- 每个资产用库名作前缀形成稳定全局编号，例如 `quaternius/animals/cow`；逐项记录：资产 ID、类型、所属世界/地区、源文件、预览图、状态、许可证、模型信息（适用时包括三角面、大小、动画）、对应的 Linear Issue 和已接入游戏的路径。
- 美术审核状态建议区分 `inventory`（仅发现文件、许可与美术待核）、`candidate` / `reserved` / `approved` / `in-game` / `deprecated`。**只可在实际审核后标记 approved；只有实际接入并验收后标记 in-game。**
- 原创/代码模型同样应登记。现有 25 个运行时 GLB 已按文件存在情况做只读清点，**未知来源标注为未核实，不是许可声明**；程序化模型仍需后续按真实代码和用途逐步登记，不作假条目。
- 源模型与使用场景可能不同版本：不要凭文件名推断已发布；稳定 ID 与实际路径在索引中关联。
- 素材交付追踪留在对应的 **Linear Issue**：首次使用的提示词、最终确认效果图、生成/导出/入库/接入状态及真实路径。**不记录中间提示词反复修订**，不在仓库另建 Linear 模板。

## 检查

从仓库根目录运行：

```bash
python3 scripts/assets/check_garden_catalog.py
python3 scripts/assets/check_library.py
```

首条检查库登记结构与引用路径；第二条保留现有 Quaternius GLB 与逐资产索引的严格校验。新素材库须按自己的特性补足内容校验；清单通过不等于风格通过。

## 与游戏规范的关系

- `games/garden/DESIGN.md`：审美标准，不规定用户布局。
- `games/garden/AGENTS.md`：代理必须读取设计规范、查素材库、执行游戏内截图与性能验收。
- `assets/garden/catalog.json`：素材库统一入口；原有 `assets/garden/quaternius/catalog.json`：原始资产详情，避免重复维护。
- 修仙大陆的资产需遵守同一材质与轮廓语言，但可有不同地域色彩。禁止将大陆源资产放入主岛首屏加载。
