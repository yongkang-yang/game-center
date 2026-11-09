# DUET-156 门口小黑板公告中心验收

需求：[Linear DUET-156](https://app.plane.so/yongkang/browse/DUET-156)。基于 `main` 的 `6dbe134`，沿用 DUET-164 黑板和 DUET-43 施工规则。

## 实现

- 门口原有黑板是实体公告入口，保留纪念日、在一起天数、粉笔作品和烟花。纸条只显示当前成员的新消息数；点击纸条进入未读，点击黑板进入首页。原扩建牌及其拾取、导航避让实体已移除，现场施工牌和脚手架仍在。
- 同一个面板有消息、建设、花园纪事三个栏目；「最近更新」直接打开消息。原有全局可刷新提示保留，消息栏也提供刷新说明。
- 消息逐条展开才标记已读，每页 8 条；未读视图保持本次打开时的列表，避免阅读后翻页跳项。首页保留粉笔、日期编辑和纪念册入口。
- `newsRead` 与花园状态一起通过既有 CAS 写入，以成员 ID 分开保存精确消息 ID；`memberView()` 只返回请求成员的已读。没有时间游标覆盖其他类型消息的问题。
- `homeNews()` 明确只接受人工审核的公开更新、真实扩建完成、实际见证的纪念日和双人加入事件。没有读取任务、故事、传闻、许愿或未来规划。服务端以同一可见集合验证已读请求，成员不能标记不存在/未完成事件。
- 建设栏目继续调用原来的奠基、投料、工期与共享仓库规则。仅列出已解锁项目，移除后续项目预览；仓库仅介绍当前已知/已有材料。

没有新增 3D 资产或 GLB；重用现有黑板，在其投影处放置原生 DOM 纸条和 44px 点击区域（手机用 13px 信封图标加数量，完整含义保留在读屏标签），新增 3D 三角面和模型下载均为零。DOM 纸条为界面内容，不改变黑板绘制区域或增加启动模型等待。

## 自动化验收

- `npm test`、`npm run typecheck`、`npm run build`。
- 新增 `home-news.test.ts`：老存档默认值、真实双人奠基/投料/完工、版本与纪事互不覆盖、两成员隔离、非法成员/不存在事件拒绝、失败批次回滚、请求重放、真实数据库 CAS 重试、纪念日只记录实际来访、不补造错过的日子、同日公告保持人工编辑顺序。
- 既有 `news.test.ts` 公开信息检查通过，并人工检查新公告只描述已公开的界面变化。
- [独立 UI 回归脚本](notice-center-regression.cjs)：稳定未读分页、建设更新保留焦点、异步读请求期间跨栏目后标记同步、回滚后恢复标记且保持展开。
- [真实页面流程脚本](notice-e2e.cjs)：本地内存 API 上验证黑板/纸条、逐条阅读和重载、两个成员的 API 响应隔离、分页、键盘 Enter/Escape、未解锁项目不可见、双人奠基、逐种投料、工期、完工纪事、手机触屏与 390px 无横向溢出；记录浏览器 page errors。

运行浏览器脚本前先 `npm run build && npm run dev:garden:local`，另开终端从仓库根目录运行：

```sh
node docs/reviews/bd-279/notice-center-regression.cjs
node docs/reviews/bd-279/notice-e2e.cjs
```

需要 Playwright 和 Chromium（本工作区已预装）；非默认安装位置可通过 `PLAYWRIGHT_MODULE` 选择模块。脚本仅访问 `localhost:4321` 的开发服务器；`/api/dev/*` 会修改该服务器里的测试花园，不能指向线上服务。截图放在 `work/notice-review/`。补拍会等待 WebGL 绘制完成，并禁用面板入场过渡，避免将空帧或过渡帧当作验收证据。

## 独立审查

独立代码审查最初发现三个 P2：读后分页跳项、建设刷新丢焦点、跨栏目异步读取后未读标记滞后。已分别用未读快照、动作键恢复焦点、同步当前 DOM 标记修复，审查者用 Chromium 回归脚本全部复核通过。

独立视觉审查首轮要求放大手机纸条数字，并补拍 3 张未正确完成绘制的证据。手机已改为 13px 单行信封加数量，截图流程增加 WebGL 完成等待和禁用面板过渡。审查者重新查看全部 15 张最终截图，风格、比例、遮挡、可读性、夜间效果均为 **4/5**，无必须修复项；[完整视觉审查](visual-review.md)。截图无法直接验证的交互由浏览器流程覆盖，几何预算由此次没有新增 3D 几何的实现范围确认。

场景截图覆盖桌面 1280×900、手机 390×844 的默认/小屋近景、白天/夜晚。测试机使用 Chromium 软件渲染、低画质、0.5 的画布像素比例及较低帧率；界面仍以原始 CSS 尺寸截图。固定视角通过 `flyTo(..., true)` 设置，避免截到镜头过渡。未新增模型，因此不需要新模型的 Blender 四视图。

## 截图

| 视角 | 白天 | 夜晚 |
| --- | --- | --- |
| 桌面默认 | [截图](https://github.com/user-attachments/assets/66ef4f83-5ee5-4d51-beae-3156354c5981) | [截图](https://github.com/user-attachments/assets/20a23a84-a4f1-42fe-a4e8-d83416420cc2) |
| 桌面小屋近景 | [截图](https://github.com/user-attachments/assets/2bf57dd5-a810-433b-b06a-c70744a730dd) | [截图](https://github.com/user-attachments/assets/72e737e3-0b25-42cf-94de-ca7b73d14a0a) |
| 手机默认 | [截图](https://github.com/user-attachments/assets/5ece6f38-1179-4471-a097-198a776fbb6d) | [截图](https://github.com/user-attachments/assets/52caabee-e760-4608-a737-7a8fca6b32ef) |
| 手机小屋近景 | [截图](https://github.com/user-attachments/assets/6129b398-f954-4901-a5b3-ea89728640ca) | [截图](https://github.com/user-attachments/assets/e8d81eff-e248-4ee0-bcee-2f086c4a798d) |

- 桌面：[消息](https://github.com/user-attachments/assets/b8401c1f-af53-4c4e-b5ef-c82f0336a22e) · [建设](https://github.com/user-attachments/assets/5a25f0de-64c3-422c-9758-6f6f2f2c2099) · [施工中](https://github.com/user-attachments/assets/4930bab7-3e29-42aa-a26a-0a63bbc7a438) · [纪事](https://github.com/user-attachments/assets/92fe7356-e518-4208-bdab-2e1ddaf059f3)
- 手机：[消息](https://github.com/user-attachments/assets/c9b195da-85e0-4009-8f0a-6aced14ee3b7) · [建设](https://github.com/user-attachments/assets/dc301cee-6b2c-4502-8809-cfbd64b2f5f7) · [纪事](https://github.com/user-attachments/assets/93c29730-e4ce-4aa3-b120-98dab2fb35ee)
- [浏览器验收结果](browser-result.json)

## 已知限制

- 旧版 `localStorage` 已读没有成员和花园归属，不能可靠地归到某位成员；首次切换到服务端已读会重新提示旧公告。原有花园、粉笔、建设和纪念册数据保留。
- 纪念日从本版本起记录实际来访/操作时见证的当天，不从日期设置推算或补造历史；既有扩建完成记录仍可回看。
- 完整流程验证使用本地内存 API，数据库并发通过真实 `garden-store.update` + SQL 测试替身验证；没有修改线上数据库或部署生产环境。
- 本仓库现有 lockfile 缺少其他平台的可选依赖条目，`npm ci` 在本环境报不同步；验收使用 `npm install --package-lock=false` 安装依赖，没有改动锁文件。
