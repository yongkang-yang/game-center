# DUET-178 三条主岛原型（作者稿，不随客户端发布）

References: DUET-89, DUET-178 and the character profiles DUET-64, DUET-253, DUET-254, DUET-257 and DUET-261. Keep these notes out of the game, public assets, announcements, field guide and collections. The observer has no canonical identity.

## 已实现与占位

本 PR 只落地主岛普通观察：使用「看看」点击现存蘑菇、蘑菇附近空地、主岛至花圃小岛吊桥。点小狗的反馈（包括门前回望）统一由 DUET-159（`scene/dog.ts` 的 `observe()`）负责，这里不重复实现。轻旁白通过 DUET-125 的统一旁白组件（`observations-ui.ts`）显示，可关闭，约 9 秒消失；普通观察整页共用 90 秒间隔，已有旁白在显示时不插队；不占任务、奖励、needs 或新闻。无自动弹识别、无稀有度、无经济变化。没有新模型或改桥几何，复用原有资产与坐/嗅闻动画。

狗在附近且空闲时才配合短嗅闻。走路、喂食、饥饿、睡觉、玩球、抚摸不被打断，桥上行走不被强行截停。未养狗者仍可看蘑菇、草地、桥。

`ObservationSuggestionPort` 目前是空实现，只描述本次主动查看的普通目标，不是发现回执。没有新增 API、Action、数据库、localStorage、重试队列或亲见记录。页面节流丢失不代表剧情状态丢失，刷新也不产生永久事件。

**阻塞正式故事接入的依赖**：

- DUET-125 covers server event IDs and versions, stable member IDs, behavior and location eligibility, per-member visibility, idempotency, multi-client behavior, migration, repeat encounters, and permission-gated text. An adapter will take over suggestions. Local coordinates and animations alone do not establish facts. The final DUET-125 contract governs the proposed interface.
- DUET-159 covers location interests, spontaneous return looks and greetings, and unscheduled walks past the door. The current prototype has no autonomous interest memory and does not direct the dog to mushrooms or bridges.
- DUET-162 covers low-angle following and suspension bridge details and traversal. The current prototype allows the player to look at the existing planks and ropes. Occasional sniffing during bridge crossings belongs to that work item.
- DUET-177 covers retrieval without rewards. This prototype grants no items or collection entries.
- DUET-64/253/254/257/261 角色剧情和 DUET-166 归乡进程：下列上界对话为作者稿，尚未运行时接入；不伪造这些依赖已完成。

合并协调：`src/main.ts` 的 tap/生命周期、`src/scene/dog.ts` 的 mode/动画/命令会与 DUET-125/284/285/286 重叠；`style.css` 的轻旁白样式可能与 DUET-125/286 重叠；`changelog.ts` 顶部也可能冲突。优先沿用 DUET-125 统一展示器、DUET-159/285 行为仲裁，移植普通观察内容和后备路径，避免双层旁白与重复节流。不改 sim/net/API/存档/秘境，独立新模块便于搬迁。

## A 雨后菌香：照顾的习惯，不是赎罪答案

| 阶段 | 环境/声音/文字与动作 |
| --- | --- |
| 初遇 | 现存五处蘑菇，沿用雨声/环境声；空闲狗在近处短嗅，可完全无字。主动点蘑菇：雨中「雨水顺着小蘑菇的边缘落进草里。」雨停后「雨停以后，草地里有几朵小蘑菇。」晴日「几朵小蘑菇挤在草叶之间。」没有特殊音效或物品。 |
| 中期 | 季节与正常整理继续，隔很久再雨后回见；清理后点附近空地只见「风从草地上吹过，草叶低下去，又慢慢立起来。」不说这里曾是谁的菌，也不为剧情强制回长。 |
| 上界（占位） | 药谷里蘅生收菌、修幼妖的伞：「今天的雨正好。那一篮先别入药，等明早再看看。」年轻医者问病人能否等，他停下分药勺：「这批的试验还没齐。把昨夜发热的名单给我。」青槲亲属问最后一夜，他没有以救多人抵账：「那晚药材怎么分的，我会写清。信先留给你。」他仍可能固执，证词仍有遗漏。 |
| 归来 | 仍是普通蘑菇或空地，狗可能闻，也可能走过。允许全程无文本，绝不说「你想起蘅生」。 |

自然解读：雨水、菌与狗的嗅觉。没有雨、无狗、蘑菇全清理仍能主动看草地；不要求等季节或稀有随机事件。

## B 门前等待：约定与人的去向

| 阶段 | 环境/声音/文字与动作 |
| --- | --- |
| 初遇 | 门前原有等待，沿用普通环境声，大多数不出字；点门前空闲的狗时，它先向门短望再转头看你（由 DUET-159 的 `observe()` 实现，本 PR 不重复）。不延迟喂食、呼唤。 |
| 中期 | 狗窝照常移动，日程照常改，几次回家狗也可能正在吃饭；不因玩家错过而扣任何东西。至少这次完全无字。 |
| 上界（占位） | 砺山修旅人鞋底：「这双还能走，等我补一针。」问秋末归期：「那时以为再等几天也来得及。」他继续给车队刻路标，不宣判阿禾死亡。归野清马蹄，听到捎信：「别替我带信。车队明早得走。」稍后对值守者：「我带他们撤了。后来没再回去找——那是我做的决定。」保留职责、错判和搜寻的代价，不要求复交。 |
| 归来 | 狗仍会迎接，也会饿、睡或玩；旁白可以没有。不能写「终于等到修士本人」，不能把阿禾等同于小狗，也不将迟归玩家变成被责备的人。 |

自然解读：狗听门内动静，之后看向熟悉的人。门前回望、自主偶发回望与迟一拍迎接都由 DUET-159 负责；不新增每日强制剧情。

## C 桥板下：同一座桥，继续通行

| 阶段 | 环境/声音/文字与动作 |
| --- | --- |
| 初遇 | 现有绳桥、木板、绳结，不加发光、损坏、修桥入口或特殊声音。自主过桥嗅闻/低机位由 DUET-159/285 接入，可无字；现在主动看桥：「绳子绕过木板边缘，板缝下露着一线云海。」玩家无需狗就能看。 |
| 中期 | 同一座桥往返种花；狗不停留也正常。无需集齐连接件或修理，零文本也成立。 |
| 上界（占位） | 沈木匠量桥栏：「这根木头还没烂，换掉是浪费。」拆桥议事时他把水工图推到桌上：「先把下游这一段也摊开。」云鳞君展开另一版潮图：「这一日的水位，我记的是这里。村名呢？」旁人指出遗漏的支渠，双方需要核对记录和受害者证词；不先判一个人全责，不保证互相原谅。 |
| 归来 | 木板仍能踩、桥仍通往花圃。狗可以直接走过，旁白全无。不说折锋建了这座桥，也不把云海对应为当年洪灾。 |

自然解读：普通承重连接结构。未养狗也可观察，过桥不需停下或读文字；主岛原桥始终按原扩建规则存在，不靠单次碰巧停留。

## 验证边界

已覆盖客户端无状态改写、全清理/无雨/无狗后备、雨中不误称雨停、门前无日程微动作、喂食不打断及节流。人工检验点击与关闭、移动端遮挡、白天/夜晚、默认/近景，确认照料/整理/过桥继续可用。

A/B 个人记忆、重放、双端同步、离线恢复、上界到归乡的长期情绪闭环，必须等 DUET-125 及人物路线接入后验证；本 PR 不声称通过这些端到端验收。评估时允许玩家完全错过这些文字，观察「人物/玩家变了，花园仍可继续生活」，不问是否解出三题。
