# BD-178 室内模型

按 [BD-178](https://linear.app/yongkang/issue/BD-178) 评论区的户型图和四张室内照片建模。现有岛上房屋外观保持不变，本次提供可独立加载的室内资产。

![室内总览](../assets/garden/blender/apartment-interior-overview.png)

## 查看模型

Blender 打开 `assets/garden/blender/apartment-interior.blend`，选择场景 **Duet Garden - Apartment Interior BD178**。数字小键盘 `0` 切换到总览相机；没有小键盘可用菜单 **View → Cameras → Active Camera**。默认剖开部分上墙以展示家具；在 Outliner 中找到 `walls_upper`，可重新显示隐藏的墙体。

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

- `apartment-interior.glb`：带全部家具的室内，36,754 三角形、138 个网格对象，约 2.54 MB（含合照）。
- `apartment-structure.glb`：地面、墙体、门窗，可单独复用。
- `manifest.json`：房间轮廓、尺寸、节点名、可隐藏上墙、门轴、家具分组、28 个交互部件和建模假设。

GLB 单位为米，Y 向上，根节点 `apartment_interior` 无缩放。图中坐标转换为 `x = plan_x - 3.98`、`y = height`、`z = plan_y - 3.10`；地面顶面为 `y = 0`。`room_<name>` 保留房间分组；`furniture_<room>_<name>` 保留独立家具父节点，方便后续交互或替换。固定部件合并到家具自己的网格，多个材质仍可能产生多个绘制批次。

墙体在 0.95 m 处分成 `walls_lower` 和 `walls_upper`；按清单 `cutaway_hide` 隐藏指定上墙可恢复默认剖面效果。七个门轴独立保留，`hinge_axis` 为 `+Y`、`default_open_degrees` 为带正负号的默认角度，门板是其子节点。玻璃使用透明材质。卧室床头搁板的相框使用用户提供的合照，保持原比例；贴图保存在 `assets/garden/blender/textures/bedroom-couple-photo.jpg`，并打包进 `.blend` 和完整 GLB，无外部贴图依赖。

## 简单使用家具

已支持 7 扇房门、3 个双扇窗的 6 个窗扇、8 扇厨房柜门、冰箱冷藏/冷冻门、洗衣机门、烤箱门、淋浴玻璃门，以及 2 个浴室抽屉。门把手和窗框随对应门扇移动，固定门框与柜体保持原位。柜体有内部侧板和搁板，抽屉保留底板与侧板。窗扇默认关闭，房门默认打开；其他家具部件默认关闭。

`manifest.interactions` 提供稳定 ID、节点、房间、标签、局部轴、开合角度或抽屉行程、初始状态，以及是否属于纯结构资产。每个活动父节点都有 `interactive` 与 `interaction_id` 属性，活动网格挂在其下，不会与固定家具合并。

`games/garden/src/scene/interior-interactions.ts` 提供可直接接入游戏的 `InteriorInteractions`：加载 GLB 后实例化，调用 `toggle(id)` / `setOpen(id, open)`，在游戏帧循环里调用 `update(deltaSeconds)`。`fromObject(hit.object)` 可从射线命中的叶节点找到部件 ID。开合约 0.35 秒，支持中途反向，反复开关不会积累位移。这里提供模型与通用交互驱动，游戏主场景尚未接入室内。

## 重建与检查

在 Blender 的 Python Console 设置仓库根路径后执行：

```python
DUET_INTERIOR_ROOT = '/absolute/path/to/game-center'
from pathlib import Path
source = Path(DUET_INTERIOR_ROOT) / 'assets/garden/blender'
exec((source / 'apartment_interior.py').read_text())
exec((source / 'apartment_preview.py').read_text())
```

Windows Blender 访问 WSL 仓库时使用 `r'\\wsl.localhost\Ubuntu\home\ykyan\github-repo\game-center'` 或实际分支工作目录。`apartment_interior.py` 只重建本资产场景；`apartment_furniture.py` 构建家具；`apartment_preview.py` 重新导出当前场景、保存独立 `.blend` 并生成总览、俯视及四个房间的 Cycles 预览图。其他场景不会写入该资产文件。

运行 `npm run test:interior`，用 Three 的 GLTFLoader 检查两个实际 GLB 的房间尺寸、地面高度、有限顶点、门轴与默认角度、玻璃透明度、家具节点及三角形预算。同时逐一验证活动部件确实移动、固定部件不受影响，以及开关、反向和重复操作后精确归位。

本次完成室内建模和资产预览。BD-178 中的进出房屋、游戏内房间切换、家具背包、室内纸条及时间/天气照明，仍需后续游戏逻辑接入。
