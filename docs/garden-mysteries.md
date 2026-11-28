# Garden Mysteries (DUET-83)

Player request: [GitHub #3](https://github.com/yongkang-yang/game-center/issues/3), 康宝: “移除之后可以兑换成花瓣，越大的，越难处理的兑换奖励越高而且可以设置惊喜，比如挖到特殊物品：藏宝图（完成任务之后可以得到高价值物品），或特殊纪念品，或者其他的东西。”

## Persistence and access

This extends the existing `gardens.state` JSONB document; no SQL migration, new database, or parallel identity system is required for deployment. `Garden.mysteries` is initialized lazily for existing gardens. The garden row is its `garden_id` boundary. Quest definitions and item metadata live in `src/mysteries.ts`; each definition and saved instance carries a version.

`api/garden/index.ts` authenticates the existing player id + secret, checks garden membership, and calls `memberView` on **every** garden response (GET, weather refresh, create, join and act). Personal instances, contributions, pre-unlock fragments, other members' read positions and request receipts never leave the server for another member. Shared decor grants from personal quests redact the source instance, source quest and identifying grant id for the other member. Personal collections remain private; placed decor and shared inventory are public to both garden members. There is no subscription endpoint: the existing authenticated refresh/poll mechanism synchronizes shared progress. No personal mystery data is appended to the shared activity log.

An instance is unique by quest + stable member id (personal) or quest + garden (shared). Nicknames and avatars never determine ownership. The two-star badge snapshots both nicknames when claimed. Changing credentials or the garden in another tab clears the current task/collection DOM; stale in-flight replies cannot restore the former player's records.

Actions and rewards commit together through the existing optimistic `version` update. On a conflict, the complete action is re-evaluated against the winning row; there is no partial grant write. A grant is unique by source instance + item id, and a completed claim is a safe no-op. The API requires a generated request id for action batches; the most recent 512 receipts per member deduplicate network retries. Permanent quest and grant uniqueness survives receipt eviction. Server-generated event sequence ids identify valid action contributions; failed actions and ineffective watering do not advance discoveries. Existing DUET-123 cleanup facts, catalogue ids and petal amounts are unchanged.

## Deterministic paths

- **Stone Secret / Q1:** the first large-rock cleanup yields a key. View the clue, open the chest through the panel, then claim. If the large rock was already removed before this feature or by the other member, the player's next valid planting/watering reveals a key in the turned soil. Each member may complete their personal quest once; each gets one physical chest and one private record.
- **Two Stars / Q2:** the first valid planting/watering reveals the shared seed clue. First participant takes role A, a different member takes role B. Each claims and waters their own task plant in the panel; watering is a one-time state transition for that member's seed. They need not be online together. Only the two distinct contributions unlock the shared lamp and badge; either member may claim, once per garden.
- **Lost Map / Q3:** cleanup grants fragment 1 and reveals a personal quest. Valid planting and watering grant fragments 2/3, including actions performed before fragment 1. Once all environment objects are exhausted, valid planting/watering also supplies fragment 1. Assemble the map, dig through the panel, then claim the tree and private map. Fragments never duplicate.
- Optional unique personal keepsakes use independent deterministic rolls: pressed leaf 8%, moon pebble 2%, aurora shard 0.5%. None gates quest progress or changes petals.

The flag appears on first accessible quest, with a per-member unread dot. Completed quests keep the flag accessible. Tasks have active, claimable and completed sections; closing the panel never advances a task. Decorations enter the existing shared decoration toolbar. The task panel and the existing album both show the applicable keepsakes and placement state.

## Initial asset manifest

All artwork is implemented locally and bundled under the garden base path. SVG illustrations use a 96×96 viewBox and display at 52px (key silhouettes remain clear at 32–64px). They are deliberately replaceable code-native artwork. There are no blank item icons, remote texture dependencies or GLB dependencies for the quest rewards.

| Item id / English identifier | Chinese name | Resource and semantics |
| --- | --- | --- |
| `rusty_key` | 生锈钥匙 | `public/mysteries/rusty_key.svg`: bronze, leaf-like key teeth, old rope knot |
| `map_fragment_1` | 藏宝图碎片 1 | matching SVG: parchment, tree segment |
| `map_fragment_2` | 藏宝图碎片 2 | matching SVG: parchment, green route segment |
| `map_fragment_3` | 藏宝图碎片 3 | matching SVG: parchment, red X segment |
| `restored_map` | 完整藏宝图 | matching SVG: joined parchment, grass route, old tree and red X; also the assembled map preview |
| `starlight_seed` | 星光种子 | matching SVG: green shell and warm star; participants' separate contribution states identify their plants |
| `ancient_chest` | 古老宝箱 | matching SVG + `scene/props.ts` procedural model: dark wood, bronze edges and leaf lock |
| `old_key_record` | 旧钥匙发现记录 | matching SVG: key silhouette on a dated record card; date rendered from the saved claim timestamp |
| `twin_star_lamp` | 双星花灯 | matching SVG + procedural model: green stems, gold / blue-white five-point flowers, quiet emissive glow |
| `twin_star_badge` | 双星徽章 | matching SVG: interwoven stars on a bronze medal; saved nickname/date snapshot shown on the card |
| `crystal_tree` | 发光水晶树 | matching SVG + procedural model: warm trunk, translucent lavender/mint crystals and static sparkles |
| `pressed_leaf` | 风中的叶笺 | matching SVG: pressed leaf and veins |
| `moon_pebble` | 月光小石 | matching SVG: pale faceted blue stone |
| `aurora_shard` | 极光晶片 | matching SVG: purple/mint crystal |
| flag | 探索任务 | Inline Lucide-style outline in `index.html`; normal, unread dot and selected states; accessible label |
| item / reward cards | 收藏与奖励 | CSS common / rare / legendary borders, icons, claim state, timestamp and shared placement explanation |

`MYSTERY_ITEMS` is the machine-readable manifest: id, Chinese name, English identifier, category, rarity, icon/model path, description, placement and repeatability. Saved grants add owner scope, source instance/task, claim date and placement transform.

All three models anchor at ground y=0, use the existing decoration picker, ghost preview, rotation and pickup behavior, and require the same server-validated placement regions and spacing as existing decor. Chest footprint is approximately 0.7×0.5; lamp 0.65×0.65, height about 1.1; crystal tree approximately 1×0.9, height about 2.2. They use the existing 0.55-unit navigation clearance and 0.7-unit decor / 0.9-unit tree spacing; cannot cover the cottage or functional flower beds. Geometry casts/receives shadows. Crystal sparkles are static and gentle emission avoids flashing. Procedural models are themselves the always-available fallback, so missing external model assets do not affect playing or collecting rewards. Discovery effects and the task sheet suppress animation under reduced-motion preferences.

## Verification

- `npm test`: existing game rules plus `mysteries.test.ts` (all three quest paths, private views, forbidden access, distinct members, unique claims, valid watering, out-of-order fragments, old/exhausted-garden fallback, placement/pickup, reload, model and icon coverage).
- `npm run typecheck` and `npm run build`.
- `node --import tsx games/garden/tests/mysteries-api.test.ts` with `GARDEN_DATABASE_URL` pointing to an isolated database provisioned with `db/garden.sql`, `db/garden-economy.sql` and `db/api-rate-limits.sql`, and `IDENTITY_DATABASE_URL` unset. Uses real Request/Response handlers and Postgres; creates random test accounts/garden and removes them afterward. Checks raw response isolation, wrong credentials, forged access, concurrent duplicate cleanup, concurrent claims, shared progress, persisted state and placement.
- Browser acceptance: separate desktop and mobile contexts using real API handlers and an isolated Neon database; independent shop/message/flag targets, Q1/Q2/Q3 from discovery through claiming, raw B response privacy, shared placement and reload persistence. Browser captures belong in `output/playwright/`, not production assets.
