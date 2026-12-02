# DUET-94 室内模型

按 [DUET-94](https://oci-tokyo-openclaw.tail2ed37d.ts.net:9444/yongkang/browse/DUET-94) 评论区的户型图和四张室内照片建模，并合并到岛上现有小屋。保留红瓦屋顶、木梁和门廊风格，按真实室内户型统一地面层外墙门窗；室内与室外共用同一套活动部件。

![室内总览](../assets/garden/blender/apartment-interior-overview.png)

## 查看模型

Blender 打开合并文件 `assets/garden/blender/cottage-home.blend`，选择场景 **Duet Garden - Cottage Home BD178**。数字小键盘 `0` 查看玄关的平视相机；没有小键盘可用菜单 **View → Cameras → Active Camera**。默认完整显示白墙、白色天花板、屋顶和门廊。资产检查页保留可选的剖面总览；米制室内源文件保存在 `apartment-interior.blend`。

游戏里点击小屋房门进入，视点在玄关内、距地面 1.62 m。用 WASD / 方向键走动，拖动画面转头；手机用屏幕方向键走动、拖动转头。靠近门窗或柜门后点击，或对准画面中心按 E /「开合」按钮。移动会受到墙、门、家具和玻璃的阻挡；打开房门才能走过，调整屏幕大小保持当前站位。打开玄关门走出去，或使用「回花园」/ Esc 返回，恢复原花园镜头。窗户和家具状态在本次页面会话内保留。

![进屋平视](../assets/garden/blender/cottage-home-walk-in.png)

浏览器运行 `npm run dev:garden`，打开 `/interior-preview.html`。可以旋转、缩放、查看各房间，切换完整室内/户型结构、墙体剖开。点击活动部件即可开合，也可通过「可用部件」选择并用按钮操作。此页面用于资产检查。

## 尺寸与参考

| 房间 | 图中标注尺寸 | 已建内容 |
| --- | --- | --- |
| 卧室 | 3.70 × 3.34 m | 白色床与床品、浮动床头柜、图片搁板、藤编吊灯、暖气片、绿植 |
| 客厅 | 4.16 × 4.47 m | 绿色转角沙发、圆茶几与地毯、木餐桌与四把椅子、电视柜、窗帘、灯具、绿植 |
| 厨房 | 2.50 × 2.74 m | 双排白色橱柜、木台面、水槽与弹簧龙头、洗衣机、灶具烤箱、冰箱、植物架 |
| 卫生间 | 2.33 × 1.95 m | 黑框玻璃淋浴、双淋浴头、木浴室柜与台盆、镜子、马桶、毛巾、绿植 |
| 阳台 | 2.33 × 1.30 m | 栏杆、小桌椅、花箱 |

保留 L 形玄关、客厅入口凹位、Kast 储物柜和卫生间左上角 MK 设备柜。地面轮廓的五个标注尺寸按米精确建模；客厅尺寸是含入口凹位的外接矩形。原图不是均匀比例的施工图，墙厚、层高（2.55 m）、门窗尺寸、家具尺寸、未标注的玄关/储物柜尺寸根据布局和照片推定。设备柜内部及阳台家具做了简化。具体轮廓和假设记录在 `apartment-layout.json` 与导出清单中。

![户型俯视](../assets/garden/blender/apartment-interior-plan.png)

## 导出与分组

资产位于 `games/garden/public/models/interior/`：

- `cottage-home.glb` / `home-manifest.json`：游戏使用的合并小屋，包含已有屋顶/门廊、与户型一致的墙体和门窗、全部家具与合照。
- `apartment-interior.glb`：带全部家具的室内，约 3.7 万三角形，约 2.54 MB（含合照）。
- `apartment-structure.glb`：地面、白墙、完整天花板和门窗，可单独复用。
- `manifest.json`：房间轮廓、尺寸、节点名、可隐藏上墙、门轴、家具分组、28 个交互部件和建模假设。

GLB 单位为米，Y 向上，根节点 `apartment_interior` 无缩放。图中坐标转换为 `x = plan_x - 3.98`、`y = height`、`z = plan_y - 3.10`；地面顶面为 `y = 0`。`room_<name>` 保留房间分组；`furniture_<room>_<name>` 保留独立家具父节点，方便后续交互或替换。固定部件合并到家具自己的网格，多个材质仍可能产生多个绘制批次。

合并小屋使用岛上的游戏单位：室内统一缩放为 0.4，入口对齐原门廊，小屋仍位于原位置。室内节点添加 `home_` 前缀；米制户型资产保持原尺寸。外墙百叶窗和花箱附着在同一个窗框上；开合窗扇只有一套，内外没有独立副本。进屋后保留完整墙顶，窗外仍能看到同一座花园；室内相机固定眼高，禁用外部轨道旋转，不重新加载或复制家具。碰撞/摆放范围随新外墙略微调整。

墙体在 0.95 m 处分成 `walls_lower` 和 `walls_upper`；按清单 `cutaway_hide` 隐藏指定上墙可恢复默认剖面效果。七个门轴独立保留，`hinge_axis` 为 `+Y`、`default_open_degrees` 为带正负号的默认角度，门板是其子节点。玻璃使用透明材质。卧室床头搁板的相框使用用户提供的合照，保持原比例；贴图保存在 `assets/garden/blender/textures/bedroom-couple-photo.jpg`，并打包进 `.blend` 和完整 GLB，无外部贴图依赖。

## 简单使用家具

已支持 7 扇房门、3 个双扇窗的 6 个窗扇、8 扇厨房柜门、冰箱冷藏/冷冻门、洗衣机门、烤箱门、淋浴玻璃门，以及 2 个浴室抽屉。门把手和窗框随对应门扇移动，固定门框与柜体保持原位。柜体有内部侧板和搁板，抽屉保留底板与侧板。窗扇默认关闭，房门默认打开；其他家具部件默认关闭。

`manifest.interactions` 提供稳定 ID、节点、房间、标签、局部轴、开合角度或抽屉行程、初始状态，以及是否属于纯结构资产。每个活动父节点都有 `interactive` 与 `interaction_id` 属性，活动网格挂在其下，不会与固定家具合并。

`games/garden/src/scene/interior-interactions.ts` 的 `InteriorInteractions` 驱动开合，`home.ts` 管理统一小屋资产，`World` 管理进出和室内相机；`indoor-walk.ts` 以实际网格检测墙体、活动门扇和家具碰撞，在户型内行走。`fromObject(hit.object)` 可从射线命中的叶节点找到部件 ID。开合约 0.35 秒，支持中途反向，反复开关不会积累位移。室内灯具随游戏日夜变化；家具开合为本地会话交互，不写入花园服务器状态。

## 重建与检查

在 Blender 的 Python Console 设置仓库根路径后执行：

```python
DUET_INTERIOR_ROOT = '/absolute/path/to/game-center'
from pathlib import Path
source = Path(DUET_INTERIOR_ROOT) / 'assets/garden/blender'
exec((source / 'apartment_interior.py').read_text())
exec((source / 'apartment_preview.py').read_text())
exec((source / 'cottage_home.py').read_text())
```

Windows Blender 访问 WSL 仓库时使用 `r'\\wsl.localhost\Ubuntu\home\ykyan\github-repo\game-center'` 或实际分支工作目录。`apartment_interior.py` 只重建本资产场景；`apartment_furniture.py` 构建家具；`apartment_preview.py` 重新导出当前场景、保存独立 `.blend` 并生成总览、俯视及四个房间的 Cycles 预览图。其他场景不会写入该资产文件。

已有屋顶和门廊由 `node --import tsx games/garden/scripts/export-cottage-parts.ts` 导出到 `cottage-exterior-parts.json`，再由 `cottage_home.py` 合并。导出脚本复用游戏原来的建模函数，屋顶和门廊不需要手动重画。

运行 `npm run test:interior`，用 Three 的 GLTFLoader 检查三个实际 GLB 的房间尺寸、地面高度、有限顶点、门轴与默认角度、玻璃透明度、家具节点及三角形预算。同时逐一验证活动部件确实移动、固定部件不受影响，开关、反向和重复操作后精确归位；合并小屋的窗位与户型数据对应，并使用同一对窗扇。

本次包含建模、进出小屋、第一人称室内漫游、白墙和天花板、门窗与柜门/抽屉开合、日夜灯具和床头合照。DUET-94 中家具背包与室内纸条仍属后续功能。

小狗寻路使用 0.25 岛单位网格与完整线段障碍检查，保留默认狗窝经过池塘的窄路。移动仅平滑朝向，位置沿已验证路径前进，避免切过池塘或花田的角；新放置物件覆盖小狗时将其移到最近的可走草地。
