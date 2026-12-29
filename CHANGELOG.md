## [0.4.0-rc.1-5] — 2026-12-29（vc225：内置号池 Agnes 改为一次性播种 —— 用户删除后普通重启不再补回）
vc=225
### 内置号池（Agnes）
- 根因：`startProot()` 每次启动都执行 `ensureKeyPoolProvider()` / `seedAgnesAccounts()` / `ensureDefaultModel()`，
  `mergeKeyPoolProvider()` 见 `llm-pi-ai.providers.agnes:` 缺失就补回 ⇒ 用户在设置页删除内置 Agnes，
  下次冷启又被写回来（日志：`已把内置号池并入 profile 用户配置`）。
- 修法：新增 `seedBuiltinKeyPoolOnce()` —— 仅在首次安装 / 清除应用数据并重新解包后的首次启动执行一次播种
  （web + rescue profile 的 Agnes 内置号、ag-multimodal 内置账号、默认模型），成功后写 `$DSH_HOME/.keypool-seeded`。
- 标记与 `$DSH_HOME` 同生共死：普通重启/杀进程/清 WebView localStorage 都跳过播种（用户删除保持生效）；
  只有清除应用数据把 dshHome 连标记一起抹掉、重新解包后才会再次播种。
- 老安装升级：标记不存在但已有用户配置（非空模板且不是 `DEFAULT_SETTINGS_PATCH` 原文）时只补写标记、不重种，
  避免把老用户此前删掉的 Agnes 再塞回来；全新安装播种失败不写标记，下次启动重试。
- 版本：app `0.4.0-rc.1-5` / vc225；engine `0.4.0-rc.1`、mobile-ui `1.1.0-287` 不变
---

## [0.4.0-rc.1-4] — 2026-12-29（vc224：救援横幅被系统状态栏压住 —— 给 rescueBanner 接顶边/左右安全区）
vc=224
### 原生 UI（edge-to-edge）
- 根因：`targetSdk 35` 强制 edge-to-edge（`decorFitsSystemWindows=false`），而只有 `webContainer` 接了 insets；
  顶层 `rescueBanner` 是 root 的另一个直接子视图，贴 y=0 ⇒ 状态栏时间/图标直接压在「救援模式…」第一行
  （真机截图：`19:57` 叠字；当时 `shared_prefs/dsh_systembar.xml` 不存在 = 普通态，非全面屏引起）
- 修法：`applyRescueBannerInset()` —— 横幅 `topMargin = max(insets 顶, 资源 status_bar_height, displayCutout.safeInsetTop)`，
  左右 `marginStart/End` 用 insets + `DisplayCutout.safeInsetLeft/Right` 兜底；
  `applyContentInsets()` 尾部（if 之外）与 `refreshRescueBanner()` 可见时各调一次；全面屏切换后 `requestApplyInsets()`
- 覆盖：普通态 / 全面屏（状态栏只是透明、不隐藏，`LAYOUT_NO_LIMITS` 会把 insets 清零）/ 横屏挖孔；
  试过直接抄 `webContainer` 的 `fullscreenApplied→0` 与复用 `statusBarHeightPx()` 两种写法，都会在全屏/挖孔机复发，已弃用
- 版本：app `0.4.0-rc.1-4` / vc224；engine `0.4.0-rc.1`、mobile-ui `1.1.0-287` 不变
---
## [0.4.0-rc.1-3] — 2026-12-29（vc223：l2s 断链体检误报修复 —— 隔离区/隐藏目录不再计入）
vc=223
### PRoot L2S
- `L2sStore.scan`：`.l2s` 本体、`.broken-*` 隔离区、`.git` 等隐藏目录里的断链不再计入 `broken`/`nodeModules`
  （vc222 真机实测：隔离区里的 128 条被误判成 `node_modules` 断链 ⇒ 每次启动都触发 `pnpm install`，
  那轮 install 又 `Packages: -31` prune 一轮）
- 改后：`broken` 只剩真实可见断链（sessions 6 / attachments 6 / 其它 2），`nodeModules=0` 不再误触发重链
- 版本：app `0.4.0-rc.1-3` / vc223；engine `0.4.0-rc.1`、mobile-ui `1.1.0-287` 不变
---
## [0.4.0-rc.1-2] — 2026-12-28（vc222：`.l2s` 断链事故修复 —— L2S 移出 rootfs + 双目录分离 + 启动前断链体检）
vc=222
### PRoot L2S（`.l2s` 断链事故）
- 根因：`PROOT_L2S_DIR` 指向 `{ROOTFS}/root/.l2s`。① runtime 重解包会整目录抹掉 L2S ⇒ `profiles/web/node_modules` 上万条链接成死链（真机 170 条、`Cannot find module './tree'`、exit 13）；② 主引擎 `ProotHost` 与特权通道 `PrivilegedRunner` 共用同一目录，互相清链（真机 `.l2s` 条目 29404↔13666 抖动）
- `ProotHost`：启动时幂等迁移（`rootfs/root/.l2s` → `$DSH_HOME/.l2s/main`，两级链 symlink 改指新前缀），并强制覆盖 `PROOT_L2S_DIR`（不再信任 manifest 的旧值）
- `PrivilegedRunner`：`PROOT_L2S_DIR` 改用 `$DSH_HOME/.l2s/priv`（与主引擎分离）
- `build-runtime.sh`：manifest `launch.env.PROOT_L2S_DIR` / `files.l2sDir` 同步改成 `{ROOTFS}/../../home/.dsh/.l2s/main`
- 新增 `L2sStore`：迁移（幂等）+ 全量断链扫描（`scanStable` 连扫取稳定值，规避 133→0 的瞬抖）
- 启动前体检：扫描 `$DSH_HOME` 断链；`node_modules` 断链触发 `pnpm install --prefer-offline` 重链；`sessions` / `attachments` 丢目标的只留痕不删
- 文档：`docs/agents/plugin-data-repair.md` 更新 `.l2s` 存放位置与迁移说明
### 版本
- app `0.4.0-rc.1-2` / vc222；engine `0.4.0-rc.1`、mobile-ui `1.1.0-287` 不变
---
## [0.4.0-rc.1-1] — 2026-12-28（vc221：引擎升级到 dsh 0.4.0-rc.1 —— 6 补丁 + 8 锚点 + preset-razor / mobile-ui 适配）
vc=221
### 引擎
- `tools/engine-version.txt` → `0.4.0-rc.1`；`tools/verify-engine-upgrade.sh` 引擎版本断言同步
- 6 个 runtime 补丁按 rc.1 复验：`make-patches --check` 6/6 WANT、`apply-patches` 6/6、`check-engine-patch-marks` 必检 2/2；`pins.json` 新增 `0.4.0-rc.1` 段（保留全部旧段）
- 锚点门禁 5 → 8：补 `subprocess-inspector` / `picker-start` / `preset-cordis-persona`（`tools/check-engine-anchors.mjs` + `AnchorAudit.kt`）
- 新增 `tools/check-preset-razor.mjs`：校验 preset 内 `@deepseek-ai/*` 包与子路径 exports
### 内置预设（preset-razor 1.0.4-1）
- 删 `workflowEngine: true` 隔离 + `dsh-workflow-ptc` / `dsh-tool-workflow` / `dsh-tool-ralph` / `dsh-tool-subagent-control/list-agents`
- 补 rc.1 官方 cordis 新增 6 行：`dsh-progress-updates`、`dsh-time-context`、`dsh-tool-schedule`、`dsh-tool-cordis`、`dsh-plugin-manager/tools`、`dsh-plugin-market/tools`
### 移动端 UI（mobile-ui 1.1.0-287）
- 插件管理哈希类名 `qSYn7G_*` → `X_2TxG_*`：`cardDetails`→`detailsBody`、`details`→`facts`、`section`→`pageBody` 等 7 处
- 关联服务键 `remote.account` → `remote:account`（rc.1 Cordis `:` 键名）
- UI 契约重抽 rc.1（contract.json 2311 → 3433 键），`audit --dead` 0 死引用
### 随包插件
- market `1.0.3→1.0.4` / agnes `1.0.3→1.0.4` / app-pet `1.0.5→1.0.6`；`dshReleases` 各补 `"0.4.0-rc.1": "compatible"`
- market 客户端 `remote.pluginManager` → `remote:pluginManager`
- 运行时依赖跟进：termux `proot` 5.1.107.105 → 5.1.107.106、`libtalloc` 2.5.0 → 2.6.0（旧 deb 已从 Termux 池下架，CI 404）
### 版本
- app `0.4.0-rc.1-1` / vc221；mobile-ui `1.1.0-287`（三处同源）
---

## [0.3.0-rc.4.5] — 2026-12-24（vc220：开放市场「无效的分页数据」修复 —— pluginMarket 首拉超时 60s，移除错误的 search 结果缓存）
vc=220
### 移动端 UI（mobile-ui 1.1.0-286）
- `dsh-android-mobile` 宿主侧移除 `installMarketCache` 对 `pluginMarket.search` 的包装：旧包装用 `String(query)` 当缓存键（恒为 `[object Object]`）导致第 2 页（offset=100）命中第 1 页结果，且 3s 超时 `resolve(undefined)` 被 Remote 当成功值 → `dsh-open-market` 校验 `nextOffset <= offset` / `entries` 失败报「市场返回了无效的分页数据」
- 改为只调宿主配置：`fetchTimeoutMs 15000 → 60000`（带回读校验，每 5s 轻量守护，服务替换后自动重调）；不缓存 search 结果、不改 `cacheTtlMs`，安装状态由宿主 `annotator()` 每次现算
- 验证：真机 hot 1.1.0-286；`engine.log` 单条 `pluginMarket fetchTimeoutMs 15000 → 60000`；开放市场完整加载 1775 条目录（18 页）无 invalidPage，今日推荐/排行榜/卡片正常
### 版本
- app `0.3.0-rc.4.5` / vc220；mobile-ui `1.1.0-286`（三处同源）
---
## [0.3.0-rc.4.4] — 2026-12-22（vc219：主内容区横滚容器内的横滑归原生滚动，不再误开侧栏）
vc=219
### 移动端 UI（mobile-ui 1.1.0-285）
- ① 主内容区横向可滚容器（tab 条 / 分类条 / 代码块 / 横向卡片）上横滑：新增 `mpHScrollAllowed(t)`——起点在 `[class*="sidebarCol"]` / `[data-sidebar-right-panel]` 内不放行（抽屉/右栏滑关保持原行为）；沿祖先链（不含 body/html）命中 `overflow-x: auto|scroll` 且 `scrollWidth > clientWidth + 2` 且 `clientWidth > 24` → 本次手势不建 st、不 preventDefault，原生横滚照常；pointerdown 直接跳过，pointermove decide 时用 elementFromPoint 复判
- 验证：真机技能市场 `.sm-viewtabs`（role=tablist，scrollWidth 347 > clientWidth 268）真实触摸拖动 scrollLeft 0 → 79.08（max 79），左侧栏 style/class 未变；非横滚区 `.sm-chips` 对照手势正常启动
### 版本
- app `0.3.0-rc.4.4` / vc219；mobile-ui `1.1.0-285`（三处同源）
---
## [0.3.0-rc.4.3] — 2026-12-22（vc218：插件页 5 个 tab 等分不换行 / 右侧栏「AI 浏览器」图标 / 内置 preset-skills 错打包修正）
vc=218
### 移动端 UI（mobile-ui 1.1.0-284）
- ① 插件页 tab 条 ≥5 个（装上 dsh-open-market 多出「开放市场」）时把 4 个字 tab 挤成两行：`pageTabList` 改 `grid-auto-flow: column` + `grid-auto-columns: minmax(0,1fr)`；tab 加 `white-space: nowrap` / ellipsis / flex 居中；≥5 个时 `padding: 0 4px` + `font-size: 13px`
### 随包插件
- ② 右侧栏「AI 浏览器」引导页缺图标：`dsh-android-browser-pane` 的 `sidebarRightTabs` guide 条目补 `icon: AiBrowserArtwork`（自绘 36×36 SVG：浏览器窗口 + 地球经纬，currentColor 随主题）
- ④ 「缺少完整 YAML frontmatter」：`dsh-preset-skills` 打包把 README.md 与 `skills/` 前缀一起打进去 → 解到 `$DSH_HOME/skills` 后 README.md 被技能浏览器当 skill 读；`build-plugin-assets.sh` 改为只打 `skills/` 子目录（去前缀、不含 README）；`PRESET_SKILLS_VERSION` `1.0.0-3`→`1.0.0-4` + 一次性迁移清理错位的 `skills/skills` 与 preset README
- ③ dsh-app-pet 无 skills（无需改动）
### 版本
- app `0.3.0-rc.4.3` / vc218；mobile-ui `1.1.0-284`（三处同源）
---

## [0.3.0-rc.4.2] — 2026-12-21（vc217：会话顶部行对齐右栏「开始」行 / 面板页维持原状 / 设置页 tab 横滑 / 左抽屉滑关恢复）
vc=217
### 移动端 UI（mobile-ui 1.1.0-283）
- ① 会话页「顶部标题+顶部按钮」对齐右侧栏面板「开始」行：`mpSyncTopUnify()` 量右栏 `[data-dockkit-strip]` 底部 − 14（≈ 24 CSS）为基准；只对会话页 `.wSkVaW_crumbs` 分支给 `header[data-window-drag]` 写 inline `margin-top !important`（实测 crumbs 中心 30 → 24，hero 左右按钮同高）；无 crumbs 时清除 `--mp-hdr-btn-dy`、清 inline margin-top
- ①b 面板页（插件 / 插件市场 / 自动化任务 / 任务看板 / 智能体）不再上移、维持原状：删除 `pageTitle` 分支（vc280 曾误给插件页 header 加 −52.31px，整块被裁掉）
- ①c `ensureBtn()` 只选 `getBoundingClientRect()` 宽高 > 4 的「右侧边栏」按钮（面板页 DOM 里的 0×0 隐藏按钮不再被误选）
- ② 设置页 tab 可左右横滑：之前 capture `touchmove preventDefault` 吃掉了原生横向滚动 → 新增 `mpSwipeBlocked(t)`，在 pointerdown 与 decide 两处判：命中弹窗（`[data-shortcut-modal="settings"]` / `shortcut-edit` / `[class*="VOzbGW_panel"]` / `body > [class*="overlay"]`）→ abort、不抢手势
- ③ 左抽屉滑关恢复：诊断发现抽屉根 `.hHd-Xa_root` 自己带 `role="dialog" aria-modal="true"` → 被误当弹窗 block（只能开不能关）；改为 `[role=dialog][aria-modal=true]` 若在 `sidebarCol` 内（抽屉根）不算弹窗；优先判设置/快捷弹窗仍挡
- 临时探针 diagD / diagE 已移除
### 版本
- app `0.3.0-rc.4.2` / vc217；mobile-ui `1.1.0-283`（三处同源）
---

## [0.3.0-rc.4.1] — 2026-12-20（vc216：滑动手势回归收尾 —— 开抽屉单段动画 / 右栏滑关单段 / 无右栏页左滑不误开 / 插件页 tab 别名误认领）
vc=216
### 移动端 UI（mobile-ui 1.1.0-273）
- ① 滑开左抽屉只留一段动画：松手立刻 `__mpSetDrawerVisual(true)`（与汉堡按钮同一路径，geom 的 `left .22s` 从当前拖动位置补完）；并临时放行 `__mpSwipeClickBlock`（否则 `__mpSetDrawerVisual` 里的 `ob.click()` 合成 click 会被自己的 capture 拦截器吃掉）
- ② 滑开右侧栏只留一段动画：松手立刻 `rightCommit(true)`（与点「打开右侧边栏」同路径）
- ③ 滑右关右侧栏只留一段动画：先摘 `mp-rside-drag` 放行官方 children 的 transition → `rightCommit(false)` → **inline transform 保留**（面板留在 `translateX(100%)` 屏幕外，官方 children 在屏幕外收完）→ 300ms 后才清 inline；旧流程同帧清掉 inline，面板瞬间回 0 又被看到官方 children 再收一次
- ④ 无右侧栏页面（插件 / 插件市场 / 自动化任务）左滑不再误开右栏：`rightAvailable()` 只认 `getBoundingClientRect()` 宽高 > 4 的「右侧边栏」按钮（这些页面 DOM 里有一个 0×0 的隐藏「收起右侧边栏」）→ 不再误设 `data-sidebar-right-open` → 左侧栏按钮不再消失
- ⑤ 插件页 tab 条（已安装 / 插件市场 / 连接器 / 发现）时好时坏：CSSModule 别名桥接把旧 hash `wSkVaW` 误认领成 SegmentedTabs 的 `ujHpoa`（分母用 `Math.min` 16 vs 3 → 命中 tab+tabs 得 2/3=67% 过线）→ 把 `.wSkVaW_tabs{display:flex;gap:16px 20px}` / `.wSkVaW_tab{min-height:35px;margin:-10px…}` 串到插件页 tab 上（实测列宽 81→67、tab 30→35、条高 34→29）；分母改 `Math.max`（2/16=12.5% → 拒绝）+ `pageTabList` 兜底 CSS（gap 0 / min-height 0 / padding 0 12px / fs 14 / lh 20）
### 版本
- app `0.3.0-rc.4.1` / vc216；mobile-ui `1.1.0-273`（三处同源）
---

## [0.3.0-rc.4-10] — 2026-12-20（vc215：滑动手势修正 —— 去双动画 / 遮罩透明 / 无右栏页面左滑不劫持）
vc=215
### 移动端 UI（mobile-ui 1.1.0-260）
- ① 会话视图头部按钮（汉堡 / headerUtilities / headerCorner）垂直中心对齐「标题那一行」：新增 mpSyncHeaderBtnAlign() 实测 crumbs 中心 − titleRow 中心 → 写 --mp-hdr-btn-dy，CSS translateY 同步
- ② 会话面板「环境」目录的 ⋯ 菜单：上游 open-in-app.directory 的 reveal 项（在文件夹显示）→「用手机应用打开」，run 接本地桥 openLocalFile（绝对路径）；只改目录那处，文件菜单的④不动
- ③ 右侧栏「时间线」插件标题左对齐（.timeline-panel-header justify-content:flex-start + text-align:left）；
  ③b 补：全局 header 规则（html[data-mobile] header[class*="header"]{padding-left:52px}）误命中时间线标题 → 更高特异度在 .dsh-timeline 里归零
- ④ dshmarket「任务」浮层在窄栏被 max-width:100%（以锚点按钮为基准）压成竖窄条 → 移动端按视口宽铺开：width:min(460px,calc(100vw - 20px))；
  ④b：追到真凶——mpFlattenRails 给市场页所有正子 DIV 塞 inline max-width:100% !important（含 opPanel）→ 跳过 class 含 _opPanel；并加 __mpOpPanelFix inline（width/max-width important）兑底
- ⑤ 开发环境绿字改为「版本号 · X MB」：dsh-env.mjs sizeOf() 没 state 时也兜底（apt Installed-Size / sizeDirs du 缓存 / 探测二进制 stat）；pnpm → /usr/local/lib/node_modules/pnpm、python.core → /usr/lib/python3.12；client 绿字不再显示「未纳管」
- ⑥ 设置-通用设置-个性化推荐的 ⓘ：mobile-ui 的 @media(pointer:coarse) 把 [role=tooltip] 全隐藏 → 给 [data-pinned] 开例外（openOnClick 的 tooltip 重新可见）
- ①b（vc212）：左抽屉头部 logoRow（deepseek HARNESS + ◫）对齐右上「右侧栏按钮」高度（实测差 12 CSS px）：mpSyncDrawerHeaderAlign() → --mp-drawer-dy → logoRow translateY
- ①c（vc213）：插件页 SegmentedTabs 被旧别名 wSkVaW_tabs 的官方 .tabs{display:flex} 劫成 flex → 强制 [data-mobile] [class*="pageTabList"]{display:grid}; 四个 tab 恢复等分
- ②b（vc213）：左右滑手势（照 dsh-Go DrawerDragRecognizer）——右滑开左抽屉、左滑开右侧栏、跟手 + 松手 0.5/速度判；slop 8/18
- ③b（vc213）：--mp-drawer-dy 改套整列 [class*="hHd-Xa_root"]（补偿 cur 防振荡）
- ④b（vc213）：底部统计药丸 inline font-size 对齐「3%」ContextMeter 的 computed font-size
- ②b（vc212）：任务浮层一律 fixed 铺满视口宽（left/right:10px；锚点在第 1 排时 left:0 会往右长出屏幕）
- ③b（vc212）：normalizeVersion 补 python.pip/uv、rust.apt/rustup、ssh.sshpass/sshd；python.link 改跑 probe 拿版本；python.venv probe 改打印版本号；不再落 60 字截断
### 版本
- app `0.3.0-rc.4-10` / vc215；mobile-ui `1.1.0-264`（三处同源）
---

# 更新日志
## [0.3.0-rc.4] — 2026-12-19（vc207：修复随包插件在 rc.4 下的路由 503）
vc=207
### 随包插件
- 根因：`dsh-android-market` / `dsh-agnes-multimodal` 的宿主半路由仍调用已从 Connection 移除的 `connection.requestRejection()`，导致合法页面请求被 fail-closed 成 503（市场显示「读取市场目录失败：HTTP 503」，Agnes 显示「无法连接配置服务」）
- 修复：移除插件内重复的旧准入调用，统一由 WebServer 路由默认 `auth: 'required'` + Connection 的 `webserver/authorize` 校验 Host/Origin/Cookie；保留 GET/HEAD 方法限制与 fail-closed 路由行为
- 版本：market `1.0.3` / agnes `1.0.3`；app-pet 保持 `1.0.5`；重打随包 tgz + manifest
- 回归：Agnes 多模态配置页正常加载内置免费号池（无「无法连接配置服务」）；市场目录正常显示 19 个插件（无 HTTP 503）
## [0.3.0-rc.4-1] — 2026-12-19（vc205：引擎升级到 dsh 0.3.0-rc.4）
vc=205
### 引擎
- `tools/engine-version.txt` → `0.3.0-rc.4`；`tools/verify-engine-upgrade.sh` 断言同步为 `0.3.0-rc.4`
- rc.2→rc.4 无包删除/0 删除文件；npm 依赖树新增 9 个可选非 Android 平台包（Android arm64 核心包集预期不变）
- 6 个 runtime 补丁按 rc.4 复验：anchors 5/5、apply 6/6、patch-marks 必检 2/2；`pins.json` 增加 `0.3.0-rc.4` 段并保留旧段
- Chat 预设仅保留 `web_search` / `web_fetch`，不再注入 `Current working directory`；Standard/PTC 不变
- Bash 执行/回放允许省略 `description`（模型 schema 仍要求）；阻塞问题/审批新增超时与拒绝倒计时
- CUA 桌面端默认开启/内置 `computer-use` skill 默认开启；Android `cua.patch.yml` 平台禁用不变
### 壳与随包插件
- 随包插件兼容表补 `0.3.0-rc.4: compatible` 并抬版本：market 1.0.2 / agnes 1.0.2 / app-pet 1.0.5；重打 tgz + manifest
- `mobile-ui` 保持 `1.1.0-256`（如真机发现终端/审批/问答样式兼容缺口再 bump 1.1.0-257）
### 状态
- 测试包（prerelease 预备），真机回归后发布
## [0.3.0-rc.2-4] — 2026-12-19（vc204：关于页「网络配置」二级入口）
vc=204
### 设置界面
- 「关于」页在「允许预发布版」行后新增「网络配置」入口（与「更新日志」同款行样式）
- 点击进入二级页，顶部返回「‹ 网络配置」，内容为「局域网访问」卡片（IP、状态、开关、自动重启提示与深浅色样式不变）
- 原生 `lanAccessState()` / `lanAccessSetEnabled()` 逻辑保持不变
## [0.3.0-rc.2-3] — 2026-12-19（vc203：局域网访问并入关于 / rustup 可安装 / 诊断包仅手动上传 / 有特权时静默固定端口）
vc=203
### 设置界面
- 「局域网访问」独立分节移除，卡片并入「关于」页（保留 IP、开关、自动重启引擎与深浅色样式）
### 开发环境
- `rust.rustup` 去掉 `unsupported`，恢复 rustup 工具链安装（`--profile minimal`，写入 `$HOME/.rustup` 与 `$HOME/.cargo`）
- `$HOME/.cargo/bin` 置于引擎/直启 PATH 最前，rustup 工具链优先于 apt 版；卸载仍走「取消勾选已装项 → 开始配置 → 红色确认」
- `rustup-init` 下载到 `/tmp/rustup-init.sh`（rootfs 无 `/usr/tmp`，避免 curl 23）
### 日志与诊断
- 启动/崩溃路径不再自动调用 `LogUploader.collectCrashScenes` 打包，也不再自动补传 `pending/`；`DshApplication` 启动不再上传/打包诊断包
- 「上传给开发者」点击时才现场打包（日志 + 崩溃现场）并直接上传；失败包留在 `logs/export/`，不再自动重试
- 运行日志页/设置摘要移除「待上传」显示与计数
### 特权通道
- 新增 `PrivilegeAvailability`：检测 Shizuku / root / ADB（已配对、已导入或无线端口在线）
- 自动固定端口探测与周期守护在任意特权可用时直接跳过，不再写「固定端口未就绪…」「固定端口守护第 N 次…」；权限撤销后每轮动态恢复；设置页手动「切到固定端口」保持原行为
## [0.3.0-rc.2-2] — 2026-12-17（vc202：开发环境状态/Java安装/局域网远程访问修复）
vc=202
### 开发环境
- 新增 `dsh-env.mjs size --json` 与 `/api/dsh-android/devenv/size`；状态接口不再跑 `du`，占用缓存 10 分钟，安装/卸载后清理缓存
- `/devenv` 状态超时 30s、size 90s；前后端超时对齐，超时杀进程组；失败保留旧快照
- `BootTimingPreload` 非引擎子进程静音，不再污染 `dsh-env` stderr
### Java / Gradle
- `build-runtime.sh` prune 后重建 `/usr/share/man/man1..8`、`/usr/share/doc`、`/usr/share/info`；`dsh-env.mjs` 启动时自补并安装前确保目录
- `dpkgSnapshot()` 只收 `installed` 包；`installApt()` 把 `item.pkgs` 强制纳入状态，修复半配置包卸载不掉
- apt 失败命中 dpkg 半配置时自动 `dpkg --configure -a` + `apt-get -f install -y` 并重试一次
### 远程连接（局域网访问）
- 新增「局域网访问」设置分节与 `LanAccess`/`LanForwarder`：DSH 仍绑 `127.0.0.1:P`，由 Kotlin TCP 转发 `LAN_IP:F → 127.0.0.1:P`
- 启动参数注入 `--public-url http://LAN_IP:F/ --trusted-host LAN_IP`；`remote-connection` 恢复二维码登录；本机 WebView 仍用 127 安全源
- `ProotHost` 通用 token fallback + 本机 tokenUrl 重写；`BootTimingPreload` 正则放宽；新 runtime manifest tokenLine 正则通用
### 状态
- 测试包（prerelease 预备），本地/CI 验证后发布
## [0.3.0-rc.2-1] — 2026-12-17（vc201：引擎升级到 dsh 0.3.0-rc.2；CUA 内置化）
vc=201
### 引擎
- `tools/engine-version.txt` → `0.3.0-rc.2`；Node/PRoot/CA 不变（24.22.3 / 5.1.107.105 / 20261130ubuntu0.24.04.1）
- 唯一删包 `@deepseek-ai/dsh-cua-bundle`；CUA 包移到 `packages/computer-use/*`，由 web-app 的 `cua.patch.yml` 管理（android/linux 下 disabled）
- 6 个 runtime 补丁按 rc.2 重生成；`runtime/patches/pins.json` 增加 0.3.0-rc.2 段（旧段保留）
- app-boot 新增 `migrateCuaBundle`（profile 不含旧 cua-bundle 时 no-op）
### 壳与插件
- `mobile-ui` 保持 `1.1.0-253`（本次无改动）
- 三个随包插件补 `0.3.0-rc.2: compatible` 并抬版本：market 1.0.1 / agnes 1.0.1 / app-pet 1.0.4（BundledPlugins 按版本号才重装）
### 真机回归
- 阶段 4 全部 18 项通过：`#13` 插件页改版、`#1` 冷启动 1175 ms、`#14` 统计药丸、`#15` 浏览器面板、CUA 无入口不报错、`profile` 迁移 no-op（web 仅随包插件依赖路径更新）
- 冒烟：**OK=16 / FAIL=0 / SKIP=1**；补丁标记必检 2/2；`app.log` 无 cua/migrate/`did not activate` 异常
### 发布
- prerelease `v0.3.0-rc.2-1`（API 手工建，I22）
- `dsh-android-0.3.0-rc.2-1-arm64.apk` 215,083,582 B，sha256 `8200d9fb52e292db02ff3baec5105f01445f2b53486ead4a931b3eb2888f8fad`
- 配套资产：`plugins-mobile-ui-1.1.0-253.zip`、`runtime-chunks.json`、`rootfs-*.tar.xz`（总/分片）、`manifest.json`、`SHA256SUMS.txt`
## [0.3.0-rc.1-1] — 2026-12-13（vc200：引擎升级到 dsh 0.3.0-rc.1 的第一个测试包）
vc=200
### 引擎
- `tools/engine-version.txt` → `0.3.0-rc.1`；Node → `24.22.3`
- termux `proot` → `5.1.107.105`；`ca-certificates` → `20261130ubuntu0.24.04.1`（旧包已从池中下架）
- 6 个 runtime 补丁按 0.3.0 重生成：`image-media-type` 锚点改成 `IMAGE_MEDIA_TYPES.includes(value)`
### 状态
- 测试包（prerelease 预备），仅用于阶段 4 真机回归，尚未发布
## [0.2.2-rc.5] — 2026-12-08（vc188：统计药丸与弹层交回官方 —— R1 开关式）
vc=188
### 需求（主人 #43）
底部栏改回官方前端、弹窗改回官方并与 dsh-Go 一致（图标补齐）；接受溢出省略号 + tooltip。
### 改动（`MP_STATS_ORIGINAL = true`）
- `mpBindStatsTrigger` 直接 return ⇒ 不再 `preventDefault/stopPropagation` 劫持药丸点击，
  官方 `DialogPill` 的 `onClick={setOpen}` 恢复生效（portal 弹层 / Escape / 外点 / 再点关闭）。
- `processStatsLine` 直接 return ⇒ 药丸文案回到官方原样：
  `{turns} 轮 {steps} 步 · {tps} tok/s`、`{total} tok · 缓存命中 {percent}%`；
  tok/s 回到常驻；不再降档；顺带断掉「写 DOM → MutationObserver → 再写」的死循环路径。
- 自绘 `.mp-stats-*` 弹层成为不可达分支（代码与 CSS 保留，开关一支即回旧行为）。
- **保留** `nowrap + ellipsis + flex-wrap:nowrap` 三条窄屏约束（撤掉就会回到「两行/裁切」旧 bug），
  效果即：一行显示，超宽打省略号，官方 `onlyWhenClipped` 在被截断时浮出全文 tooltip。
### 结果对照（以 dsh-Go 为基准）
```text
弹层标题      左图标 + 文案，右侧 titleValue（44,378 tok / 3 轮 6 步）
弹层正文      <dl> 四行：Token 用量 = 缓存命中% / 未缓存输入 / 缓存读取 /（缓存写入）/ 输出
              会话统计        = 模型用时 / 工具调用用时 / 首 token 平均（TTFT） / 输出速度（TPS）
              （无「总量」行、无「轮 / 步」行——两者在标题右侧）
数据来源      官方 projection（不再 fetch /__dsh_android_mobile/projection + 正则抠数字）
```
### 发布
- 本包已作为正式 Release `v0.2.2-rc.5` 的资产发布：versionName 保持 **0.2.2-rc.5**、
  versionCode **188**；`dsh-android-0.2.2-rc.5-arm64.apk` 173,252,586 B，
  sha256 `5ece5d4b4aaa9d60947d805943bad97846076345f7a0e60b6f58841efbc1c0c6`。
- 过渡用的 `v0.2.2-rc.5-vc188` prerelease 已删除（内容并入正式位）。
### 判据（装机后自证）
药丸文案含 tok / tok/s / 「缓存命中」四字；`.mp-stats-card` 计数 0；出现 `role=dialog` 且
标题区有 svg、正文是 dl；Escape / 外点 / 再点均关闭；`_verify_vc186.sh` 六项仍全绿。
## [0.2.2-rc.5] — 2026-12-07（vc187：把 vc186 合回 main —— P3 进入发行线）
vc=187
### 内容
vc187 的**代码树与 vc186 逐字节等价**，唯一目的是把发行线从 `main`（停在 vc157）拉回主干：
`main` 直接接上 vc158 → vc186 的整条链（25 个文件、+2087/−1440），此后所有版本都从 main 出。
### 相对 vc157 的功能累积（摘要）
- **AI 浏览器面板化（P3 混合）**：工具 `open/read/click/type/screenshot/tabs/…` 全部走
  `aiBrowserEnsurePane()`，落在右侧栏「AI 浏览器」tab；首次调用自动展开侧栏，
  用户收起后不再强行弹出，WebView 在屏外继续渲染（后台可读可截图）；启动页入口仍全屏。
- `aiBrowserDetachNow`（同帧 GONE + 清矩形）· `paneActive()` 用挂载标志 + 信任窗 ·
  前端座位拆分 / 静默防抖 / 等 tab 栏就绪再显示 · install 阶段顶层 open-pane 监听。
- README 新增「AI 浏览器：模型上网走右侧栏面板」一节（P3 行为表 + 日志对照 + I17~I19）。
### 文档
- plan §28（含追补终验 23:07–23:09 与 `_verify_vc186.sh`）、report §34/§35、progress §4.50。
### 验证
真机 versionCode=186/187 同一份树：C 启动页 `embedded=false`；①面板未开自动展开；
②面板已开 `onScreen=true`；③收起后 `onScreen=false` 且侧栏保持收起；④屏外截图落盘；
⑤屏外 `read` 取回 title/正文。六项全绿。
## [0.2.2-rc.5] — 2026-12-07（vc186：顶层 open-pane 监听 —— 修 vc185「请前端打开 tab」没人接）
vc=186
### 现象（vc185 真机，22:23:53）
```text
面板未开时投 browser open：
  工具请求面板：当前未挂载，请前端打开 tab
  已请求前端打开侧栏「AI 浏览器」tab
之后**什么都没有**（没有 layout、没有显示、侧栏也没展开）
```
### 根因
前端把 `dsh:browser-open-pane` 的监听写在**组件 effect** 里 —— 而组件只在
「该 tab 已挂载」时存在；面板没开时组件根本没挂载 ⇒ 事件没有听众 ⇒ 死锁。
### 修法
在插件 `install(ctx)` 阶段（组件挂载前）就注册顶层监听：
```js
ctx.inject(["sidebarRight"], (scope) => {
  const onOpenPaneTop = () => { try { scope.sidebarRight.openTab(TAB_KIND); } catch (e) { console.warn(e); } };
  window.addEventListener("dsh:browser-open-pane", onOpenPaneTop);
  scope.effect(() => () => window.removeEventListener("dsh:browser-open-pane", onOpenPaneTop), "open-pane listener");
});
```
组件内的监听保留为二道保险。
## [0.2.2-rc.5] — 2026-12-07（vc185：工具改为「面板模式 + P3 混合策略」—— 不再抢全屏）
vc=185
### 需求（主人 #38）
模型在 DSH 里调 browser 工具打开网页时，应该出现在**右侧栏面板的「AI 浏览器」**里，
而不是全屏盖住界面；上网查询是「后台」在面板里的浏览器中进行。语义定为 **P3**：
首次自动弹出面板（看得见），之后用户收起面板就不再强行弹，只在屏外后台操作。
### 官方能力查证（deepseek-harness-dsh-v0.2.2-rc.5）
```text
docs/subsystems/sidebar-right.zh.md
  · 导航控制器：openResource(address) / openTab(kind, options?)
  · 「用户看不见的内容不算打开，所以折叠的列会在同一步展开」
  · 同一 (kind, address) 已显示时**聚焦**已有 tab，否则新开
  · slot 正文可从 useTabInfo().tab.actions 拿到 openTab / openResource / close
  · useTabInfo().sidebar 含 expanded / fullscreen
packages/client/ui-sidebar-right/src/client/contract/slots.ts:179  openTab<K>(kind, options?)
packages/client/ui-sidebar-right/src/client/service.ts:390        服务层 openTab 实现
⇒ 「程序化打开侧栏 tab」是真的存在，且会展开侧栏 —— P3 可落地
```
### 实现
- **前端**（browser-pane）
  - 监听新事件 `dsh:browser-open-pane` → 调 `tabInfo.tab.actions.openTab(TAB_KIND, {revealIfOpened:true})`
  - `rectPayload` 增加 `expanded`（读 `tabInfo.sidebar.expanded`）
  - cleanup 移除该监听
- **原生**
  - `PageBridge` + `StatusBridge` + `SystemPageBridge(@JavascriptInterface)` + `GeckoWebHost` 白名单
    新增 `aiBrowserEnsurePane()`（四层齐备，见不变量 I11）
  - 工具路径 `BrowserBridge.browserOrNull()` → 改调 `aiBrowserEnsurePane()`
    （原来调 `openAiBrowserFullscreen`，那就是抢全屏的源头）
  - `aiBrowserEnsurePane()`：面板已挂载 → 复用同一块 WebView（收起时保持 VISIBLE 在屏外渲染）；
    未挂载 → `notifyBrowserOpenPane()` 让前端 openTab
  - `aiBrowserLayout()`：**屏外矩形不再当收起**（vc184 那套撤销），改为记录 `paneOnScreen=false`
    —— 这正是「后台」：WebView 继续渲染，AI 能 read/screenshot，用户看不见
- **不变**：启动页「AI 浏览器」入口仍全屏（主人主动点，要的就是全屏）
## [0.2.2-rc.5] — 2026-12-07（vc184：屏幕外矩形视为「面板已收起」）
vc=184
### 真机复现（vc183，21:02）
```text
B① 面板开着 → browser open → AI 浏览器已打开: embedded=true     ✅ 修好了
B② 点「收起右侧边栏」→ browser open：
    AI 浏览器已打开: embedded=true
    AI 浏览器嵌入右侧栏面板: 1280x2495 @ (1280,275)              ← x = 屏宽，浏览器被摆到屏幕外
⇒ 官方侧栏「收起」不是卸载，而是 translateX 把 DOM 移出画面，矩形仍在持续上报。
   embedded 还是 true ⇒ 工具不清矩形 ⇒ 浏览器跟着矩形跑到屏幕外，用户「看不见浏览器」。
```
### 修法
```kotlin
// aiBrowserLayout()：左边缘超过半屏 = 面板已滑出屏幕，按收起处理，不应用该矩形
val rootW = binding.root.width
if (rootW > 0 && left > (rootW * 0.5f).toInt()) {
    paneShowScheduled = false; paneAttached = false
    browserPaneHandler.removeCallbacks(browserPaneShow)
    browserPaneDetach.run()       // GONE + clearEmbedRect
    return@runOnUiThread
}
// paneActive()：嵌入式时还要求矩形在屏内
val v = aiBrowser ?: return false
if (!v.isEmbedded()) return paneAttached
val w = binding.root.width
return w <= 0 || lastPaneLeftPx < (w * 0.5f).toInt()
```
### 预期
- 侧栏收起后模型调工具 → `embedded=false`（全屏，用户看得见）
- 侧栏开着 → `embedded=true`（仍在面板里，不抢全屏）
## [0.2.2-rc.5] — 2026-12-07（vc183：paneActive 改用 AiBrowserView.isEmbedded() —— 时间窗方案全部作废）
vc=183
### 真机数据（两次翻车，全部记录）
```text
vc180（800ms layout 窗）：面板开着 26s 后投 browser open → embedded=false ❌
vc181（paneAttached + 5s 信任窗）：面板开着 15s 后投 browser open → embedded=false ❌
原因统一：前端**矩形不变就不上报**，面板只要静置超过窗口就被判成"不在"
```
### 修法（不再用任何时间窗）
```kotlin
private fun paneActive(): Boolean =
    (aiBrowser?.isEmbedded() == true) || paneAttached
```
- `embedded` 由 `applyEmbedRect()`（置 true）/ `clearEmbedRect()`（置 false）直接维护，
  **跟时间无关**：面板开着就是 true，面板收起（前端会发 detachNow → clearEmbedRect）才是 false。
- `paneAttached` 保留为或运算补充（覆盖"面板刚挂载、还没 applyEmbedRect"的瞬间）。
- 删掉 `paneAttachTrustMs`，彻底不再用「最近有没有 layout」判断面板存亡。
## [0.2.2-rc.5] — 2026-12-07（vc182：修 startLoop 的 rAF 残值 —— 面板卡在「正在打开浏览器…」）
vc=182
### 现象（vc181 真机，20:06）
```text
侧栏 AI 浏览器 tab 已打开，界面一直显示「正在打开浏览器…」，
logcat 里**一条桥日志都没有**（既没有 aiBrowserLayout，也没有 detach）。
```
### 根因（前端）
```js
const startLoop = () => {
  if (raf) return;                                 // ← 残值挡路
  raf = window.requestAnimationFrame(tick);
};
// cleanup 里只 cancelAnimationFrame(raf)，**没有 raf = 0**
```
- 走「`already = aiBrowserState()==="visible"`」这条路径（浏览器已经 visible，
  例如刚被工具打开过、或切回 tab）时：`startLoop()` 因 `raf` 仍是上次的句柄而直接 return
  ⇒ 循环永远不启动 ⇒ 没有 `aiBrowserLayout` ⇒ 原生不知道矩形 ⇒ 面板空着。
- A 组四轮测试每次都点 ✕（→ detach → visible=false → 走 else 分支的 rAF），
  正好绕开了这条路径，所以之前没暴露。
### 修法
```js
const startLoop = () => {
  if (raf) window.cancelAnimationFrame(raf);       // 先取消旧的
  raf = window.requestAnimationFrame(tick);        // 再起新的
};
// cleanup：
if (raf) window.cancelAnimationFrame(raf);
raf = 0;                                           // 必须清零
// already 分支：先同步推一次矩形，不依赖 rAF 首帧
if (already) { liveRef.current = true; setPhase("live"); push(); startLoop(); }
```
## [0.2.2-rc.5] — 2026-12-07（vc181：paneActive 改用显式挂载标志 —— 修「面板开着工具仍抢全屏」）
vc=181
### 真机实测复现（vc180，19:26:52）
```text
面板里开着 AI 浏览器（已显示），投 {"id":3001,"action":"open","url":"https://example.com"}
→ browser-result ok:true
→ 日志：AI 浏览器已打开: embedded=false insetTop=152      ← 又被 clearEmbedRect 拽成全屏
        AI 浏览器嵌入右侧栏面板: 1280x2495 @ (0,427) visible=true
```
- **根因**：`paneActive()` 判据是「最近 800ms 内有 layout」。vc174 起前端**矩形没变就不上报**，
  面板稳定一会儿就静默 >800ms ⇒ 误判「面板不在」⇒ `openAiBrowserFullscreen` 清矩形 ⇒ 抢全屏。
- **修法**：改用**显式挂载标志**
  - `aiBrowserLayout` → `paneAttached = true`
  - `browserPaneDetach`（所有收起路径）→ `paneAttached = false`
  - `paneActive() = paneAttached && (now - lastPaneLayoutAt) < paneAttachTrustMs(5000)`
    （信任窗兜底：万一前端漏发 detach，5s 后标志自动失效，不会永久误判）
### 真机已证（同批验证）
```text
A. 四轮「开 → 点 tab ✕」：每轮都只有
   一条「等 tab 栏就绪后显示」+ 一条「已收起（GONE + 清面板矩形）」，无「待收起」、无重复 layout
```
## [0.2.2-rc.5] — 2026-12-07（vc180：browserPaneDetach 复位 paneShowScheduled —— 关闭后再开不会「永远不显示」）
vc=180
### 修复（vc179 代码体检发现的隐患）
- `openAiBrowserInPane()` 里排兜底显示的条件是 `!paneShowScheduled`；
  而 `browserPaneDetach`（收起）**没有复位**这个标志。
  ⇒ 只要收起过一次，兜底路径就永久失效；万一某次面板没上报矩形（面板异常/慢帧），
    浏览器会**再也不出现**（点了没反应，且没有任何日志提示）。
- 修法：`browserPaneDetach` 末尾 `paneShowScheduled = false`（与 `aiBrowserDetachNow`
  里已有的复位保持一致）。
### 体检结论（vc179 代码状态）
```text
aiBrowserDetachNow 四处齐备：PageBridge(声明) / StatusBridge(实现)
                            / SystemPageBridge(@JavascriptInterface) / GeckoWebHost(白名单)
括号              MainActivity 605/605 · SystemWebHost 70/70 · GeckoWebHost 137/137 · PageBridge 16/16
前端 client.js    两处 detach 调用均优先 aiBrowserDetachNow（node --check PASS）
残留 sed 临时文件  无
```
## [0.2.2-rc.5] — 2026-12-07（vc179：把 aiBrowserDetachNow 真正暴露给 JS —— vc176~178 一直接不到）
vc=179
### 修复（vc176 白改了：JS 根本看不到那个方法）
- **真因**：`@JavascriptInterface` 只认**带注解的那个类**里的方法。
  WebView 侧暴露给页面的是 `SystemWebHost.SystemPageBridge`（`impl = PageBridge` 的转发壳），
  vc176 只把方法加到了 `PageBridge` 接口与 `StatusBridge` 实现里 ——
  `SystemPageBridge` 没有对应方法 ⇒ 页面里 `window.DSHAndroid.aiBrowserDetachNow` 是 **undefined**
  ⇒ 前端 `typeof === "function"` 判断为假 ⇒ 静默回退旧 `aiBrowserDetach`（静默窗口）
  ⇒ ①⑤ 的「延迟 3~5 秒」一直存在（vc178 真机日志证明：走的是「待收起（静默窗口…）」那条）。
- **修法**：
  - `app/src/system/.../SystemWebHost.kt`：`SystemPageBridge` 增加
    ```kotlin
    @android.webkit.JavascriptInterface
    fun aiBrowserDetachNow() = impl.aiBrowserDetachNow()
    ```
  - `app/src/gecko/.../GeckoWebHost.kt`：白名单补 `"aiBrowserDetachNow" -> b.aiBrowserDetachNow()`
    （两份白名单必须逐条对齐，漏一条就是「点了没反应」）。
  - 收起日志改成中性文案 `AI 浏览器已收起（GONE + 清面板矩形）`，不再写「静默 800ms 后生效」（容易误读）。
### 回顾
- vc178 的「矩形稳定后再显示」已实测生效（`visible=false` → 200ms 后一条 `等 tab 栏就绪后显示`），保留。
- vc179 之后 ①（点 tab ✕ 立刻消失）与 ⑤（切 tab 立刻让位）才真正由 `aiBrowserDetachNow` 保证。
## [0.2.2-rc.5] — 2026-12-07（vc178：面板路径「矩形稳定后再显示」—— 彻底消掉 ③④ 的全屏闪）
vc=178
### 决定性取证（vc177 真机，18:30:46）
```text
AI 浏览器嵌入右侧栏面板: 1280x2495 @ (3,275)   ← 面板滑入动画第 1 帧，几乎整屏
                         @ (22,275) @ (42,275) @ (71,275) @ (110,275)
                         @ (159,275) @ (224,275) @ (302,275) @ (393,275)
                         @ (490,275) @ (584,275) @ (675,427)     ← 稳定下来的真实位置
每一行都是 visible=true
```
⇒ 主人说的「全屏 → 秒恢复正常大小」= **浏览器跟着面板滑入动画一路移动**：
  动画起点 x=3 时它几乎铺满整屏，终点 x=675 才缩到面板里。
  「等 tab 栏」不是主因；**动画期间的每一帧都被我们画出来了**才是主因。

### 修复
- 新增 `openAiBrowserInPane()`：面板路径**只加载 + 通知，不在这里显示**。
  `StatusBridge.openAiBrowser()` 改调它（启动页 / 模型工具仍走 `openAiBrowser*` 全屏语义）。
- `aiBrowserLayout`：每收到一条矩形就**重置**显示计时器（`paneShowDelayMs = 200ms`）——
  动画期间计时器被不断推后，动画停下来的那一帧之后再等 200ms 才 VISIBLE。
- 兜底 `paneShowFallbackMs = 800ms`：万一一条矩形都没来（面板异常），也会显示一次。
- 预期日志：`AI 浏览器（面板路径）已就绪，等矩形稳定后显示` → 一串 `visible=false` 的矩形
  → `AI 浏览器嵌入右侧栏面板（等 tab 栏就绪后显示）` 一条即出画面。
## [0.2.2-rc.5] — 2026-12-07（vc177：openAiBrowser 不再绕过延迟显示 —— 补 vc176 的漏）
vc=177
### 修复（vc176 真机实测暴露的漏点）
- **现象（vc176 真机日志 12:33:14）**：
  ```text
  14.428 嵌入右侧栏面板: 1280x2495 @ (0,275) visible=false   ← 首帧按新逻辑没显示
  14.431 已打开（openAiBrowser 里 view.visibility = VISIBLE）  ← 3ms 后又被显示
  14.444 嵌入右侧栏面板: … visible=true
  ```
  延迟显示被 `openAiBrowser()` 里那句 `visibility = VISIBLE` 绕过了 ⇒ ③④ 的
  「全屏闪一下再恢复正常大小」仍在。
- **修法**：`openAiBrowser()` 里也判 `paneActive()`：
  - 面板不活跃（启动页 / 工具）→ 照旧立刻 VISIBLE（语义不回退）；
  - 面板活跃 → 不在这里显示，交给 `aiBrowserLayout` 的延迟显示（`paneShowDelayMs`）。
- 预期日志顺序：
  ```text
  … visible=false  →（220ms 后）AI 浏览器嵌入右侧栏面板（等 tab 栏就绪后显示）
  ```
  且不再出现 `已打开` 之后立刻 `visible=true`。
## [0.2.2-rc.5] — 2026-12-07（vc176：真卸载立刻收起 + 首帧等 tab 栏就绪，修 ①③④⑤）
vc=176
### 修复（主人 #34 报的五条现象）
- **① 点面板 tab 的 ✕：面板秒关、浏览器 1.8s 后才消失（中间露出消息标题）**
  root cause：vc173 的「静默窗口」把**真卸载**也一起延后了。
  修法：`PageBridge` 新增 `aiBrowserDetachNow()`（同一帧 GONE + clearEmbedRect），
  `StatusBridge` 实现它；前端 cleanup 与「量不出矩形」两处都改成优先调
  `aiBrowserDetachNow()`，老 APK 自动回退 `aiBrowserDetach()`。
- **⑤ 切到其他 tab：标题秒切，AI 浏览器内容 0.8s 后才让位（挡住新 tab）**
  同 ① —— 前端 cleanup 走 Now 后立刻消失。
- **③④ 打开 / 切回 AI 浏览器：先「全屏」一帧再恢复正常大小**
  取证（vc175 真机）：面板矩形是 `1280x2495 @ (0,275)`（手机侧栏=全宽抽屉，
  `←` 在 `x=13`），**尺寸本来就该是全宽**。闪的不是尺寸，而是「面板自己的 tab 栏
  （152~275 那行『AI 浏览器 ✕』）渲染得比 layout 上报晚」—— 浏览器先顶到状态栏、
  看起来像全屏，tab 栏画出来后才「恢复」。
  修法：`aiBrowserLayout` 收到矩形后**不再立刻 VISIBLE**，改为
  `postDelayed(paneShowDelayMs=220ms)` 再显示（`paneShowScheduled` 保证计时器不被连续上报重置）。
  日志新增 `visible=true/false`，便于取证。
- **② 浏览器自己的 ✕：本来就正常**（`closeAiBrowser` 同步 GONE），不变。
### 其它
- `paneQuietMs` 1800 → **800**（有 `aiBrowserDetachNow` 之后，静默窗口只剩兼容用途）。
- `aiBrowserDetachNow()` 会同时取消挂起的 `browserPaneShow`，避免「刚收起又被延迟显示」。
## [0.2.2-rc.5] — 2026-12-07（vc175：面板活跃时工具不再抢全屏）
vc=175
### 修复（工具 ↔ 面板 互抢，真机联调抓到）
- **联调复现（vc174）**：面板里开着 AI 浏览器（embedded=true），往 browser 信箱投一条
  `{"id":1001,"action":"open","url":"https://example.com"}` —
  ```text
  03:23:20.697 DSH: AI 浏览器已打开: embedded=false insetTop=152
  03:23:21.384 AiBrowser: 让位应用: top=152 bottom=0 embedded=false
  03:23:21.682 AiBrowser: 让位应用: top=152 bottom=0 embedded=false
  ```
  工具走 `openAiBrowserFullscreen()` → `clearEmbedRect()` 把面板矩形清成全屏 ⇒
  浏览器被拽出面板（用户正在看的那一屏被打断），随后前端每帧 layout 又把它拉回，
  中间那一帧就是闪。
- **修法**：`openAiBrowserFullscreen()` 只在**面板不活跃**时才清矩形。
  - 新增 `paneActive()`：`now - lastPaneLayoutAt < paneQuietMs`（复用 vc173 的静默窗口，
    不维护第二份真相）。
  - 面板 live（每帧都有 layout）⇒ `paneActive()=true` ⇒ **不清**，工具在面板里操作同一块 WebView。
  - 面板收起后静默 >1800ms ⇒ `paneActive()=false` ⇒ 清矩形 ⇒ 全屏（工具/启动页语义保留）。
  - 启动页冷启动时 `lastPaneLayoutAt=0` ⇒ `paneActive()=false` ⇒ 照旧全屏。
## [0.2.2-rc.5] — 2026-12-07（vc174：browser-pane 的 chip 与正文拆开 —— 从根上消掉 detach 互打）
vc=174
### 修复（前端根因，原生只是兜底）
- **根因**：`dsh-android-browser-pane` 里 `BrowserPane` 一个组件同时服务两个座位 ——
  标题栏 chip 与正文。它内部在跑完**全部 hooks** 之后才 `if (isTitleChip) return span`，
  所以 **chip 实例同样执行了整个 useEffect**：`openAiBrowser()` + 每帧
  `aiBrowserLayout()`，卸载时还 `aiBrowserDetach()`。chip 每次重渲染（切 tab、
  标题变化、React 重挂）都和正文实例互打 ⇒ 浏览器「闪一下没了又回来」。
- **修法**：新增 `BrowserPaneSeat` 包装组件，在**外层**先判 chip：
  - chip → 只渲染 `<span>AI 浏览器</span>`，**不挂载** `BrowserPane`（零 hook、零桥调用）；
  - 正文 → 才挂载 `BrowserPane`（有状态的那一半）。
  - slot 注册从 `BrowserPane` 改为 `BrowserPaneSeat`。
  - 原组件内的 `isTitleChip` 分支保留（永不命中，作为二道防线）。
- 结果：面板打开后不再出现「layout → detach → layout」循环，原生 vc173 的
  1800ms 静默窗口不会被触发 ⇒ 不闪，且收起时能正常隐藏。
### 资产一致性
- 改了源码目录 `mobile-ui-plugin/dsh-android-browser-pane/lib/client.js` 后，
  跑 `tools/build-plugin-assets.sh` 重打 `app/src/main/assets/browser-pane.zip`；
  校验：zip 内 `lib/client.js` 与源码 sha256 逐字节一致（c69fdab6…，19460 B）。
## [0.2.2-rc.5] — 2026-12-07（vc173：detach 改「静默窗口」判据 —— vc172 的 350ms 防抖盖不住持续循环）
vc=173
### 修复（vc172 真机实测不足，继续收敛）
- **vc172 实测数据**（面板挂载循环，日志时间戳）：
  ```text
  17.363 layout → 已打开
  18.958 待收起（350ms 防抖）            ← detach 到达
  19.307 已随面板收起（防抖后生效）      ← 350ms 内没有新 layout ⇒ 照样隐藏
  20.476 layout → 已打开                  ← 1.17s 后才回来 ⇒ 中间黑掉一次
  21.620 待收起 → 21.970 收起 → 22.195 又 layout
  ```
  相邻 layout 间隔在 **0.3~1.6s 震荡**（不是固定周期），固定 350ms 窗口抓不住。
- **vc173 修法：按「静默时长」算等待**——
  - 新增 `lastPaneLayoutAt`（uptimeMillis），`aiBrowserLayout()` 每次到达即刷新。
  - `aiBrowserDetach()` 不再用固定延迟，而是
    `wait = max(0, paneQuietMs - (now - lastPaneLayoutAt))`，`paneQuietMs = 1800ms`。
  - 循环期间永远有 layout 刷新时间戳 ⇒ 等待被反复推后 ⇒ **不隐藏**；
    面板真收起后静默 1800ms 才 `GONE`。
  - 日志：`AI 浏览器待收起（静默窗口 1800ms，已静默 Xms，等待 Yms）` /
    `AI 浏览器已随面板收起（静默 1800ms 后生效）`。
- 常量放成实例字段 `paneQuietMs`（MainActivity 已有 `internal companion object`，
  Kotlin 不允许第二个 companion，故不新增 companion）。
## [0.2.2-rc.5] — 2026-12-07（vc172：面板 detach 加 350ms 防抖 —— 压掉「全屏化→迅速回归」的闪烁）
vc=172
### 修复（真机回归②的剩余成分）
- **现象**：右侧栏面板点「AI 浏览器」→ 浏览器全屏铺开后 0.7~1.1s 突然消失/缩回（主人描述「全屏化，迅速回归正常」）。
- **根因**（vc165 对照实验已证，两版一致）：browser-pane 的 `useEffect` 存在
  「挂载 → cleanup → 再挂载」抖动；cleanup 调 `aiBrowserDetach()`，旧实现**立刻**
  `visibility = GONE` + `clearEmbedRect()`，屏幕上的浏览器当场消失，下一帧又 layout 回来。
  而「全屏」观感来自面板本身是全屏抽屉（上报矩形 1280x2495 @ (0,275)）。
- **修法**：`aiBrowserDetach()` 改为**防抖排队**——
  - 新增 `browserPaneHandler` + `browserPaneDetach`（Runnable：GONE + clearEmbedRect）。
  - detach 只 `postDelayed(350ms)`；期间 `aiBrowserLayout()` 一旦到达就
    `removeCallbacks` 取消这次隐藏（面板还活着，不该藏）。
  - 面板**真正**收起时才在 350ms 后生效。
  - `onDestroy()` 清 `browserPaneHandler`（避免销毁后对着已拆视图 GONE）。
- 日志：`AI 浏览器待收起（350ms 防抖，等面板复报矩形）` / `AI 浏览器已随面板收起（防抖后生效）`。
### 保留
- vc171 的入口拆分（`openAiBrowser` 不清矩形 / `openAiBrowserFullscreen` 供启动页与模型工具）。
### 记录（不在本轮范围）
- 引擎侧 `DeepseekProvider` 会把整段请求体（含思考与工具参数）写进 logcat，属引擎产物
  （不在 APK 源码内），待单独评估降级或截断。
## [0.2.2-rc.5] — 2026-12-07（vc171：侧栏面板打开 AI 浏览器不再闪全屏 —— 拆分全屏入口）
vc=171
### 修复（真机回归：面板点「AI 浏览器」会全屏闪一下再缩回）
- **根因**：vc167 起 `openAiBrowser()` 无条件调 `clearEmbedRect()`。
  而官方侧栏面板的打开顺序是「① `aiBrowserLayout(rect)` 先摆到面板 → ② 再调
  `openAiBrowser()` 加载首页」（browser-pane/lib/client.js 注释原话：顺序不能反，
  反过来会闪一帧全屏）。② 里清矩形 = 把① 刚摆好的面板矩形清成 MATCH_PARENT
  ⇒ 用户看到「全屏闪一下再迅速缩回面板」。vc165 不闪正因为那版不碰矩形。
- **修法**：把「全屏」从 `openAiBrowser()` 的默认副作用变成**调用方的显式选择**。
  - `openAiBrowser(url)`：删掉 `clearEmbedRect()`，**沿用当前布局**（面板路径用它）。
  - 新增 `openAiBrowserFullscreen(url)`：先 `clearEmbedRect()` 再调 `openAiBrowser()`。
  - 调用点：启动页入口（912）与模型 `browser` 工具（4440）→ Fullscreen；
    前端面板桥（2189）→ **保持** `openAiBrowser()`。
  - `AiBrowserView` 新增 `isEmbedded()`，日志改为
    `AI 浏览器已打开: embedded=… insetTop=…`，方便一眼区分两条路径。
### 非缺陷（主人已确认，不做改动）
- vc170 真机上的「全屏浏览器被拽到面板位置」与「8 秒后已关闭」
  均为人为操作（手动开面板 / 点✕ / DSH 缩成小窗后点击），**不属于缺陷**。
## [0.2.2-rc.5] — 2026-12-07（vc170：启动页「AI 浏览器」改为**立刻直开**，撤销 vc169 的 pending 机制）
vc=170
### 修正（按主人要求重做入口语义）
- **撤销 vc169**：删掉 `pendingBrowserOpen` 字段、入口的「记账 + 就绪后自动打开」、
  `hideOverlay()` 里的 pending 放行点、`showOverlay(isError)` 里的撤销块。
- **新语义：点一下立刻进浏览器**。启动页入口改为直接 `openAiBrowser()`，
  不再 `hideOverlay()`、不再等 `webViewPainted`——`AiBrowserView` 是挂在 root 上的
  独立 WebView，自己就能上网/登录，**不依赖 DSH 页面是否就绪**。
- **`openAiBrowser()` 新增 `view.elevation = 100f`**：把浏览器抬到启动层之上。
  FrameLayout 的绘制顺序按 elevation 排，不抬的话浏览器仍会被带 elevation 的启动层盖住
  ——这正是当初「必须先收遮罩再开浏览器」的绕路根源。
- 结果：启动层留在底下照旧走自己的首帧/兜底与淡出；返回键只是 `closeAiBrowser()`（GONE），
  露出底下（启动层或已渲染的 DSH 界面），**任何时刻都不会黑屏**。
### 保留（不回退，都是修对的部分）
- AiBrowserView 的系统栏 inset 让位；openAiBrowser 的 clearEmbedRect；
  hideOverlay 的 webViewPainted 守卫；启动底图；错误态点击改为看日志。

## [0.2.2-rc.5] — 2026-12-06（vc169：启动页「AI 浏览器」改到唯一放行点 —— 覆盖兜底超时路径）
vc=169
### 修复
- **启动页点「AI 浏览器」仍然进不去（vc168 的残余漏洞）**：
  vc168 把 `pendingBrowserOpen` 的执行只挂在 `awaitWebViewPainted` 的 **done（真首帧）** 分支里；
  而本机内核**常走兜底超时**那条路（`paintTimeoutRunnable` 到点直接置 `webViewPainted=true`
  并 `hideOverlay()`，**不走 dos**）⇒ 那条路径下 pending 永远不执行 ⇒ 点了没反应。
  修法：把 pending 的执行收口到 **`hideOverlay()` 的成功出口**（遮罩能收 = 页面能画 = 可开浏览器），
  真首帧与兜底超时两条路全覆盖；同时删掉 done() 里的旧挂点，避免双开。
- 新增观测日志：`启动页点击「AI 浏览器」: webViewPainted=… pending=…` 与
  `启动层收起：执行「就绪后自动打开浏览器」`。

## [0.2.2-rc.5] — 2026-12-06（vc168：启动页「AI 浏览器」真正可用 —— 去掉 8s 超时撤销）
vc=168
### 修复
- **启动页「AI 浏览器」按钮点了没反应（vc167 回归）**：
  vc167 用 `postDelayed(8_000)` 撤销 `pendingBrowserOpen`，而本机冷启动 `gui` 段实测 **30.5 秒**
  （BootTimeline: app 476ms / nodeExec 17.8s / gui 10.2s），8 秒时首帧还没到 ⇒ pending 已被清掉 ⇒
  首帧到达时无事可做。改为**不按时间撤销**，只在进入错误态（`showOverlay(isError=true)`）时清 pending。
- 新增两条观测日志：`首帧到达：执行「就绪后自动打开浏览器」`、`撤销待打开的 AI 浏览器（已进入错误态）`。

## [0.2.2-rc.5] — 2026-12-06（vc167：AI 浏览器全屏入口清矩形 + 启动页按钮改为「就绪后自动打开」）
vc=167
### 修复
- **`openAiBrowser()` 先 `clearEmbedRect()`**：这是**真 bug** —— 全屏入口原先不清侧栏面板矩形，
  从面板模式切过来（或模型调 browser 工具时）浏览器会以**面板尺寸**出现在旧面板位置，
  真机表现就是「点了没反应 / 浏览器没打开」。
- **启动页「AI 浏览器」按钮改为「记账 + 就绪后自动打开」**：
  未首帧时不再只是 Toast 拒绝（用户会觉得按钮坏了），而是置 `pendingBrowserOpen`，
  真首帧到达后在 `overlayHandler.post` 里 `hideOverlay() + openAiBrowser()`；
  8 秒仍未就绪则撤销并提示重试。既不黑屏，也不会「点了没反应」。
- **取证日志**（`AiBrowserView`，tag=`AiBrowser`）：
  `系统栏 inset 到达: top=… bottom=… embedded=…` 与 `让位应用: top=… bottom=… embedded=…`，
  用来在真机上直接判定 inset 是否生效（不必再靠截图量坐标）。

## [0.2.2-rc.5] — 2026-12-06（vc166：启动层黑屏三连修 + AI 浏览器系统栏让位）
vc=166
### 修正
- **AI 浏览器全屏打开时与状态栏重叠**：窗口是 edge-to-edge（`decorFitsSystemWindows=false`），
  而 insets 只喂给 `webContainer`。`AiBrowserView` 现自己接 `systemBars + displayCutout` inset
  （`setSystemBarInsets`），顶栏 / 进度条 / 页面 / 标签条统一走 `applyInsetsToChrome()`。
  嵌入侧栏面板时 inset **自动归零**（面板矩形已在状态栏之下，不再叠一层空白）。
- **启动页「AI 浏览器」→ 返回黑屏**：入口加闸门 —— `webViewPainted` 为假时直接 Toast 拒绝，
  不再「先 hideOverlay 再开浏览器」。
- **启动页错误态点一下/滑一下 → 黑屏**：错误态遮罩的点击行为从 `hideOverlay()`
  改为 `openLogViewer("overlay")`（看得到失败原因，屏幕不会变黑洞）。
- **`hideOverlay()` 新增不变量守卫**：`webViewPainted` 为假时拒绝丢弃启动层。
  判据必须是 `webViewPainted`（真首帧 **或** 1.5s 兜底超时都会置 true），
  **不能**用 `firstFrameReallyArrived`（慢帧机型上永远 false，会把启动页锁死）。
- **可诊断性兜底**：未首帧期间给 `webContainer` 铺 `boot_background` 底图，
  真首帧到达时无条件清理 —— 万一还有未料到的路径把遮罩丢掉，用户看到的是启动视觉而不是纯黑。

## [0.2.2-rc.5] — 2026-12-06（vc165：隐藏 presented 块里的「桌面不可用」提示）
vc=165
### 修正
- **隐藏** presented 工具块说明层里的噪音提示：
  「此主机没有可用的桌面，无法使用外部程序打开文件或文件夹；文件仍可在侧边栏预览」。
  该句不在本插件 / 不在 APK 的 mobile-ui.zip / 不在设备 `.dsh` / 也不在
  `@deepseek-ai/dsh-tool-present` 的 lib 与 locale 中，由引擎 web 前端渲染时拼出，
  因此采用**渲染层按文本隐藏**：双核心片段（没有可用的桌面 + 侧边栏预览；英文 no desktop + sidebar）
  同时命中才隐藏，只藏最内层元素，`display:none !important` + `data-mp-notice="hidden"` 防重复。
  纯外观，异常静默；工具块结构、路径、文件卡、长按七项菜单全部不动。
- 新增 `mpInstallDesktopNoticeHider()`（首次立即跑 + `MutationObserver` + rAF 节流），
  `apply()` 末尾挂载一次。

## [0.2.2-rc.5] — 2026-12-06（vc164：⑦另存为落地 + Gecko 文件桥对齐）
vc=164
### 新增
- **⑦「另存为」**：`saveLocalFileAs` 真实现 —— `ACTION_CREATE_DOCUMENT`（SAF）拉起系统文件选择器，
  用户在回调里拿到可写 `content://` URI 后把工作区源文件写进去。不申请任何存储权限，
  不用 MediaStore；成功/失败/取消三条路径各有 Toast 与 `DSH/LocalFile` 日志。
  `localFileBridgeState()` 的 `saveAs` 字段由 `false` 变 `true`，前端自动解锁 ⑦。
- **Gecko flavor 文件桥对齐**：`pushSnapshot()` 新增 `localFile` 字段（能力探针同步读）；
  `content.js` 垫片补齐 6 个方法（`localFileBridgeState` / `saveLocalFile` / `saveLocalFileAs` /
  `openLocalFile` / `openLocalFileChooser` / `shareLocalFile`），与 system 版逐条对齐。
### 修正
- 前端 `normalize()` 的**占位项**也走 `patchAction` —— ⑦ 上游不返回（Android 上 `canSaveAs=false`），
  它一直是占位项；不挂行为的话桥再强也永远灰着。
- ⑦ 点击后给一条提示「请选择「另存为」位置」，不再静默。

## [0.2.2-rc.5] — 2026-12-06（vc163：文件菜单 ③④ 语义纠偏 + 分享桥）
vc=163
### 修正
- **③「分享」**（原「在文件夹显示」）：改为 `ACTION_SEND` 系统分享面板，直接对**工作区原文件**
  签 `content://` URI，**不再复制到 Download/DSH**。新增桥方法 `shareLocalFile(url,name)`，
  图标改为自注册 `contextMenu.icon` key `dsh-android.share`（纸飞机）。
- **④「用手机应用打开」**：改为 `ACTION_VIEW` + `createChooser`（系统「打开方式」面板），
  直接对工作区原文件签 URI，**不再复制到 Download/DSH**，也不走分享面板。
- `LocalFileBridge.openChooser` 与 `openFile` 同义（ACTION_VIEW）；`ACTION_SEND` 只留给 ③。
- 能力探针 `localFileBridgeState()` 新增 `"share"` 字段；前端按 `cap.share` 解锁 ③。
### 备注
- ⑥「下载」仍是唯一写盘动作：`/sdcard/Download/DSH`（MediaStore.Downloads）。
- ⑦「另存为」仍未实现（`saveLocalFileAs` 返回 false，保持灰）。

## [0.2.2-rc.5] — 2026-12-06（vc162：R2 本地桥 + R1 七项文件菜单）
vc=162
### 新增
- **本地文件桥**（`LocalFileBridge` + `PageBridge` 五个方法）：`localFileBridgeState` /
  `saveLocalFile` / `saveLocalFileAs` / `openLocalFile` / `openLocalFileChooser`。
  · `saveLocalFile`：`dsh-resource://file/<abs>` 或绝对路径 → `Download/DSH`（API 29+ 走 MediaStore.Downloads，免存储权限）
  · `openLocalFile` / `openLocalFileChooser`：FileProvider 签 `content://` → `ACTION_VIEW` / `ACTION_SEND` → `createChooser`
- **FileProvider 白名单** `res/xml/file_provider_paths.xml`：`cacheDir/shared-open/` + `/sdcard`（`external-path "."`）。
  少这条会重现 vc151 的 `SecurityException: … content://com.android.externalstorage.documents/…`
- **移动端 UI 1.1.0-245**：context-menu 合并层 —— 一个弹窗、恒 7 项、顺序固定、
  ④「用手机应用打开」替换上游「使用默认应用打开」、⑦「另存为」补齐（含图标）。
- **⋯ 弹层「对话 ⇄ 轨迹」硬保护**：`data-mp-item="view-switch"` 那一项永不可被 `mpTrimViewsMenu` 藏掉。

### 说明
- `saveLocalFileAs` 目前返回 `false`（⑦ 保持灰）：`ACTION_CREATE_DOCUMENT` 的结果回写待下一版。
- Gecko flavor 只接了动作型四个分支；`localFileBridgeState` 的快照推送与 `content.js` 垫片待补。
- 当前真机 flavor 是 system。

## [0.2.2-rc.5] — 2026-11-30（vc149 团队气泡误触发修复）
vc=149
修复右侧栏按钮误弹「智能体团队协作」提示的问题。
### 修复
- 气泡触发从「祖先文字模糊匹配」改为精确匹配说明按钮语义：
  仅 `aria-label/title` 同时含「关于」与「智能体团队协作」等本地化说明文案的按钮触发。
- 右侧栏、分栏、更多操作、上下文诊断、插件说明等按钮不再触发。
- 点击任意非团队说明控件立即关闭气泡；新增 popstate/hashchange/页面隐藏关闭。
- 保留主题自适应、× / 点外部 / Esc / 滚动关闭、锚定 i 按钮与视口夹取。

## [0.2.2-rc.5] — 2026-11-30（vc148 UI 主题修复）
vc=148
修复插件页右上角添加按钮与智能体团队提示气泡的主题/交互问题。
### 修复
- 「添加插件」双段按钮改为跟随浅色/深色表面色：浅灰底深字 / 深灰底浅字，
  hover 与分隔线同步；不再使用 primary 的黑白反转。
- 团队提示气泡改为主题自适应（浅色白底深字 / 深色深灰底浅字），
  支持点气泡外、点 ×、按 Esc、滚动/旋转屏幕关闭。
- 气泡从固定 bottom+110px 改为锚定 i 按钮，优先显示在下方，空间不足翻到上方，
  并夹在视口内，不再遮挡输入框。
- 旧 mobile-ui 硬编码气泡用 CSS 隐藏，避免双气泡；开关逻辑不变。
### 资产
- `app/src/main/assets/ui-fixes.js` VERSION 2；APK 资产门禁增加该文件。

## [0.2.2-rc.5] — 2026-11-30（vc147 代码审查修复）
vc=147
随包插件安装器的审查修复；versionName 仍为 0.2.2-rc.5。
### 修复
- 状态文件「有任何变化就落盘」：某个插件失败不再丢掉其他插件的成功记录；
  `initialized` 只有全部成功才置 true，失败项下次启动继续重试。
- 老用户 App 升级后新增的默认插件会安装（不再被 `initialized` 永久挡住）；
  已有依赖但 node_modules 缺失时按随包版本修复。
- `pnpm` 返回 0 后回读 package.json / node_modules，校验包名与版本，避免假成功。
- manifest 条目校验（name/version/file/sha256、禁止路径穿越）；状态文件临时文件 + rename 原子写。
- `cleanupLegacy` 移入 finally，provision 异常也会清理旧 overlay。
### 打包
- tgz 改用 `gzip mtime=0 / filename=""`，同内容两次打包 sha256 一致；CI 增加可复现断言。
- `check-apk-assets.py` 改为按 manifest 动态校验三个 tgz 及 sha256，不再写死版本号。

## [0.2.2-rc.5] — 2026-11-30（同版本重发）
vc=146（versionName 保持 rc.5，仅递增 versionCode）
插件市场 / Agnes 多模态 / dsh-app-pet 三个随包插件改为**官方插件页管理**。
### 插件化
- APK 只带三份 npm 风格 tgz + `bundled-plugins/manifest.json`；首次启动由
  `BundledPlugins` 调 `dsh plugin --profile web add file:<tgz>` 装进 profile。
- 装完后出现在「设置 → 插件 → 已安装」，可启用/关闭、卸载、单独升级。
- 卸载写 tombstone：重启不再自动装回；用户手动重装则清墓碑转 user-managed。
- 随包升级只覆盖「仍是我们装的那个版本」；用户换过版本后不再覆盖。
- 删除旧 `ensureMarket()` / `ensureAgnesMultimodal()`、两份 overlay 与两个 zip 资产。
### 修复
- pnpm store 路径按 `/data/data/<pkg>/files` 别名对齐，避免 `ERR_PNPM_UNEXPECTED_STORE`。
- 首次安装失败不写 `initialized`，下一次启动继续重试。


## [Unreleased] — 收尾（无代码变更）

- 包名最终决定：**`com.dsh.android`**（0.4.1 起），不再变更；
- 工程进入**维护态**：只修 bug，不改身份与架构；
- 文档对齐：`AGENTS.md` / `docs/agents/constraints.md` / `docs/plan/…`；
- 设备侧清理：删除演练备份 `dsh-backup-drill.zip` 与 13 个历史 APK（约 2.4 GB）。

**不发新版**：本批只有文档与文件清理。
## [0.2.2-rc.5] — 2026-11-28
vc=145
`0.2.2-rc.5` 正式版：收口 `debug.53`~`debug.59` 的全部客户端修复，并解决两条真机告警。
### 界面
- 底部两枚药丸（会话统计 / Token 用量）弹层与原生「上下文窗口占用分解」一致：
  264px popover、`--dsw-*` token 配色、无遮罩、无注释段、数值千分位。
- 轨迹「未展开」固定单行：`nowrap + ellipsis`，父行 24px 死高不再被撑破，图标不再错位。
- 「关于 → 更新历史」不再被 prerelease 过滤：历史列表显示全部 Release；
  Atom 兜底时用 `<content>` 正文填充 notes（无正文则回退到 Release 名称）。
### 稳定性
- `ReleaseFeed` 重写：ETag 条件请求（304 不耗额度）、失败指数退避（含 `X-RateLimit-Reset`）、
  成功结果落盘（`files/release-feed-cache.json`）、`releases.atom` 兜底。
  真机实测 403（remaining=0）后仍能出 10 条历史。
- 插件市场索引改走同源代理 `GET /__dsh_android_mobile/market-index`
  （45s 超时 + 落盘 10 分钟缓存），`dsh-open-market` 分页 RPC 异常时自动回退 + 重试，
  解决「读取失败 / 无法获取 index.json / 无效的分页数据」。
### 版本
- mobile-ui 插件：`1.1.0-203`（三处同源）。
- `debug.60` 起改为正式版号；`0.2.2-rc.5` 的 debug.* 预发布包全部下架。

## [0.2.2-rc.5-debug.59] — 2026-11-28
vc=144
修两条真机日志里的告警：插件市场说明图片 401、GitHub Release 拉取 403。
### ① 插件市场 README 图片 401（`detail-file` 资源加载失败）
```text
现象：21:32:10.905 [W] JavaBridge 页面脚本错误: 资源加载失败:
      /api/plugin-manager/detail-file?bundle=dshmarket&document=README.md&path=assets%2Fdemo-en.png
实测：curl 同 URL → 401，body=unauthorized（路由存在，是凭据问题，不是 404）
根因：<img> 是浏览器原生请求，拿不到接口需要的 dsh-auth 凭据
修法：mobile-ui 插件追加 mpDetailFileImageFix ——
      error 事件 + MutationObserver 发现失败的 detail-file 图片，
      改用 fetch(credentials:'include') 重取一次，成功则 blob: 回填 src
```
### ② Release 拉取 403（GitHub 匿名额度被自己烧光）
```text
现象：21:55:28.971 [W] [ReleaseFeed] release-feed Release 拉取失败：HTTP 403
实测：curl api.github.com → 403 rate limit exceeded，
      X-RateLimit-Limit=60 / Remaining=0 / Used=60
根因：旧 ReleaseFeed 只缓存成功结果，403 后每 500ms 轮询都重新发请求
      ⇒ 一个用户几分钟打光 60/h 额度；且无落盘、无兜底
修法：ReleaseFeed 重写 ——
      ① ETag 条件请求（304 不耗额度）
      ② 失败指数退避，并按 X-RateLimit-Reset 推迟重试
      ③ 成功结果落盘 files/release-feed-cache.json，冷启动先渲染旧数据（stale=true）
      ④ API 不可用时改拉 releases.atom 兜底（Atom 不走 REST 限额）
```
版本：插件 `1.1.0-200 → 1.1.0-201`（三处同源），`mobile-ui.zip` 249,903 B。

## [0.2.2-rc.5-debug.58] — 2026-11-28
vc=143

本版把 `debug.53`~`debug.57` 的客户端改动收口，并删掉全部临时探针。

### ① 底部两枚药丸的弹层（会话统计 / Token 用量）

- 骨架照搬上游 `ContextMeter.module.css`：264px popover、padding 12、
  `--dsw-specific-menu`、`--dsw-elevation-prominent`、12px/20px、dt-dd 两端对齐、**无遮罩**
- 配色全部走 `--dsw-alias-*` token（旧版写的 `--dsh-surface-1` 根本不存在 ⇒ 永远是死黑卡）
- **删除**「原始：…」与「补全字段来自…」两个注释区
- 数值千分位（`44,378 tok`），与 dsh go 一致

### ② 字段补全：新增只读投影 route

```text
GET /__dsh_android_mobile/projection
数据源 $DSH_HOME/storages/session_projcache/sessions/session-*.json（mtime 最新 = 活跃会话）
返回 sessionStats / tokenUsage / contextPressure
```

弹层里「未缓存输入 / 缓存读取 / 输出 / 模型用时 / 工具调用用时 / TTFT / tok/s」由此补齐。

### ③ 轨迹「未展开」只显示单行（最终结论）

```text
根因链：
  上游 ._row_l4nv8_26 { height: calc(24px+delta); overflow:hidden }
  我们「修复 57」把 ._text_1rdzk_17 改成 white-space:normal
  ⇒ 正文 200px 而父行 25px ⇒ 溢出压到下一行 + 图标上下错位

修法（§4.40）：
  ._row_l4nv8_26 保持 24px+delta、align-items:center、overflow:hidden
  ._content_1rdzk_11  min-width:0、overflow:hidden
  ._text_1rdzk_17    nowrap / hidden / ellipsis / display:block / max-width:100%

真机读数（v307 热包）：
  cellH=25 = parH=25，whiteSpace=nowrap，textOverflow=ellipsis，
  scrollHeight=25（无隐藏多行）   ⇒ 单行成立，压叠消失
```

### ④ 顺手拔掉两个长期隐患

- `ensureMobileUi()`：陈旧热包必须**严格新于**内置版本才参与（`cmpVersion > 0`）
- `want = 版本 + "#" + versionCode` ⇒ 装新版 APK 必重解压，不再看常量脸色

---

## [0.2.2-rc.5-debug.57] — 2026-11-28
vc=142

### ④ 轨迹堆叠：两个真因一起修

`debug.56` 装了但轨迹仍叠。设备文件实测旧样式表还在：

```text
"height: auto !important"      ×2
"flex: 1 1 100% !important"    ×1
"@media (max-width: 560px)"    ×1   ← §4.37 那段没删
```

它把每一行先撑成 `height:auto`（多行 pre-wrap），而 §4.38 的 JS 又写了
「h 必须在 30~46 才动手」⇒ 被撑高的行全部跳过 ⇒ 永远保持多行 ⇒ 压到下一行。

修法：

1. **删掉整块 `@media (max-width:560px){ … [data-kind] … }`**（这次真删了：`max-width: 560px` 计数 = 0）
2. **拆掉高度门槛**，凡 `[data-kind]`（不在 composer 区）一律 inline 强压 38px / max-height
3. `.text` 补 `overflow-wrap:normal`；`.trailing` 宽度 auto、窄屏 `display:none`
4. `mpResetTrajectoryOnce()` 属性表扩到 `max-height / overflow`

验收判据（WebView 自查）：`row.height=38`、`text.whiteSpace=nowrap`、
`text.textOverflow=ellipsis`、相邻两行 `rect.top` 差 = 38。

---

## [0.2.2-rc.5-debug.56] — 2026-11-28
vc=141

### ① 两张弹层改成「上下文占用面板」同款 popover

不再是「全屏遮罩 + 底部大卡」，而是照搬 `ContextMeter.module.css` 的几何：

```text
位置   position:fixed · left:12px · bottom:calc(52px + safe-area)
宽度   min(264px, 100vw-24px)
内边距 12px · 圆角 var(--dsw-radius-lg) · border:0
底色   var(--dsw-specific-menu) · backdrop-filter var(--dsw-menu-backdrop-filter)
阴影   var(--dsw-elevation-prominent)
字号   12px / 行高 20px · 行 padding 2px · gap 12px · 数值 tabular-nums
无遮罩、无分隔线、无原始行、无注释段
```

### ② 删掉注释/原始区

`.mp-stats-raw` 与 `.mp-stats-note` 的 CSS + DOM 全部移除（dsh go 的卡片底部直接结束）。

### ③ 药丸字号被放大 —— 真因是上一版内联样式误伤

`mpSweepTrajectory()` 原来只排除 `[data-composer-dock]`；该属性不存在时排除失效，
底部两枚药丸被当成轨迹行，`min-height:38px` + `.text{flex:1 1 100%}` 把字号撑大。

```text
排除条件   el.closest('[data-composer-stat],[data-composer-dock],footer')
启动清理   mpResetTrajectoryOnce() 一次性 removeProperty 掉上一版写入的内联样式
```

### ④ 轨迹改「单行 + 省略号」

```text
height:38px!important（保持官方行高，不再 height:auto）
.text  → white-space:nowrap / overflow:hidden / text-overflow:ellipsis
.trailing → width:auto / flex:none；行宽 < 420px 时 display:none
```

### ⑤ stamp 带 versionCode（拔掉 stale 钉子）

```text
want = (hot?.second ?: MOBILE_UI_VERSION) + "#" + versionCode
⇒ 只要装的是新版 APK，stamp 必不相等 ⇒ 必重解压，不再依赖常量是否跟上
```

---

## [0.2.2-rc.5-debug.55] — 2026-11-28
vc=140

### ① 弹层跟随「外观」（浅色/深色）

旧版写的 `var(--dsh-surface-1,#1f2126)` / `var(--dsh-text-1,#e8eaed)` —— 这两个变量**在整个前端不存在**，
所以永远落到硬编码深色。现全部换成上游真实 token：

```text
背景  --dsw-alias-bg-layer-1        （fallback Canvas）
文字  --dsw-alias-label-primary     （fallback CanvasText）
分隔  --dsw-alias-border-l4         （fallback color-mix(CanvasText 14%)）
遮罩  color-mix(in srgb, CanvasText 38%, transparent)
阴影  color-mix(in srgb, CanvasText 22%, transparent)
字体  不写死，继承面板
```

### ② 轨迹堆叠：改用 JS 内联强制 + 溢出探测

上一版纯 CSS（`[data-kind]{height:auto!important}`）真机未生效（CSS modules 特异性/匹配问题）。
现改为：遍历 `[data-kind]`（排除 composer dock 里的两枚药丸）→ 读 `clientHeight/scrollHeight`
与 computed height → **真溢出或行高≈38px 才动手** → `style.setProperty(..., 'important')` 直接压 inline：
行高 auto / min-height 38 / align-items flex-start / flex-wrap wrap；
`.text` 子节点 pre-wrap + overflow visible + text-overflow clip + overflow-wrap anywhere + `flex:1 1 100%`；
`.trailing` 宽度 auto + 换行。每 1.5 s 扫一次（幂等，打 `data-mp-traj-fixed` 标记）。

### ④ 弹层字段补全：新增只读投影 route

服务端半边（`lib/index.js`）新增：

```text
GET /__dsh_android_mobile/projection
→ { ok, session:{turns,steps,llmMs,toolMs,ttftMs,ttftSteps,decodeMs,decodeTokens},
       usage:{uncachedInputTokens,outputTokens,cacheReadTokens,cacheWriteTokens},
       pressure:{surfaceTokens} }
数据源 $DSH_HOME/storages/session_projcache/sessions/session-*.json（mtime 最新 = 活跃会话）
```

客户端拿到后回填：未缓存输入 / 缓存读取 / 输出 / 总量 / 命中率 / 模型用时 / 工具用时 / TTFT / tok/s。

### 版本

`MOBILE_UI_VERSION` 与包 version 同步提到 `1.1.0-197`（强制重解压）。

---

## [0.2.2-rc.5-debug.54] — 2026-11-28
vc=139

### 修复：mobile-ui 插件从未被重解压（这才是「全部未生效」的真凶）

`EngineManager.MOBILE_UI_VERSION` 一直是 `1.1.0-195`，而它与 `$DSH_HOME/mobile-ui/.stamp`
比对后就跳过解压 —— 所以这一轮改的 `lib/client.js`（含弹层与轨迹 CSS）**根本没到设备上**：
真机里那份文件还是 2026-11-24 的 657,311 B 旧版（`grep mpOpenStats` = 0）。

- `MOBILE_UI_VERSION` → `1.1.0-196`（强制重解压）
- `mobile-ui-plugin/dsh-android-mobile/package.json` version → `1.1.0-196`（与常量同源）
- 重新打包 `assets/mobile-ui.zip`（244 KB，含本轮 ①弹层 + ②轨迹换行修复）

---

## [0.2.2-rc.5-debug.53] — 2026-11-28
vc=138

### ① 底部状态栏两入口弹层（会话统计 / Token 用量）

`dsh-android-mobile` 客户端插件里补上「三组药丸都能点开」的承诺（此前只有注释、没有实现）：

- 降档前把官方原文存进 `dataset.mpRaw`（常量早就有，但从未使用过）；
- `[data-composer-stat=activity]` 点击 → **会话统计**（轮/步、输出速度，模型/工具用时与 TTFT 需
  官方 `sessionStats` 投影，暂显 —）；
- `[data-composer-stat=usage]` 点击 → **Token 用量**（总量、缓存命中%，输入/缓存读/输出暂显 —）；
- 弹层沿用现有「上下文已用」的视觉：圆角卡 + 遮罩 + 点外关闭 + 安全区避让，**不动 body 级样式**。

### ② 思维链右侧内容堆叠（轨迹面板）

根因是上游 `TrajectoryCell.module.css` 的 `.root{height:38px}` + `.text{nowrap/ellipsis}` +
右侧指标区写死 `320px`。在**同一份插件 CSS** 里覆盖：`height:auto` / `pre-wrap` /
`overflow-wrap:anywhere` / trailing 区 `flex:1 1 100%` 换行 / 行高 1.35。
不写任何 `font-size` 或 zoom（避免再次出现「字体变大」）。

### 撤销

`experimental` 的 `dsh-experimental-client-ui-stats` overlay 已停止播种（真机未生效），
`writeUiStatsPatch()` 保留但不入参；`$DSH_HOME/ui-stats.patch.yml` 改名 `.off` 备份。

---

## [0.2.2-rc.5-debug.52] — 2026-11-28
vc=137

### 新增：官方统计面板（会话统计 / Token 用量）

官方插件 `@deepseek-ai/dsh-experimental-client-ui-stats` 本体已在 runtime 的 `node_modules` 里，
本版只做**播种**：App 写 `$DSH_HOME/ui-stats.patch.yml`（`- id: ui-stats`）并挂进 `{PATCHES}`
（与 `session-search.patch.yml` 同一机制）。效果是会话顶部 [对话 | 轨迹] 旁多出「统计」tab：
Turn/Step 的上下文大小、首 token 延迟、模型 vs 工具耗时、缓存命中率、输出速度。

- 不改 `profiles/web/cordis.patch.yml`（用户层），删 overlay 文件即回退；
- 新增 `BuiltinOverlays`（纯函数 + 4 例单测），避免这段 YAML 写错只能靠现象反推。

### 修复：轨迹行在手机上「右侧内容堆叠 / 文字被吃掉」

根因在上游样式：`TrajectoryCell.module.css` 的 `.root{height:38px}` + `.text{nowrap+ellipsis}`
+ `.trailing{width:320px}`（4×71+3×12）。手机宽度下正文区被压到几乎为 0，且 38px 装不下换行内容。

- 方案 a（本版）：壳侧注入 `assets/ui-fixes.js`（`onPageFinished` 评估，脚本自带 MutationObserver），
  窄屏下把轨迹行改成 `height:auto` + 允许换行 + `trailing` 另起一行；
- 方案 b（暂不动）：改 rootfs 里 `dsh-client-ui-trajectory` 的 dist —— runtime 升级会覆盖，留作后备。

---

## [0.2.2-rc.5-debug.51] — 2026-11-28
vc=136

### 修复：`pruneOldParts` 按目录名字典序保留，会删掉刚下好的新基线

`RuntimeDelta.pruneOldParts` 原来是 `sortedByDescending { it.name }`（字典序）。A4-#6 真机演练里
`…-r2` 与 `…-rA` 并存时，字典序把 `rA` 当「更新」⇒ **刚下载的 `r2` 被删** ⇒ 解包退回 APK 旧分片
⇒ `rootfs分片校验失败`。改为复用 `RuntimeFiles.pruneParts`（按 mtime，与 `RootfsInstaller` 同一套语义）。

---

## [0.2.2-rc.5-debug.50] — 2026-11-28
vc=135

### 修复（真机 A4-#6 演练挖出）：增量分片文件名带不带 `runtime/` 前缀

`manifest.rootfsParts[].asset` 是 `runtime/rootfs-part3-…`，而 `RuntimeDelta` 下载落盘用的是
chunks 清单的键 `rootfs-part3-…`。`partFile()` 只按原样拼路径 ⇒ 找不到增量分片 ⇒ 解包期退回
APK assets 的旧分片 ⇒ `rootfs分片校验失败：part3 sha256=…`（09:13 真机实测，App 进错误页）。

现在两个名字都试（`asset` 与 `asset.substringAfterLast('/')`），并补单测
`RuntimeDeltaPartFileTest`（裸名 / 带前缀 / 缺版本 / 空文件 4 例）。

### 一并带上（debug.49 已有）

- `boot.timeline` 9 点；`app` 点不再被 `start()` 擦掉；
- `applyAsync` 0 字节短路；
- 分块增量判定 `changedChunkIndexes` 与 5 例单测。

---
## [0.2.2-rc.5-debug.49] — 2026-11-27
vc=134

### 修复：`boot.timeline` 里 `app` 点被 `start()` 擦掉

`MainActivity` 在 `EngineService.start()` 之前打 `app`（进程级），而 `EngineManager.startProot()`
里的 `BootTimeline.start()` 会 `marks.clear()` —— 结果 dump 里永远看不到 `app`（`vc133` 真机实测 8 点）。
现在 `start()` 只保留 `app` 一个点，其余照旧清空；新增单测 `appMarkSurvivesStart`。

预期：`boot.timeline` 变为 **9 点**（`app → runtime(unpacked=false) → preflight → prootSpawn → prootMounted
→ nodeExec → health → ready → gui`）。

### 一并带上（debug.48 已有）

- `prootMounted` 点、`runtime` 带 `unpacked=true/false`；
- `applyAsync` 在 0 字节时短路（不再把 `parts/` 基线清空）；
- `RuntimeDeltaChunkTest`（分块增量判定）与 `BootTimelineTest`。

---
## [0.2.2-rc.5-debug.48] — 2026-11-27
vc=133

### 观测补全（A + B 计划欠账收尾）

- `BootTimeline` 增加 `app`（`MainActivity` 准备拉起引擎前）与 `prootMounted`（guest 首条输出）两个点；
- `runtime` 点按计划语义移到 `ensure()` **之后**，并带 `unpacked=true/false`（首装 vs 常态一眼可分）；
- `dump()` 支持附加字段输出；新增 `BootTimelineTest`（4 例）与 `RuntimeDeltaChunkTest`（5 例，分块增量判定）。

### 修复：增量基线会被自己清掉

`RuntimeDelta.applyAsync` 在 `needBytes=0 / totalBytes=0`（运行时已是最新）时**仍然会进 runApply**，
把空 staging 换进 `parts/<ver>` —— 下一次升级就从「增量」退化成「全量」。
现在短路返回，不动磁盘。

### A4-#6 增量验证进展（真机）

- 无本地清单 → 判全量 138.7 MB；清单一致 → `needBytes=0 / totalBytes=0`（0 字节）；
- 偏量端到端（`0 < need ≪ total`）仍需一次真实升级，判据：`incremental=true` 且 `needBytes ≪ totalBytes`。

---
## [0.2.2-rc.5-debug.47] — 2026-11-27
vc=132

### 启动耗时（B 阶段收尾）：冷启 42.0 s → 15.7~15.8 s

四步都在同一台真机上验证过（`am force-stop` 后冷启，三次取区间）：

| 步 | 做法 | 效果 |
|---|---|---|
| A | runtime 里摘掉 67 份嵌套 `zod`（68→1），ESM 才能按同一 URL 命中缓存 | 42.0 → 21~22 s |
| P1 | engine 进程内 `module.enableCompileCache($DSH_HOME/v8cache)`，周期 `flushCompileCache()` | 21 → 17.1~17.3 s |
| P2 | runtime 里摘掉 `@opentelemetry`（无静态 import，可摘）；`yaml` 保留（静态 import，摘了必崩） | 17.2 → 15.7~15.8 s |
| C | 诊断开关收口：只有 `files/boot-trace.enable` 存在才注入 `--import` / `--cpu-prof` | 让诊断不再常驻 +14.7~29 s |

启动期 CJS 模块数 **623 → 358**，`modules.compile` **8.4 s → 3.8 s**。

### 新增可观测

- `files/logs/boot-timing.log`：五段瀑布（PRoot 装载 / node 引导 / preload→listen / listen→listening / →首响应），
  附 `modules.top`、`/proc/self/io` 的读放大；
- `files/logs/boot-timing-esm.log` + `$DSH_HOME/cpuprof/*.cpuprofile`：仅当 `boot-trace` 开关打开时为 ESM 钩子与 V8 采样；
- `tools/boot-timing-report.py` / `tools/boot-timing-esm.py`：日志 → 瀑布图 / ESM 排行 / profile self-time。

### 升级提示

`runtime` 的内容哈希变了（脚本改动计入 `INPUTS`），所以升级后**会重新解包一次 runtime（约 146 MB）**——
首次启动包含解包开销，之后的冷启才是 15.7 s 级别。

---

## [0.2.2-rc.5-debug.46] — 2026-11-26
vc=131

### 修复：符号链接测试帮助函数自我递归，CI 连续五轮红
`db0a56b85b` 的「符号链接加固」把 `symlink()` 函数体内那一行也替换成了
`symlink(link, target)`，变成自己调自己 ⇒ 无限递归 ⇒ `StackOverflowError`，
四个符号链接用例全部失败。改为
`java.nio.file.Files.createSymbolicLink(link.toPath(), target.toPath())`。
CI `45806006760` 全绿：38 个测试通过，4 个符号链接用例通过，APK 正常产出。

### 修复：插件市场 Tab 消失（索引源修复的副作用）
`plugin-market` 的 `indexes` 只剩 jsdelivr 一条，实测 5.04 s；追加同源备用镜像
`https://fastly.jsdelivr.net/npm/dsh-plugin-catalog/index.json`，Tab 恢复。

### 更正：`plugin-market` 的补丁判定
之前记「该 id 出现在**任何** `*.patch.yml` 就会让 `settings.update` 被拒」不准确。
正确判据是**只针对命令行 overlay**（App 每次启动生成的 `market.patch.yml`）；
写入 `profiles/web/cordis.patch.yml`（用户配置层）是正常且必需的，
这也解释了为什么「改索引源」一直是成功的。

### 已知问题（已跳过，本版不修）
插件页右上角 `∨` 的菜单在「发现」「插件市场」两个 Tab 会一闪而过（或修改后塌陷）。
根因在官方 `@deepseek-ai/dsh-client-ui-primitives` 的 `Menu` portal 渲染路径：
`.portal` 整段依赖 `anchor()` 定位，而 `listClassName`（宽度/行高）只在 portal 分支应用，
两件事互锁 —— `portal:true` 闪、`portal:false` 塌。
已完整回滚并记录六次尝试的对照与判定依据，详见 `docs/plan/progress.md` §4.16。
**安装插件请用同页的 `+` 按钮**（打开 InstallDialog，一直正常）。

### 诊断手段（新增，可复用）
- `/check-runs/{id}/annotations` 可读，配合 workflow 里 `echo "::error title=X::…"`；
- `actions/artifacts/{id}/zip` 需**手动接 302 的 `Location`** 且不带 Authorization（S3 预签名）；
- `actions/jobs/{id}/logs` 仍 401（classic 与 fine-grained 均失败）。

## [0.2.2-rc.5-debug.45] — 2026-11-25
vc=130

### 真错误终于拿到了：官方明确拒绝「被 patch 覆盖的配置」

在 `debug.44` 的 `client.js` 里注入一行 `console.error` 后，logcat 拿到：

```json
{"code":"gateway/internal",
 "message":"Configuration for \"plugin-market\" is overridden by a home patch or command-line overlay",
 "details":{}}
```

⇒ **只要 `plugin-market` 还出现在任何 `*.patch.yml` 里（哪怕只写 `fetchTimeoutMs`），
`settings.update` 就整体被拒**，用户在「索引源」里**加和删都会失败**，UI 上只显示
一句「无法保存索引源」。

`debug.43` 只去掉了 `indexes` 字段 —— 那只是治了一半：整个 `- id: plugin-market`
段还在，判据照样命中。

### 修法：`market.patch.yml` 只做「挂载」，不再碰 config

```yaml
- insert:
    - id: dsh-android-market
      name: 'file:///.../market/dsh-android-market/lib/index.js'
```

删掉整段：

```yaml
- id: plugin-market
  name: "@deepseek-ai/dsh-plugin-market"
  config:
    fetchTimeoutMs: 3000
    cacheTtlMs: 3600000
```

**代价**：失去 3 秒抓取超时与 1 小时缓存，回到官方默认 15 s / 10 min。
这个交换是划算的 —— **能改索引源**远比**少等几秒**重要，而且缓存仍有 10 分钟。

### 教训（写进注释，防止有人补回来）

1. `config:` 是**整段替换**，`--patch` 又**优先级最高** ⇒ 写了用户可编辑字段就锁死。
2. **不是「少写一个字段」就行** —— 判据是「这条 `id` 是否出现在 patch 里」，
   只要出现，整个 `settings.update` 就被拒。
3. 失败分支**必须打真实 `error.message`**。这次的 `gateway/internal` 一句话就定位了，
   而前两轮是靠读压缩后的客户端反推的。

## [0.2.2-rc.5-debug.44] — 2026-11-25
vc=129

### 修复：插件安装源同样被客户端锁死（patch 全家审计的第二处）

`debug.43` 修掉索引源之后，把 `$DSH_HOME` 下**全部 15 个 `*.patch.yml`** 逐个过了一遍。
判据只有一条：**`config:` 整段替换 + `--patch` 优先级最高 ⇒ 写了用户可编辑字段就等于锁死**。

| 文件 | 判定 |
|---|---|
| `market.patch.yml` | `indexes` 可增删 → 已修（debug.43）|
| **`plugin-manager.patch.yml`** | `registry` / `fallbackRegistries` 可在 UI 改 → **本版修** |
| `sandbox-proot` / `session-search` / `workspace` | 内部路径与实现参数 → 保留 |
| 其余 10 个 | 只有 `insert` 或 `id`+`name` → 保留 |

官方 UI 包 `dsh-client-ui-plugin-manager` 里有 `registryCustom` / `registryCustomField` /
`registryCustomPick` / `registryChosen` / `registryComposition` / `fallbackRegistries`
一整套字段 ⇒ 安装源明确是用户可编辑的，而客户端每次启动把 `config` 整段写死。

**修法**：首次启动种一次默认（保证内网有个能用的镜像）并落 `.plugin-manager-seeded`
标记；之后每次启动删除该 overlay，安装源完全交还给用户层。

### 新增：启动分段计时（B 阶段第一步）

真机 `engine.ready.proot` 在 **t+46~53 秒**，而 `ProotHost` 启动到 `engine.ready` 之间
**约 48 秒没有任何日志** —— 拆不开就优化不了。

新增 `BootTimeline`（`log/BootTimeline.kt`）：

- 打点全在内存里（`nanoTime` + `ConcurrentHashMap`），**一次落盘**。
  为什么：`LogStore.writeApp` 是每行 flush，8 个点各写一次 = 8 次 fsync，主线程扛不住。
- 8 个点：`runtime` → `preflight` → `prootSpawn` → `nodeExec` → `health` → `ready` → `gui`
  （`app` 由 Application 起点隐含），外加 `ProotHost` 的 `spawn.cost`（fork+exec 本身）。
- 输出：`app.log` 里一条**瀑布图** + `events.jsonl` 里 `boot.timeline` 事件。

```text
boot.timeline  total=46720ms
  runtime           0ms  Δ     0ms
  preflight      1021ms  Δ  1021ms  ██
  prootSpawn     1088ms  Δ    67ms  ▏
  nodeExec      44180ms  Δ 43092ms  ████████████████████████████████████████
  health        46718ms  Δ  2538ms  ██
  ready         46718ms  Δ     0ms
  gui           51200ms  Δ  4482ms  ████
```

**非目标**：不改启动顺序、不删步骤、不改超时、不做预热。本版只测量。

## [0.2.2-rc.5-debug.43] — 2026-11-25
vc=128

### 修复：插件索引源「删不掉」（客户端自己锁死了 `indexes`）

**现象**：插件市场 →「发现」→「管理索引源」，点垃圾桶删不掉，底部红字「无法保存索引源」。

**链路**：删除与添加走**同一个** `saveSources` → RPC `pluginMarket.setIndexes` →
`settings.update`。所以「保存失败」的表现就是「删不掉」。三种错误文案里截图对应
`kind: other` ⇒ 不是 URL 非法、也不是 settings 缺失，是**写入被拒**。

**根因**：`EngineManager.writeMarketPatch()` 每次启动整体重写 `market.patch.yml`，其中：

```yaml
config:
  indexes:
    - https://dshopen.org/index.json                       ← 硬编码
    - https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json
  fetchTimeoutMs: 3000
  cacheTtlMs: 3600000
```

而 `--patch` 在 profile 层之后应用、优先级更高，`config:` 又是**整段替换** ⇒
用户删掉后启动被盖回来，且 `settings.update` 在 patch 层压制下直接抛错。

**修法**：`writeMarketPatch()` 不再写 `indexes`，只保留 `fetchTimeoutMs` / `cacheTtlMs`。
索引源归用户，客户端不再替他决定。

### ⚠️ 升级后行为变化

`config:` 整段替换 ⇒ **首次启动索引源会变空**（页面提示「还没有插件索引」）。
需要 jsdelivr 的用户点一次「添加」即可，**之后能存住、也能删掉**。
`dshopen.org` 在本机实测是 `Could not fetch … timeout`，本就不该被客户端硬塞。

### ✅ 验证

- **仿真**：手工删 `profiles/web/cordis.patch.yml` 里的 `dshopen.org` → 重启 → 只剩 jsdelivr，
  `market.patch.yml` 无 `indexes`，`engine.ready.proot t+46720ms`。
- **真机 UI**：点垃圾桶**能删**，红字「无法保存索引源」不再出现。

### 自查位置（`$DSH_HOME` = `files/home/.dsh`）

| 文件 | 谁写 |
|---|---|
| `market.patch.yml` | 客户端每次启动覆盖（本版起不含 indexes）|
| `profiles/web/cordis.patch.yml` | 用户层，索引源真正落点 |
| `profiles/web/.dsh-open-market.json` | 插件管理器另一份记录 |

## [0.2.2-rc.5-debug.42] — 2026-11-25
vc=127

### 修复：`runtime-chunks.json` 下载不走镜像（`debug.41` 演练撞出来的）

`debug.41` 修好了「apply 静默不启动」，真机上立刻暴露出下一层：

```text
18:12:08  小文件走镜像 GhProxyCom：releases.atom        ← atom 成功（1.2s）
18:12:52  检查失败：Release 里没有运行时清单：最近 5 个 tag 全部「下载失败」
```

**根因**：`latestRuntimeRelease()` 探 tag 时用的是

```kotlin
val txt = httpGet(base + CHUNKS_NAME)     // ← 直连！不走镜像
```

真机同一分钟同一 URL 的对照：

```text
gh-proxy  http=200  t=2.72s   size=292451   ← 正确，正是文件大小
direct    http=000  t=31.46s  size=0        ← 完全不通
```

⇒ 5 个 tag 全卡在直连上失败，而错误文案说的是「Release 里没有运行时清单」——
**又一次把网络问题误导成发布缺资产**（同一类问题的第二次）。

**修法**：探 tag 与 `runCheck` 两处都改走 `httpGetWithMirrors`。

### 附：A-2「Range 分块 + 并行」在 167 MB 真实下载上验证有效

```text
单流 curl -C -：30 分钟只到 43 MB（≈24 KB/s）
6 线程 Range 分块（16 MB/块 × 10）：186.4s，875 KB/s，zip testzip=None ✓
```

⇒ 再次印证 A-0 的结论：**瓶颈是请求数，不是带宽**。

## [0.2.2-rc.5-debug.41] — 2026-11-25
vc=126

### 修复：`apply` 静默不启动（状态机 + dryrun 时序）

真机现象（`debug.40`）：入口已经通了，check 也探明了「全量 143.5 MB」，但 apply 没跑：

```text
02:22:38  小文件走镜像 GhProxyCom：releases.atom        ← 入口 OK
02:22:56  apply 结果 = {"state":"ready", ...全量 143.5 MB}  ← 但 parts/ 无 staging
          events.jsonl 里也没有 runtime.download.via
```

**根因**：`auto-dryrun` 钩子是「`checkAsync()` → `sleep(10s)` → `applyAsync()`」。
而 `runCheck` 现在要走镜像 + 探测多个 tag，耗时 20+ 秒 ⇒ 调 `applyAsync` 时
`state` 还是 `"checking"`，而它开头是：

```kotlin
if (state != "ready") return false      // ← 静默返回，什么都没留
```

⇒ 30 秒后打印的还是 `state=ready`，看起来就像 apply 从没被触发。

**三处修法**：

1. **失败必须可见**：`applyAsync` 被拒时写 `message = "还不能应用：当前状态=$cur"` + `Log.w`。
2. **dryrun 改成轮询等终态**（不再靠固定 sleep 猜）：
   - check 等 `ready` / `error`，上限 90 秒
   - apply 等 `applied` / `error`，上限 30 分钟（全量 143 MB 可能要十几分钟）
3. **`runCheck` 的结果给 `runApply` 复用**（5 分钟 TTL）：原来 apply 会自己再跑一遍
   `latestRuntimeRelease()` + `planDelta()` —— 等于用户「看到 143 MB 提示并点应用」之后
   **还要再等一遍 atom + 多 tag 探测**（走镜像也要 6~10 秒）。现在直接复用。

### 无行为变更（对最终用户）

更新逻辑本身没变：仍是「检查 → 用户点应用 → 增量/全量下载 → 校验 → 落盘」。
本版只修「应用阶段可能根本没启动」与「apply 侧白等一轮探测」。

## [0.2.2-rc.5-debug.40] — 2026-11-25
vc=125

### 补入口：`releases.atom` 现在能走镜像（这原来是个单点故障）

上一版把多线路做在 `/releases/download/` 上，但 **atom 是整条更新链的入口**：
拿不到 tag 就拿不到任何下载 URL，选路根本没机会跑。真机实测（当前网络）：

```text
直连 atom     http=200  t=25.000s  size=0      ← 25 秒到点仍 size=0，等于不通
直连 分片     http=000  t=25.001s              ← 完全不通
镜像 atom     http=200  t=1.22s    size=9316    ← gh-proxy.com
镜像 分片     http=200  t=1.22s    size=1888
```

**修法**：新增 `ATOM_MIRRORS` + `atomUrls()`，只放**实测能转普通 URL** 的镜像
（当前仅 `gh-proxy.com`）。`httpGetWithMirrors` 按 URL 类型分流：

```text
/releases/download/*  → GithubMirrors.mirrored().take(6)   （分片表，5 条）
其它（atom 等）        → GithubMirrors.atomUrls()          （atom 表，1 条）
```

⚠️ 不能拿整表顺序试 atom —— 另外 4 条对 atom 明确回 403/404，试了只是白等 4 个超时。

### 超时收紧：直连不通时不再白等 15 秒

| 位置 | 改前 | 改后 | 为什么 |
|---|---|---|---|
| `httpGet`（atom / 清单 / manifest） | connect 15s / read 20s | **connect 6s** / read 20s | 实测直连 25s 都不通，15s 纯属白等；压短后总耗时「15s 失败」→「6s + 1.2s 成功」 |
| `downloadRange`（分块） | connect 15s / read 30s | **connect 8s** / **read 60s** | 8 秒连不上说明这条线路坏了，快速失败好换线；60s 给慢镜像读够 |

海外/网络好的用户 6 秒内就成功，不受影响。

### 镜像表按真机实测裁剪：16 → 5

| 镜像 | atom | 分片 | Range |
|---|---|---|---|
| **gh-proxy.com** | **200 / 1.22s** | 200 / 1888B | **206** |
| ghproxy.net | 403 | 200 / 1.23s | 206 |
| ghfast.top | 403 | 200 / 1.31s | 206 |
| github.boki.moe | 404 | 200 / 1.37s | 206 |
| gh.monlor.com | 404 | 200 / 1.43s | 206 |
| **ghproxy.cfd** | 000 | **200 / 22474B（HTML）** | **200** ❌ |
| 其余 9 条 | 000 / 403 / 429 / 裸 302 | — | ❌ |

**16 条里 9 条是死的（56%）**。淘汰 `ghproxy.cfd` 尤其重要：它**接受 `Range` 头却返回
200 全文**（还给了 22474 字节 HTML 错误页）—— 若放它进来，分块下载会走"跳过前缀"分支，
2296 个块每块重下前缀 = **O(n²) 流量**。这次实测正好给"判据必须是 206"提供了一个活样本。

### 测试 36 → 38

- `atomUsesDedicatedMirrorListNotTheDownloadOne`：atom 必须有候选、**分片表不该匹配 atom**
- `atomMirrorListIsSubsetOfTheWorkingMirrors`：atom 表必须是分片表的子集（两张表别不一致）

第二条测试当场抓到一个真 bug：`atomUrls` 只判了 `contains("github.com")`，没排除
`/releases/download/` ⇒ 分片 URL 也会拿到 atom 候选，白白丢掉另外 4 条可用线路。

## [0.2.2-rc.5-debug.39] — 2026-11-24
vc=124

### 运行时更新：多线路 + 并行块下载（A-1 / A-2）

**改前的实测基线**（`debug.37`，全量 143.5 MB）：

```text
23:26:48  check 开始
23:27:28  "正在下载运行时… 2.6 MB / 143.5 MB"    ← 30 秒只下了 2.6 MB
```

| 指标 | 改前 |
|---|---|
| 吞吐 | **≈ 87 KB/s** |
| 预计耗时 | **≈ 27 分钟** |
| 请求数 | **2296 次串行**，单线路直连 `github.com` |

⇒ 瓶颈是**请求数**（每次建连 + 302 + Range），不是带宽。

### A-1 新增 `GithubMirrors`：自动选最快线路

- **只对 `github.com` + `/releases/download/` 生效**。`api.github.com` 与
  `releases.atom` 不走镜像 —— 前缀式代理不转 API，硬塞 100% 失败。
- **两段式探测，总流量 ≤192 KB**（Operit 那套是 `34 × 256 KB = 8.5 MB`，移动网络下是负优化）：
  1. 全部并发发 `Range: bytes=0-0`（每条约 1 字节），验 206 + 从 `Content-Range` 拿真实大小
  2. 只给 RTT 最快的前 3 条做 64 KB 真速测
- **判据必须是 206**：很多代理接受 `Range` 头却返回 **200 全文**，而块下载在 200 时会
  "跳过前缀"（off 可达几十 MB）⇒ 2296 个块变成 **O(n²) 流量灾难**。
  探测阶段就把这种镜像剔除。
- **直连优先**：直连 1 字节探活 + 64 KB 速测，≥512 KiB/s 就**跳过镜像全测**
  —— 海外/科学上网用户零额外延迟。
- **全灭回退直连**（`degraded=true`）：选路失败不是错误，行为与改前完全一致。
- 缓存只在内存（TTL 30 分钟）：镜像可用性变化快，落盘的过期结果比没有更糟。

### A-2 并行块下载（`RuntimeDelta`）

- 块数 **≥32 才并行**（6 线程）：增量常态只下几块，为几十 KB 起线程池反而更慢。
- **写入用 `FileChannel.write(buf, position)`**，不是 `RandomAccessFile`：
  `seek()`+`write()` 是**两步、非原子**，6 线程交错会把块写到错误偏移 ——
  而且是**静默损坏**（块的 sha256 在写入**之前**校验，写完不再验）。
- `done` 改 `AtomicLong`；`message` 节流 200 ms（否则 6 线程把日志刷屏、真正的错误被淹没）。
- 串行路径保留给增量。

### 接入

- `runApply` 里**只选一次线路**（绝不每块都探），结果写
  `EventLog.record("runtime.download.via", {via, bps, degraded})`。
- `downloadRange` 增加 `base` 参数，按选中镜像改写 URL。
- 清单 `runtime-chunks.json` 与 `manifest.json` 走新增的 `httpGetWithMirrors`
  （顺序试前 6 条镜像）：这两个文件本身也在 `/releases/download/` 下，
  直连不通时**连"要下什么"都拿不到**，所以它们不能等"测速选最快"。

### 测试 30 → 36

新增 6 条（全部用注入的假 `probe`，不碰真网络，因此能进 `apk.yml` 单测门禁）：

- `mirroredOnlyRewritesReleaseDownloadUrls`：过滤规则 + 拼接无双斜杠
- `pickPrefersDirectWhenFastEnough`：直连达标时**只探 2 次**、不碰镜像
- `pickChoosesFastestMirrorAndExcludesNonRange`：选最快 + **排除不支持 Range 的**
- `pickFallsBackToDirectWhenEveryMirrorFails`：全灭回退 + `degraded`
- `pickCachesChoiceAndReusesIt`：缓存命中不再探测、换 URL 失效
- `pickWithNoMirrorCandidatesStaysDirect`：非 release URL 不产生候选

## [0.2.2-rc.5-debug.38] — 2026-11-24
vc=123

### 修复：`pruneParts` 会把 `parts/.staging-*` 当成一个"版本"，可能删掉**正在用的增量基线**

`RuntimeFiles.pruneParts` 的过滤条件漏了排除 `.` 开头的目录，而同一文件的
`RuntimeDelta.localBase` 是排除的 —— **两个函数对同一目录两套判据**。后果链：

```text
runApply 的临时目录 = parts/.staging-<ver>-<pid>
  → apply 被系统杀掉后残留
  → 下次 pruneOldBaselines() 按 mtime 排序时，残留半成品（mtime 更新）被当成"最新版本"保留
  → 真正的当前基线 parts/<ver>/ 被删除
  ⇒ 下一次更新退化成全量（143.5 MB ≈ 27 分钟，见下），磁盘上还留个 144 MB 级半成品
```

已修（一行）：判据与 `localBase` 对齐，`!it.name.startsWith(".")`。

### 修复：`sweepStale` 扫不到 `parts/.staging-*`，被杀残留永久占空间

`sweepStale` 只认一级的 `rootfs.staging-*` / `rootfs.old-*`，而 `RuntimeDelta` 的
临时目录在 `runtime/parts/` 下面 ⇒ 进程被杀后那份半成品**永远没人清**。

现在增加第二段扫描，判据用 **pid** 而不是 mtime（目录名末尾就是 pid）：

```kotlin
val pid = f.name.substringAfterLast('-').toLongOrNull()
when {
    pid != null && currentPid > 0L -> pid != currentPid      // 别人的残留才删
    else -> now - f.lastModified() > STALE_PARTS_AGE_MS      // 解析不出 pid 才用 24h 兜底
}
```

三个调用点（`EngineManager` 启动清扫 + `RootfsInstaller` 两处安装前清扫）都传 `currentPid`。

### 修复：检查更新失败不再一律报「没找到带清单的 Release」

`debug.34`（D2）修的是「匿名 API 限流 403 被误报成没找到 Release」。但**网络整体不通**
仍会落进同一句话，让人以为是发布缺资产、去翻 Release 页 —— 方向完全错。

新增 `ReleaseFailKind`：

| kind | 什么时候 | 用户该做什么 |
|---|---|---|
| `NETWORK` | `releases.atom` 读不到（超时/连接被拒/被拦截），或未知异常 | 检查网络（A 上线后会自动试镜像） |
| `NO_MANIFEST` | atom 拿到了，但最近 5 个 tag 都没有 `runtime-chunks.json` | 这才是"发布缺资产" |
| `PARSE` | atom 能取到但解析不出任何 tag | 反馈 |

另加 `lastFailureKind` / `lastFailureMessage` 两个只读 accessor 给 UI。
兜底文案也从"没找到"改成"检查更新失败：原因未知（既没拿到 atom 也没拿到清单）"。

### 已知基线：全量运行时要 27 分钟（下一版 A 的目标）

在 `debug.37` 上真机实测一次全量下载（143.5 MB）：

```text
23:26:48  check 开始
23:27:28  "正在下载运行时… 2.6 MB / 143.5 MB"    ← 30 秒只下了 2.6 MB
```

| 指标 | 实测 |
|---|---|
| 吞吐 | **≈ 87 KB/s** |
| 预计耗时 | **≈ 27 分钟** |
| 请求数 | **2296 次串行**，单线路直连 |

⇒ 瓶颈是**请求数**（每次建连 + 302 + Range），不是带宽。多线路解决"下得动"，
并行块下载解决"下得快"，两者缺一不可。

### 测试

`RuntimeS6Test` 27 → **30**：

- `prunePartsIgnoresDotStagingDirs`：`.staging-*` 既不参与 mtime 排序、也不被 `pruneParts` 删
- `sweepStaleClearsForeignStagingAndKeepsOwnPid`：删别人的 staging / 一级残留 / 超龄 legacy；
  保留本进程的、未超龄且解析不出 pid 的、真基线
- `sweepStaleWithoutPidFallsBackToMtime`：`currentPid = -1` 时只看 mtime

本版 `app/` 只改了 `RuntimeFiles` / `RuntimeDelta` / `RootfsInstaller` / `EngineManager`
的上述四处，**不动运行时结构与启动流程**。

## [0.2.2-rc.5-debug.37] — 2026-11-24
vc=122

### 发布入口收口：删掉会发出"残废包"的旧工作流

仓库里同时存在**两个手动发布工作流**。`publish-release-from-run.yml` 已经彻底过时：

```yaml
SYS=$(find dist/dsh-system-release -name '*.apk' | head -1)
GECKO=$(find dist/dsh-gecko-release  -name '*.apk' | head -1)
test -n "$SYS" && test -n "$GECKO"     # ← gecko 变体早已不构建
```

**两层危害**：

1. **跑不通**：`apk.yml` 只产出 `dsh-system-*`，没有 `dsh-gecko-release`，卡在这行断言。
2. **跑通了更糟**：它只挂两个 APK，**不挂 runtime 分片 / manifest / plugins /
   `runtime-chunks.json`** —— 就算手工补上 gecko 让它成功，发出来的 Release
   也没有增量能力（P2 直接失效），`SHA256SUMS.txt` 只有 2 行，
   release notes 还是硬编码的 `dsh@0.2.2-rc.1` / `mobile-ui 1.1.0-163`。

已删除。删除前逐个扫描其余 7 个工作流，确认无引用、无 `workflow_run` 依赖。
**唯一正确的发布入口是 `publish-apk.yml`**（`publish` + `publish-plugins` + SHA256SUMS 重建）。

### 工具目录：清掉 10 个已完成使命的一次性探针

做了**引用审计**：对仓库内 442 个可读文本文件逐个搜索 `tools/` 下 120 个脚本的路径与文件名，
判定「无任何文件引用」的共 18 个。其中 10 个是已完成使命的一次性取证探针，删除
（git 历史里永久可查）：

| 已删除 | 为什么 |
|---|---|
| `tools/probe/probe171.js` ~ `probe176.js` | 抽屉/设置页取证系列。问题已修（v7 起 CSS 首帧生效），中间版本不再需要 |
| `tools/probe/probe181.js` ~ `probe184.js` | 头部栏对齐系列。结论已固化进 `docs/agents/mobile-ui.md` |

**保留判据**：只要还被别的文件提到（哪怕只是文档）就留着 —— 说明它仍有解释价值。
`probe170.js`（首个取证脚本，注释自带方法论）与 `probe-lralign.js`（几何一致性验收）因此保留。

**没删的「无引用」脚本**：`probe-vmos.mjs`、`ui-drive.mjs`、`ui-standalone.mjs`、
4 个 `uiagent-*` —— 它们是**手动工具**而非一次性探针。

### `tools/legacy/`：把被推翻的方案留档

新增 `tools/legacy/`，第一份归档是 `plugin-readme.py`（原 `tools/plugin-readme.py`）。

它想用「补 `README.md`」修插件详情页的「插件声明的详细介绍文件无效」，方向是错的：

1. 官方 `@deepseek-ai/dsh-plugin-detail` 读的是 **`docs/DETAIL.md`**，不是 `README.md`；
2. 包旁的 `README.i18n.yaml` 是**双语区块哈希旁签**，塞 README 会让哈希对不上，
   **反而制造新的「无效」**；
3. 真正该修的是 `tools/runtime/build-runtime.sh` 的两条删除规则，
   以及用 `tools/plugin-docs.py` 把 `docs/` 补回来。

`tools/legacy/README.md` 里写了完整复盘，避免以后有人再走一遍这条路。

### 文档

- `docs/plan/progress.md`：P0/P2 三项转 ✅、P1 三项转 ⛔（D4）、新增 D5/D6 决策；
- `tools/probe/README.md`：清单同步（只剩保留的 9 个），新增清理记录与
  「写新探针的约定」（一次性问题标注「取证后即删」、结论要落进 docs 不靠探针保存）。

### 无行为变更

本版只动 CI 工作流与 `tools/` 下的脚本/文档，`app/` 下 Kotlin 零改动
（`RuntimeFailure` / `pruneParts` / `changelog.py` 已在 `debug.36` 落地）。
装上去与 `debug.36` 行为一致，仅版本号推进 —— 收口的目的是让「发布入口唯一」这件事
有一个可追溯的版本号。

## [0.2.2-rc.5-debug.36] — 2026-11-24
vc=121

### P0：首启失败兜底（用户能看懂 + 知道下一步）

以前运行时准备失败，用户看到的是 `State.Failed("运行时准备失败：rootfs 分片校验失败：part2 sha256=…\njava.io.IOException…")`
—— 既不知道差多少空间，也不知道该点什么。

新增 `RuntimeFailure`（纯 Kotlin，可单测）：把 `IOException` 归类成
`INSUFFICIENT_SPACE` / `CORRUPT_ASSET` / `INCOMPLETE` / `PERMISSION` / `UNKNOWN`，
每类给出「标题 + 说明 + 下一步动作」。示例（空间不足）：

```text
存储空间不足，运行时装不下
解包大约需要 3244 MB，当前可用 812 MB。还差约 2432 MB。
请先腾出空间再重试：删掉旧的录屏/下载/别的 AI 应用都可以；若只是缓存占空间，
可在系统「设置 → 应用 → DSH → 存储 → 清除缓存」（不会删会话与凭据）。
点『重试』会重新解包；已校验通过的分片会复用，不会重新下载。
```

配套：

- `RootfsInstaller` 新增 `internal class Failure(info)`，在空间不足与分片校验失败处抛出；
  继承 `IOException`，不破坏既有 `catch (t: IOException)` 契约。
- `EngineManager` 在 `failStart` 前用 `RuntimeFailure.classify(t, filesDir.usableSpace)`，
  并把 `kind` / `code` / `retryable` / `freeMb` 写进 `EventLog`（事件名 `engine.failed.kind`），
  以后能按失败种类统计，而不是只知道「失败了」。
- 判据细节：`usableSpace` 读到 0 或 -1（系统读不出来）时**不判**「空间不足」，
  避免一批设备永远装不上（沿用 `insufficientSpace` 的既有语义）。

### P0：增量基线只留一版（`parts/` 自动清理）

`RuntimeDelta` 会把下好的分片留在 `runtime/parts/<runtimeVersion>/` 当下一轮增量基线。
只留当前版本是 144 MB，但每换一次 runtime 就多一份 —— 历史上跑几次演练就能堆到 400 MB 以上，
而 `RootfsInstaller.sweepStale` 只扫 `rootfs.staging-*` / `rootfs.old-*`，**碰不到 parts/**。

新增 `RuntimeFiles.pruneParts(partsDir, keep = 1)`：

- 按 **mtime** 保留最新 `keep` 个目录（不是按名字排序 —— `runtimeVersion` 里的哈希没有时间含义）；
- 符号链接目录一律跳过（可能指到用户数据）；
- 删不掉不抛（清理失败不该拖累启动），幂等。

调用点在「stamp 已写、swap 已完成」之后（此时当前基线刚被写过，mtime 最新，必然被保留）。

### P2：CHANGELOG 从提交历史生成

新增 `tools/changelog.py`：按 Conventional Commits 把提交分到
`新增 / 修复 / 性能 / 重构 / 工程 / 测试 / 文档 / 杂项`，标题、日期、`vc=` 按
`tools/app-version.txt` 填好，直接可粘。

```bash
# 有 .git（CI 里）
python3 tools/changelog.py --since v0.2.2-rc.5-debug.35
# 没有 .git
GITHUB_TOKEN=… python3 tools/changelog.py --from-api --since v0.2.2-rc.5-debug.35
# 直接插入 CHANGELOG.md
python3 tools/changelog.py --since v0.2.2-rc.5-debug.35 --write
```

`--since` 支持 tag：API 模式下先把 tag 解成 ISO 时间（`commits?since=` 只认时间，
而 tag 也不是提交标题 —— 第一版就是这么写错的，会静默退化成「最近 100 条」）。

### 修复

- `SHA256SUMS.txt` 只写了 APK 一行：`publish` job 里 `sha256sum` 只算 APK，
  而 `plugins / manifest / 4 个分片 / runtime-chunks` 是 `publish-plugins` job 之后才上传的。
  现在在 `publish-plugins` 末尾用 Release 自带 `digest` 重建全量清单（零下载）后 `--clobber` 上传。
- 删除仓库根目录陈旧的 `app-version.txt`（内容是 `debug.31 / vc116`）：版本唯一来源是
  `tools/app-version.txt`，两份并存只会让人改错文件、版本号静默不生效。

### 测试

`RuntimeS6Test` 从 20 条增到 **27 条**，新增覆盖：失败分类 4 条
（空间不足含精确 MB、实测值优先于消息、包损坏/不完整/权限可区分、已分类不重复分类）、
`pruneParts` 3 条（按 mtime 只留最新、不跟随符号链接、缺目录与 `keep=0` 的容错）。

### 工程

- 单测已并入 `apk.yml` 的出包路径（`debug.35` 起）：单测挂了就不出包。
  本轮它两次拦下真问题 —— 一次是测试里的 `\n` 被三层转义吃成真换行（Kotlin 语法错误），
  一次是 4 条断言比较 `Info` 却断言 `Kind`（漏 `.kind`）。这两次如果没并进门禁，
  都会直接出包发出去。

## [0.2.2-rc.5-debug.35] — 2026-11-24
vc=120
### 工程：单测提到出包路径上（单测挂了就不出包）
单测原来只跑在 `compile.yml`（PR 快速反馈），而真正出包的 `apk.yml` 不跑 ——
`RuntimeS6Test` 因此红了两天没人发现。本版把单测插到 `assembleSystemDebug` 的
「编译门禁（engine）」之后：

```yaml
      - name: 单元测试门禁（app 单测，含 S6 回归）
        run: bash ./gradlew :app:testSystemDebugUnitTest --console=plain --stacktrace
      - name: 单测报告（失败时也上传）
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: app-unit-tests
```

实证（run `45328267758`）：step16 / step17 均 `success`，artifact `app-unit-tests`
6,280 B；step29「发布到 Release」仍 `skipped`，不会误发。

### 仓库卫生：删掉会误导人的旧版版本文件
仓库根目录还留着 `app-version.txt`（内容是 `0.2.2-rc.5-debug.31` / `vc 116`），
但版本唯一来源早就迁到 `tools/app-version.txt`，所有工作流（`apk.yml` /
`publish-apk.yml`）也只读 `tools/` 下那份。根目录这份已删除 —— 否则改错文件
会让版本号静默不生效。

### 文档
- `docs/plan/progress.md`：全景进度、决策 D1/D2/D3、10 条问题台账、P0/P1/P2 待办；
- `docs/agents/runtime-delta.md`：P2 设计 + 3 次演练 + Atom 改造 + 真机取证方法；
- `docs/agents/plugin-data-repair.md`：升级/重建 runtime 后两类数据失效的判定与修复；
- `docs/agents/mobile-ui.md`：16dp 三列表、标题 `padding-left` 根因、幂等纪律。

### 无行为变更
本版只动 CI 与仓库文件，`app/` 下 Kotlin 代码零改动（`purgeLegacy` 与 Atom
增量已在 `debug.34` 落地）。装上去与 `debug.34` 行为一致，仅版本号推进。

## [0.2.2-rc.5-debug.34] — 2026-11-24
vc=119
### 运行时增量（P2）：不再依赖 GitHub API 配额
旧实现用匿名 `GET /repos/…/releases?per_page=10` 找带 `runtime-chunks.json` 的 Release。
匿名配额只有 **60 次/小时/出口 IP**（全网共享），打空时返回 403，却被误报成
「没找到带 runtime-chunks.json 的 Release」——用户侧看到的就是「检查更新失败」。

本版改走 **`releases.atom` + 固定下载前缀**：

```text
1) GET https://github.com/<repo>/releases.atom            ← 无认证、不严格限流
   解析前 5 个 tag（可跳过只挂 APK 的版本）
2) https://github.com/<repo>/releases/download/<TAG>/runtime-chunks.json
3) 资产名直接来自清单 files.keys  https://github.com/<repo>/releases/download/<TAG>/<name>
```

配套：清单在探测时已下载（`chunksText` 复用，少一次请求）；`RuntimeRelease` 新增
`baseUrl` / `chunksText`；`planDelta` 在 `assets` 为空时按 `baseUrl` 拼；
新增 `lastReleaseError` 把真实失败原因带进 `message`。
### 运行时清扫：保住 `termux/home` 用户数据
`RuntimeFiles.purgeLegacy` 原来把整个 `termux` 删掉，会连用户在 `termux/home` 里的
自定义环境一起删。现在只删 bionic 时代的 `termux/usr`，`termux/home` 保留；
返回值仍含 `"termux"`，两次调用幂等。（`RuntimeS6Test` 一直红的就是这条，现已转绿。）
### 移动端 UI 插件 1.1.0-237
- 插件详情页可读（`docs/DETAIL.md` 随 runtime 构建）；
- 插件页三个列表左右 16dp；导航标题左对齐（`padding-left` 52px → 0）；
- 补丁改 `MutationObserver + requestAnimationFrame`，首帧即生效，标题不再「向左瞬移」。

## [0.2.2-rc.5-debug.33] — 2026-11-24
vc=118
### 运行时：插件详细介绍真正带进 runtime
上一版修掉了一条规则，但 `*.md` 那条还在删 `docs/DETAIL.md`，实测 `debug.32` 的 rootfs：
**16 个包有 `docs/` 目录，`detail_md=0`，只剩 `preview.svg`** ⇒ 详情页依旧报无效。
本版把两条规则都修齐：

```bash
# ① 文件规则：豁免 README 与 docs/ 下的所有 md
find "$ROOTFS/opt/dsh/node_modules" -type f \( -name '*.map' -o -name '*.md' -o -name '*.markdown' \) \
  ! -name 'README.md' ! -name 'readme.md' ! -path '*/docs/*' -delete
# ② 目录规则：只删 test/tests/__tests__/example/examples（docs 已不在列表里）
```

⇒ 本版构建出的 runtime **自带 `docs/DETAIL.md` / `DETAIL.zh.md` / `preview.svg`**，
重装 APK 或重建 rootfs 都不会再丢，不必手工补。
### 文档
- 新增 `docs/agents/plugin-data-repair.md`：升级 / 重建 runtime 后两类数据失效的排查与修复——
  ① `docs/*.md` 被删 ⇒ 详情页「详细介绍文件无效」（含设备侧判定与应急补命令、
  哪些包本来就没有 `docs/`）；
  ② profile 里第三方插件变成 PRoot `.l2s` 死链 ⇒ 「未运行 / 包不可用」
  （判定：`ls -la` 全是软链 + `cat package.json` 为空；修法：从 npm 镜像拉 tgz 重装真实文件；
  验证：`engine.log` 能看到 `已注册 …工具`）。
- 文末附通用排查三条：文件在不在 → 是不是死链 → `engine.log` 认没认，
  以及 `app.log` / `web.log` / `engine.log` 三个日志的分工。

## [0.2.2-rc.5-debug.32] — 2026-11-24
vc=117
### 移动端 UI 插件 1.1.0-237
- **插件详情页恢复可读**：「插件声明的详细介绍文件无效」有两层真因——
  ① `tools/runtime/build-runtime.sh` 删了**整个 `docs/` 目录**（`dsh-plugin-detail` 读 `docs/DETAIL.md`）；
  ② 包旁的 `README.i18n.yaml` 是**哈希旁签**，人手塞的 README 对不上哈希同样判无效。
  修法：构建脚本保留 `docs/`；新增 `tools/plugin-docs.py`（jsDelivr 拉真实 `docs/`，
  `--fallback` 用 description 生成最小 `DETAIL.md`，`--keep-map` 合并清单）。
- **插件页三个列表不再贴边**：实测官方 `SECTION` 宽 394 / left 0，改为抬最外层容器
  （`main,section` 宽 ≥ 90%vw 且 left ≤ 2 → `padding: 0 16px`），列表左缘落到 **16dp**。⚠️ `ul` 加 `padding`
  反而更贴边（只推内容，底色仍铺满），必须改父容器。
- **导航标题左对齐**：父链探针查出官方给 `header` 留了 `padding-left: 52px` 给返回按钮，
  按钮本身又是 flex 子项，叠加把 `H1` 推到 104。归零后 `BUTTON@16 / H1@52`，截图标题行左缘 259px → **90px**。
- **消除标题「向左瞬移」**：补丁从「1.2s 定时器」改为 **MutationObserver + requestAnimationFrame**，
  样式在**首次 paint 之前**生效。逐帧采样验收：`first left=32 padL=0px frame=1`。
  另注：CSS 属性选择器（`header[class*="_moreHead"]`）在 CSS Modules 场景下**不命中渲染**，已弃用。
### 文档
- 新增 `docs/agents/mobile-ui.md`：设计 token 白名单（`bg-elevated` / `bg-subtle` 不存在）、
  详情页两处根因、对齐 6 轮实测表、补丁时机与采样判读、探针与量像素固定套路。

## [0.2.2-rc.5-debug.31] — 2026-11-23
vc=116

### 诊断
- 新增**无屏演练钩子**：`files/runtime/auto-dryrun` 存在时，App 启动 12 s 后自动跑一次
  `RuntimeDelta.checkAsync` → `applyAsync`，结果全部写进 `app.log`。
  用途：不点屏就能验证「清单比对 → Range 下载 → sha256 → staging 原子替换」整条链路；
  文件不存在时完全无行为。演练脚本与实测数据见 `docs/agents/runtime-delta.md`。

## [0.2.2-rc.5-debug.30] — 2026-11-23
vc=115

### 接线（P2 收口）
- `RootfsInstaller.resolveManifest()`：**增量下载的新 runtime 优先**（`files/runtime/parts/<ver>/manifest.json` 最新一份），
  没有再回退 APK assets。`EngineManager` 的 4 个调用点全部改用它 —— 否则下载完永远不被采用。
- `RootfsInstaller.installParts`：拷分片时先找 `files/runtime/parts/<manifest.runtimeVersion>/<asset>`，
  长度与 sha256 都对就直接用（日志 `partN 用增量分片`），否则回读 assets。
- 前端「关于 → 检查更新」接入运行时行：`runtimeDeltaCheck` / `runtimeDeltaState` / `runtimeDeltaApply`，
  弹窗按「安装包 / 界面 / 运行时」三行显示，增量时标注 KB；只补运行时则提示「重启 App 生效」。
  旧 APK 没有这些桥 → 直接跳过（热包可装在 debug.28 上）。

### 说明
- 移动端 UI 插件 `1.1.0-218`。

## [0.2.2-rc.5-debug.29] — 2026-11-23
vc=114

### 新增（P2 客户端段）
- `RuntimeDelta.kt`：runtime 文件级增量的客户端实现。
  - 从 Release 的 `runtime-chunks.json` 取块清单，按 64 KiB 块比对本地旧分片，
    只对变化的块发 HTTP Range（`bytes=off-off+len-1`）；
  - 两道校验：单块 sha256 → 整文件 sha256，任一不符即丢弃；
  - `.staging-<ver>/` 内拼装 → 成功后原子 `rename` 到 `files/runtime/parts/<ver>/`；
  - 无本地旧分片时自动回退**全量**，并把分片保留，供下一次走增量；
  - 三条纪律与热更新一致：**不自动检查/不自动下载、只升不降、校验不过一律丢弃**。
- 桥新增三方法（三层同构）：`runtimeDeltaCheck` / `runtimeDeltaState` / `runtimeDeltaApply`。
- `publish-apk.yml`：发布时把 `rootfs-*.tar.xz` 与 `manifest.json` 一并挂上 Release
  （`RuntimeDelta` 的 Range 请求必须指向 Release 资产）。

### 尚未接线（下一段）
- `RootfsInstaller.installParts` 仍从 APK assets 拷分片；需改成「`files/runtime/parts/<manifest.runtimeVersion>/`
  有就用它」，增量才能真正替掉重装 APK。
- 前端「检查更新」弹窗还没显示运行时行。

## [0.2.2-rc.5-debug.28] — 2026-11-23
vc=113

### 性能（设置页四处加载慢）
- **「关于」后置**：`settings.section` 的 `order` 29 → 201，排在「多模态配置」(order 200) 之后。
- **「开发环境」不再空等 13 秒**：`/api/dsh-android/devenv` 加 60 s 状态缓存 + 并发去重 + 写后失效；
  插件挂载 3 s 后静默预热一次；前端加模块级快照（切走再回来先渲染快照，后台再刷新）。
  真机实测：**13.9 s → 6 ms**（`x-dsh-force: 1` 强制重算 5.7 s）。
- **「内置插件」不再每次重扫**：宿主半把 `pluginInventory.list()` 包一层
  （30 s TTL + 并发去重 + 8 s 硬上限）。官方实现每次调用都重读全部 fiber，
  且对 failed 的 fiber 会 `await fiber.await()` —— 一个插件卡住就拖死整张清单。
- **「插件市场」不再干等 15 秒**：overlay 里给 `plugin-market` 加配置
  `fetchTimeoutMs` 15 s → **3 s**、`cacheTtlMs` 10 min → **1 h**。
  原先两个索引（dshopen.org / jsdelivr）抓不动时，每个都要干等满 15 s 才回落离线目录。

### 说明
- 移动端 UI 插件版本 `1.1.0-214`（走热更新通道，无需重装 APK 也能先拿到前端改动）。

## [0.2.2-rc.5-debug.27] — 2026-11-23
vc=112

### 修复
- **vc111 的修复在设备上没生效**：`tools/mobile-ui-version.txt` 仍是 1.1.0-205，
  而 `client.js` 已改 → 版本戳相同 → `ensureMobileUi` 直接跳过解包，跑的还是有 bug 的旧文件。
  现 bump 到 **1.1.0-206**（这就是为什么改 `mobile-ui` 必须同步 bump 版本号）。

## [0.2.2-rc.5-debug.26] — 2026-11-23
vc=111

### 修复
- **设置页崩在 `settings.section`**：`slot entry crashed … TypeError: template.replace is not a function`。
  原因：「关于」分节用了框架的 `props.t`，而它只支持**字符串模板**；本字典里有
  `(v) => ...` 这类函数值，于是调用时对函数做 `replace` 报错。
  现改为像开发环境分节一样**自己实现 t**（`useMemo` + 自带中英文字典）。

## [0.2.2-rc.5-debug.25] — 2026-11-23
vc=110

### 新增
- **设置 → 「关于」分节**（order 29，排在开发环境 / 运行日志之后）：
  版本号（读 BuildConfig，非手写）、检查更新、允许预发布版、项目地址 / Star / 更新日志 / 许可、
  联系方式与开发者。
- **检查更新弹窗**：检查中 → 检查完成 / 发现新版本；显示 APK 与界面的可更新项与体积。
- **更新历史**：卡片列表（★ 最新徽章 + 绿色「最新」+ 日期 + 摘要 + 展开更多 + 查看发布/下载）。
- 新桥 6 个（三层同构）：`aboutInfo` / `openUrl` / `releasesJson` / `pluginUpdateCheck` /
  `pluginUpdateState` / `pluginUpdateApply`；新增 `ReleaseFeed`（异步 + 10 分钟缓存）。

### 变更（关键）
- **取消自动更新**：启动不再检查/下载热包，只在用户点「检查更新」时联网。
  （真机事故：启动自动拉包把缺 `lib/index.js` 的坏包装上 → 插件挂载失败、界面回退桌面布局、就绪超时。）
- **完整性校验**：`package.json` / `lib/client.js` / `lib/index.js` / `lib/drawer-fix-170.js`
  缺一个就不生效；解到 `.staging-<ver>` → 校验 → 原子替换；坏包移入 `plugins/.rejected/`。
- **支持增量包**：`plugins-mobile-ui-<base>-<ver>.delta.zip` + `plugin-manifest.json`
  （`kind/base/files/deletes`）；基线不符或校验不过则丢弃、保留旧版。

### 配套
- `tools/mobile-ui-version.txt` 1.1.0-203 -> **1.1.0-205**；插件 `package.json` 1.0.6 -> **1.0.7**。

## [0.2.2-rc.5-debug.24] — 2026-11-23
vc=109

### 修复
- `PluginUpdater` 的检查结果在子线程里 **不落盘**（logcat 有、`app.log` 没有）：
  改为把结果回传给 `EngineManager.startPluginUpdateCheck()`，用同一个 `DshLog` 记一行摘要。
  现在 `app.log` 能看到：`插件热更新：已是最新（release=1.1.0-203 内置=1.1.0-203）`。

### 实证（vc108 真机 logcat）
- `11-23 03:32:36.758 I PluginUpdater: 已是最新（release=1.1.0-203 内置=1.1.0-203）`
  —— updater 能读到 Release 资产、能比对版本。

## [0.2.2-rc.5-debug.23] — 2026-11-23
vc=108

### 修复
- `PluginUpdater` 原来用 `android.util.Log`：只进 logcat，**app.log 里一行都没有**
  （同一个坑 vc92 踩过）。改用 `DshLog`，否则线上根本看不到它是否工作。

### 运维
- 版本 `0.2.2-rc.5-debug.23` / vc108。

## [0.2.2-rc.5-debug.22] — 2026-11-23
vc=107

### 新增（P1-b 发布端）
- `apk.yml` 新增「打包插件热更新资产」：把 `assets/mobile-ui.zip` 改名成
  `plugins-mobile-ui-<mobile-ui-version>.zip` 并作为 `plugins-mobile-ui` artifact 上传。
- `publish-apk.yml` 新增独立 job `publish-plugins`：从同一个 run 取该 artifact、
  挂到 Release。这样 `PluginUpdater` 才有官方来源可拉。

### 闭环
改 UI → push → 构建 → 发版 → App 启动时自动拉到热包 → 下次启动生效。
**不再需要重装 161 MB APK**。

## [0.2.2-rc.5-debug.21] — 2026-11-23
vc=106

### 新增（P1-b 第二段：自动更新）
- 新增 `PluginUpdater`：每次启动**后台**查一次 GitHub Release，找 `plugins-mobile-ui-<ver>.zip`，
  版本比内置新则下载到 `files/runtime/plugins/`，**下次启动生效**（本次不动运行中的页面）。
  失败一律静默：没网 / 限流 / 资产不存在 / sha256 不符 → 返回 null，不影响启动。
- 急救开关：`files/plugin-update-disabled` 存在则整个跳过。
- 只保留最新 2 个热包，避免长期占用。

### 修复（自查发现的真问题）
- **只升级不降级**：热包版本必须严格大于内置版本才采用。
  否则「内置已是 1.1.0-206、plugins 里还躺着 204」会把前端倒退回旧版。
- **zip-slip 防护**：解包时 entry 名的 canonicalPath 必须落在 target 内，带 `../` 的条目跳过。

### 已知安全点
- `RuntimeFiles.sweepStale()` 只删 `runtime/rootfs.staging-*` / `rootfs.old-*`，
  **不会**动 `runtime/plugins/`（已核代码）。

## [0.2.2-rc.5-debug.20] — 2026-11-23
vc=105

### 新增（P1-b 第一步：插件热更新机制）
- `EngineManager.ensureMobileUi()` 改为**两源**：优先 `files/runtime/plugins/mobile-ui-<ver>.zip`，
  没有或解包失败则**回退内置 `assets/mobile-ui.zip`**。版本戳按实际来源的版本写，
  热包与内置包的版本变化都能触发重解。
- 新增 `hotMobileUiBundle()` / `cmpVersion()` / `unzipInto()`：选版本号最大的热包、
  逐段比较版本、共用解压实现。
- 日志可区分来源：`已安装移动端 UI 插件（热更新包）… src=mobile-ui-1.1.0-204.zip`
  vs `已安装移动端 UI 插件 … 1.1.0-203`。

### 为什么（账）
- 插件资产原本只存在 APK 的 `assets/`，改一行 CSS 就要重装 **161 MB** APK
  （vc96→vc104 九版每版如此）。热包 ~200 KB，推上去重启即生效。

### 下一步
- `PluginUpdater`（自动从 Release 拉热包）+ 发布端产出 `plugins-mobile-ui-<ver>.zip`。

## [0.2.2-rc.5-debug.19] — 2026-11-23
vc=104

### 变更
- **「未授权」改成纯文字**：去掉边框与底色（与卡片同色），文字色 `#ffb454` → **`#ff6b4a`**
  （与左侧橙红圆点同色）。它仍是 `<button>`，点击区域就是那一格 68px，点它照旧跳系统授权页。
- 几何基准未动（`width 68px` / `box-sizing:border-box` / `padding 5px 9px` / `text-align:right`），
  「已授权」与「未授权」右缘仍逐像素重合。

### 运维
- 版本 `0.2.2-rc.5-debug.19` / vc104；`tools/mobile-ui-version.txt` → 1.1.0-203；插件 `package.json` → 1.0.6。

## [0.2.2-rc.5-debug.18] — 2026-11-23
vc=103

### 修复
- **「已授权」与「未授权」右边缘差 9 CSS px**：`bStatusOn` 缺 `padding`，而按钮有 `padding: 5px 9px`。
  现两者几何完全一致（同宽 68px / border-box / 同 padding / 同右对齐），
  真机像素复核：绿字右缘 1178 与橙字右缘 1178 重合。

### 运维
- 版本 `0.2.2-rc.5-debug.18` / vc103；`tools/mobile-ui-version.txt` → 1.1.0-202；插件 `package.json` → 1.0.5。

## [0.2.2-rc.5-debug.17] — 2026-11-23
vc=102

### 修复
- **字号不统一**：标签行 14px / 「已授权」13px / 「未授权」按钮实际 16px 三档并存。
  根因是 `bStatusBtn` 里写了 `font: "inherit"`——它是含 `font-size` 的简写，排在 `fontSize`
  之后把 13px 顶回了继承值。现统一为 **13px**（只留 `fontFamily: "inherit"`）。
- **右边缘不齐**：未授权按钮由 `textAlign:center` 改 `right` + `box-sizing:border-box`，
  「未授权」与「已授权」的右边缘落在同一条竖线（连 0.5px 边框偏差也一并消掉）。

### 变更
- **圆点颜色跟着状态走**：已授权 = 绿点 `#2f9e44`，未授权 = 橙红点 `#ff6b4a`（不再写死品牌蓝），
  点色与右侧文字色/按钮色一一对应。

### 配套
- `tools/mobile-ui-version.txt` 1.1.0-200 -> **1.1.0-201**；插件 `package.json` 1.0.3 -> **1.0.4**。

### 运维
- 版本 `0.2.2-rc.5-debug.17` / vc102。

## [0.2.2-rc.5-debug.16] — 2026-11-23
vc=101

### 变更
- **「基础权限」五行改成表格式对齐**：右侧状态列固定 68px + 右对齐，
  「已授权 / 未授权」不再跟着标签长短跑，五行落在同一条竖线上；行间加 0.5px 分隔线（末行不画）。
- **按钮文案「去开启」→「未授权」**：未授权项右侧就是那个橙色按钮，点它跳对应系统授权页；
  授权回来后同一格变成绿色「已授权」文字（不可点），位置不变。
- 顺带清掉一条过时注释（tabs 里还写着「Shizuku 排第一」，实际已是「基础权限」第一）。

### 配套
- `tools/mobile-ui-version.txt` 1.1.0-199 -> **1.1.0-200**；插件 `package.json` 1.0.2 -> **1.0.3**。

### 运维
- 版本 `0.2.2-rc.5-debug.16` / vc101。

## [0.2.2-rc.5-debug.15] — 2026-11-22
vc=100

### 变更
- **「基础权限」从独立卡片改为标签页**，与 `Shizuku / ADB / root` **同一排、排在最前**
  （它是另三条通道的前置条件：缺存储/通知，AI 开工前就被卡住）。
  标签行由 3 项变 4 项；桥缺失（gecko）时该项整项不出现，安静退回 3 项。
- 面板内不再重复「基础权限」大标题（标签已表明身份），只留一句说明 + 五行状态 + 未授权项的「去开启」。
- 标签圆点：五项全开=绿，否则=橙。

### 配套
- `tools/mobile-ui-version.txt` 1.1.0-198 -> **1.1.0-199**；插件 `package.json` 1.0.1 -> **1.0.2**
  （client.js 有改动，缓存键必须变）。

### 运维
- 版本 `0.2.2-rc.5-debug.15` / vc100。

## [0.2.2-rc.5-debug.14] — 2026-11-22
vc=99

### 修复
- **「基础权限」卡始终不可见 —— 真因钉死**：能力要三层同时齐（`PageBridge` 接口 / `MainActivity` 实现 /
  `SystemWebHost.SystemPageBridge` 的 `@JavascriptInterface` 手工白名单）。vc96 只补了前两层，
  页面侧 `window.DSHAndroid.basicPermState` 是 `undefined`，client.js 的守卫
  `typeof !== "function"` 直接**静默 return**（`pageDiag` 诊断写在守卫之后，所以三版都是一行日志都没有）。
  本次补 `basicPermState()` / `basicPermOpen(kind)` 两条转发，与 `rootState` / `shizukuState` **完全同构**。

### 未动
- `client.js`、`package.json`(1.0.1)、`tools/mobile-ui-version.txt`(1.1.0-198) 一律不变；
- gecko 侧 `dispatchInvoke` 刻意不加：`basicPermState` 是同步返回值、gecko invoke 是异步，
  加了页面会拿到 Promise 并显示成「全部未授权」（误导）。gecko 上这张卡静默不显示，
  与既有「拿不到桥就不渲染」的约定一致。

### 运维
- 版本 `0.2.2-rc.5-debug.14` / vc99；只改 Kotlin，runtime 未变（设备不重解）。

## [0.2.2-rc.5-debug.13] — 2026-11-22
vc=98

### 「基础权限」卡不显示 —— 按包版本命中的旧编译产物（E+A）
- 根因（高置信）：`@deepseek-ai/dsh-client-modules` 把 `client.js` 编进浏览器 bundle 时按
  **包名@版本** 缓存；`mobile-ui` 的 `package.json` 版本一直是 `1.0.0`，所以只改 `client.js`、
  只 bump `MOBILE_UI_VERSION` 都不会让引擎重新编译 → 服务端文件是新的、页面里没有这段代码。
- 修（E）：`mobile-ui-plugin/dsh-android-mobile/package.json` `1.0.0` → `1.0.1`；
  `MOBILE_UI_VERSION` `1.1.0-197` → `1.1.0-198`。
- 证（A）：`lib/index.js`（host half）启动时打印
  `[dsh-adb] host half: client.js=<路径> bytes=<字节> pkgVersion=1.0.1` → 引擎日志可直接核对。

### 运维
- 版本 `0.2.2-rc.5-debug.13` / vc98。

## [0.2.2-rc.5-debug.12] — 2026-11-22
vc=97

### 「基础权限」卡：位置纠正 + 一条落盘诊断
- 位置：从「当前状态」卡上方挪到**下方**、`S.stack` 首位（Shizuku / ADB / root 标签行之上），与截图标注一致。
- 诊断：`readBasicPerm` 里加 `bridge.pageDiag("基础权限 base=<typeof> state=<raw>")`：
  - `base=function state={…}` → 桥正常，问题在前端缓存；
  - `base=undefined` → 桥没注入；
  - 一行都没有 → 页面跑的还是旧 JS。
- mobile-ui `1.1.0-196` → `1.1.0-197`。

### 运维
- 版本 `0.2.2-rc.5-debug.12` / vc97；缓存策略待定（本轮不动缓存）。

## [0.2.2-rc.5-debug.11] — 2026-11-22
vc=96

### 「特权权限」页新增「基础权限」卡（5 项）
- 原生：`PageBridge.basicPermState()` / `basicPermOpen(kind)`；`MainActivity` 实现
  存储、悬浮窗、电池优化豁免、通知、无障碍五项状态与对应系统页跳转（`Environment.isExternalStorageManager`、
  `canDrawOverlays`、`isIgnoringBatteryOptimizations`、`areNotificationsEnabled`、`ENABLED_ACCESSIBILITY_SERVICES`）。
- 页面：`mobile-ui` 在「特权权限」分节**顶部**渲染该卡；未授权行右侧「去开启」直接跳系统页，
  回到页面（`focus` / `visibilitychange`）自动重取状态。
- gecko 内核：`dispatchInvoke` 白名单**刻意未加**这两条 → 该卡在 gecko 上安静不显示（不误导、不报错）。
- mobile-ui 版本 `1.1.0-195` → `1.1.0-196`。

### P4（免 proot 直启）：**冻结**
- 三条路全部真机验过（`docs/plan/perf-incremental.md` §7.6 / §7.7）：
  rootfs loader → error=13；jniLib loader + rootfs glibc → loader 秒退；
  第三条需整套 glibc 进 jniLibs + `patch-dynstr`，成本 ≈ 再造一个 proot 级工程。
- 结论：**收益 26 s 不值得这份长期维护成本**，数据留档，主线转向 P1/P2。

### 运维
- 版本 `0.2.2-rc.5-debug.11` / vc96。

## [0.2.2-rc.5-debug.10] — 2026-11-22
vc=95

### P4-a′ 修复：direct 刚 spawn 就被误判「未就绪」（3 ms）
- 现象（vc94 真机）：`direct.spawn argv0=…/lib/arm64/libld-linux.so`（**exec 权限已过**），
  紧接着 `direct 未就绪（alive=true, 3 ms），回退 proot`。
- 根因：回退判断用的 `awaitToken()` 等的是**实例级** `readyOrEof` latch；同一 host 上一个
  `startCommand`（proot 探测命令）的 drain 线程 EOF 时 countDown 了它 → 新 direct 进程刚起就被判成
  「已就绪但没 token」。
- 修法：direct 分支改为**独立轮询** `tokenUrl` + `process.isAlive`（50 ms 一跳），不再依赖共享 latch。

### 运维
- 版本 `0.2.2-rc.5-debug.10` / vc95。

## [0.2.2-rc.5-debug.9] — 2026-11-22
vc=94

### P4-a′：loader 迁入 jniLibs（绕开 untrusted_app 的 exec 禁令）
- 根因（vc93 真机）：App 进程 execve rootfs 里的 `ld-linux-aarch64.so.1` → `error=13, Permission denied`；
  同机同 uid 的 `run-as` 探针却能跑，**差别只在 SELinux 域**（Android 10+ 不让 `untrusted_app`
  执行 app data 目录里的文件）。
- 做法：`build-runtime.sh` 把 rootfs 里的 loader 另存一份到 `jniLibs/<abi>/libld-linux.so`
  （203,968 B，APK 仅 +0.2 MB）；`DirectLaunch.loaderPath()` 改为**优先**取
  `nativeLibraryDir/libld-linux.so`，rootfs 那份只留给探针。
- 原理：loader 是**解释器** —— 内核只 execve 它，`node` 由它 mmap 加载，因此 node 继续留在
  rootfs（123 MB 不进 APK），也不会触发对 node 的 execve 检查。
- 判据：`launch: direct=on` → `direct=on token ready in N ms` → `engine.ready runtime=direct`（health=401）。

### 运维
- 版本 `0.2.2-rc.5-debug.9` / vc94；`files/direct-enabled` 开关语义不变（默认关）。

## [0.2.2-rc.5-debug.8] — 2026-11-22
vc=93

### P4-a 修复：direct 路径必须可观测
- vc92 的 direct 日志走 `android.util.Log`（只进 logcat，被系统缓冲冲掉）——真机复测时「direct=on 之后一片空白」，原因就是**日志不可见**而不是没跑。现改为 `DshLog` 落盘（8 处）。
- 新增 `direct.spawn pid=… argv0=…`（`ProcPid.of` 取不到 pid 时显示 `?`）。
- direct 分支补 `ensureGuestNetworkConfig()`：不走 proot 的 bind，也同样要可用的 `resolv.conf` / `hosts`。
- 修掉一处 Kotlin 编译隐患：字符串模板里内嵌 `"?"` 是非法的，改成字符串拼接。

### 运维
- 版本 `0.2.2-rc.5-debug.8` / vc93；`files/direct-enabled` 开关语义不变（默认关）。

## [0.2.2-rc.5-debug.7] — 2026-11-22
vc=92

### P4-a：direct（免 proot）直启落地 —— **默认关，需开关**
- 新增 `runtime/DirectLaunch.kt`（149 行，纯 JVM）：`enabled / failed / markFailed / loaderPath / unavailable / plan`。
- `ProotHost`：`launch()` 新增 direct 分支（仅 `profile=web` 且 `command=null`）；`spawnDirect()` 用
  `ld-linux-*.so.* --library-path … node …/bin.js --profile web [--patch …] web --host 127.0.0.1 --port 0 --no-open`。
- `start()` 新增回退：25 s 宽限内拿不到 token 行 → `destroyForcibly` + 写
  `files/direct-failed-<runtimeVersion>` + 重走 proot（同一 runtime 不再试）。
- 三道闸：`files/direct-enabled` 存在才尝试；失败标记按 runtimeVersion 固化；工具命令（`startCommand`）恒走 proot。
- 埋点：`launch: direct=on …` / `direct=off reason=…` / `direct=on token ready in N ms` /
  `direct 未就绪（alive=…），回退 proot`；`engine.ready` 的 `runtime` 字段与事件名按实际取值（`direct`/`proot`）。
- 依据：真机探针 loader 直起 node 到 `dsh web:` **6.5 s**，proot 同口径 **32.6 s**（`docs/plan/perf-incremental.md` §7）。

### 运维
- 版本 `0.2.2-rc.5-debug.7` / vc92。

## [0.2.2-rc.5-debug.6] — 2026-11-22
vc=91

### P3-c：解包进度单调（显示层 bug，vc89 引入）
- 现象：进度条在 **3X% 与 6X% 之间反复横跳**。
- 原因：`installParts` 四线程各自回报「已完成片之和 + **本线程**片内 `pr.done`」，线程交替上报时两个量互相打架。
- 修法：每线程只把自己片内的**增量**累进共享 `AtomicLong`（并补尾部余量）；`EngineManager` 再把百分比夹成**单调不减**。
- 影响面：**仅显示**，不影响解包结果与启动。

### 运行日志界面：上滚不再被拽回底部
- 现象：`LogViewerActivity` 每 2 s 刷新一次，刷新即 `setSelection(最后一条)`，用户翻历史时被反复拉回最新。
- 修法：刷新前记 `wasAtBottom` 与锚点（`firstVisiblePosition` + 首行 `top`）；**原本在底部**才继续跟随，否则 `setSelectionFromTop` 把那一行钉回原位。
- 配套：`LogAdapter.hasStableIds() = true`（`getItemId` 已是 `seq`），插入新行时历史行不串位。

### 运维
- 版本 `0.2.2-rc.5-debug.6` / vc91。

## [0.2.2-rc.5-debug.5] — 2026-11-22
vc=90
### P3-bis：减条目（并行解包没达预期的正解）
- 实测：分片四线程只把解包从 **85.6 s → 77.4 s**（-9.6%）——瓶颈是设备的小文件元数据吞吐，加线程无效。
- 改为删「运行时永不需要」的文件：`.d.ts`/`.d.mts`/`.d.cts` **16,196 个 / 51.3 MB**，包内 `src/**/*.ts` **12,147 个 / 115.3 MB**（两者占 `node_modules` 条目 **37%**）。
- 风险：node 只加载 `lib/*.js`（`.ts` 需 loader，`.d.ts` 只是类型）；sourcemap 已在更早的 prune 阶段删除。

### P-7 补完
- `deleteTree` 再加 `visitFileFailed` 兜底：不可遍历/不可读的目录不再让整次清扫失败。

### 运维
- `profiles/web/package.json` 里残留的 `dsh-open-market` / `dshmarket` bundle 引用已清除（未安装 → 每次启动刷两条 warning）；市场入口仍由 `market.patch.yml` 的 `dsh-android-market` 提供。
## [0.2.2-rc.5-debug.4] — 2026-11-22
vc=89
### P3：分片并行解包
- 构建期按顶层目录切 4 片：`rootfs-arm64-v8a.tar.xz`（./opt，88% 条目）+ `rootfs-part1`（./usr）+ `rootfs-part2`（./var ./etc）+ `rootfs-part3`（其余顶层）；manifest 新增 `rootfsParts[]`。
- 运行期：`RootfsInstaller.installParts()` 四线程并行解到同一 staging（单片失败即整体失败，单片回退仍走原单包路径）；日志 `stage copy(parts=…)` / `stage extract(parts=…)`。
- 依据：单 tar 流是顺序的，无法并行；实测单线程解 7.5 万文件 85.6 s，CPU 只占 11%。

### P-7：旧 rootfs 清不掉
- `RuntimeFiles.deleteTree()` 现在 `preVisitDirectory` 里先 `chmod u+w+x`，并对单个文件的删除失败做兜底重试；`postVisitDirectory` 不再抛错。
- 原因：rootfs 里有 0555 目录（如 `/system`），删除其子项需要目录可写，否则 `AccessDeniedException` 会让整次清扫失败、残留 `rootfs.old-*`。
## [0.2.2-rc.5-debug.3] — 2026-11-22
vc=88
### 修复
- **P0 埋点落盘**：`RootfsInstaller` 用的是 `android.util.Log`（只进 logcat），而 app.log 只收 `DshLog` → vc87 的三段埋点在日志里**看不到**。本版改为 `DshLog.i("DSH", ...)`，日志与诊断包可直接读到 `stage copy / stage sha256 / stage extract`。

### 附带实测（vc87 → vc88 基线）
- APK **185.8 → 162.8 MB**（P-1 删除 apt 二进制缓存生效，`rootfs.tar.xz` 170.4 → 147.5 MB）。
- 首启（含重解）`engine.ready` **161,994 → 147,052 ms**（-15 s，copy 少 23 MB、写盘少 100 MB）。
- 已知遗留：`files/runtime/rootfs.old-*` 清理失败会在日志里报 `启动清扫失败`（体积很小但目录残留），留待 P6 双槽方案一并收。
## [0.2.2-rc.5-debug.2] — 2026-11-22
vc=87
### 优化（首刀：零架构变更）
- **P-1 免费赎身**：`tools/runtime/build-runtime.sh` 的 prune 补删 `var/cache/apt/pkgcache.bin` 与 `srcpkgcache.bin`（各 50 MB 原始 / 11 MB xz，合计 22 MB = rootfs.tar.xz 的 12.4%）→ rootfs 与 APK 各约 **-22 MB**。
- **P0 启动埋点**：`RootfsInstaller.ensureLocked` 新增三段日志 —— `stage copy: <bytes> in <ms>`、`stage sha256: <ms>`、`stage extract: <ms>`；配合已有的 `engine.ready` / `loadEvent` / `notifyUiReady`，启动链初次可分段度量。

### 为什么现在才加（实测依据）
- 设备解包 **106 s**，而同一台机上 `xz -dc` 全量解压仅 **11.7 s**、顺序写 1.2 GB 仅 **12.7 s** → CPU 只占约 11%，瓶颈是 **75,624 个文件的逐文件创建**（`opt/dsh` 58 88% 条目 / 57% 体积）。
- rc.3 → rc.5 两版 tar 仅差 **20,480 B**、**新增 0 文件 / 修改 390 文件 / 内容相同 90.60%**，其中 **100.38 MB** 是 apt 缓存 → 删掉后真实差异仅 **6.67 MB**。
## [0.2.2-rc.5-debug] — 2026-11-22
vc=86
### 引擎升级（`0.2.2-rc.3` → `0.2.2-rc.5`）
- 引擎 `@deepseek-ai/dsh` **0.2.2-rc.5**；node `24.22.1` / pnpm `11.28.5` 与 rc.5 的 `engines` 要求一致；`native/` 侧 **0 变化**。
- 补丁：6 个 patch 对 rc.5 **全部可原样套用**（4 个包 `lib` 逐字节相同，`dsh-llm` 仅 1 行偏移自动吸收）；`pins.json` 新增 `0.2.2-rc.5` 节。
- `apk.yml` 删除写死的 `DSH_VERSION`，引擎版本**只由 `tools/engine-version.txt` 单一来源提供**；`REL_TAG` → `v0.2.2-rc.5-debug`。
- `sign-upgrade-apk.yml` 的 runtimeVersion 断言 → `dsh0.2.2-rc.5-`。

### rc.5 能力增量（引擎层全量继承）
- **web 搜索自动路由**：DeepSeek 模型会话走旧版 Messages 搜索（不计次费，按 token 计费，日志追加 `web/deepseek-search-llm-request`），其他路由走 DeepSeek Search API。
- LLM 错误分类（`dsh-llm/src/error.ts`）与 DeepSeek 翻译层（`llm-deepseek/src/translate.ts`）。
- 插件 API 目录（`tool-cordis` api-catalog）。
- 官方 `docs/upgrade-guide` 仅覆盖到 `v0.2.2-rc.4`；rc.5 无破坏性变更说明。

### 已知
- 引擎版本变化会让 `runtimeVersion`（含 `runtime/patches` 全部文件 sha）变化 ⇒ **升级后必重解一次 rootfs（~110 s）**，`files/home/.dsh` 与会话不受影响。

## [0.2.2-rc.3] — 2026-11-22
vc=85
### 重新发布（发布线重开）
- **内容等于 `0.4.1`**（单宿主 PRoot / targetSdk 35 / 包名 `com.dsh.android` / 引擎 `@deepseek-ai/dsh@0.2.2-rc.3`），仅**改名重发**；
- versionName **0.2.2-rc.3** / versionCode **85**；与 `0.4.1`（vc84）同签名，可覆盖安装；
- 发布线收敛：Release 只保留 `v0.2.2-rc.1` / `v0.4.2` / `v0.4.3` / `v0.2.2-rc.3`，其余 26 个历史 Release 与 tag 已删除；
- `v0.4.1` 已从 Release 下线，本机 `/sdcard/Download/dsh-rc3/upgrade/r041b.apk` 为唯一副本。
### 已知
- 历史 `0.2.2-rc.3`（vc54）已下线，同名 tag 重建指向本次提交（vc85）。

## [0.4.1] — 2026-11-22
vc=84

### 包名回到 `com.dsh.android`（新包名 `io.github.ccch1mneyyy.dsh` 不再使用）

| 项 | 0.3.x | 0.4.1 |
|---|---|---|
| system `applicationId` | `io.github.ccch1mneyyy.dsh` | **`com.dsh.android`** |
| gecko `applicationId` | `io.github.ccch1mneyyy.dsh.webview` | **`com.dsh.android.webview`** |
| `namespace` | `com.dsh.android` | 不变 |

**为什么能这样切**：包名与 targetSdk、与单运行时重构完全解耦 —— 只改 `applicationId`，
代码与运行时一处都不用动。

**代价（必须知道）**
- 覆盖安装要求「同包名 + **同签名**」。历史旧包若不是本仓库证书（`79d0dab6…dc96`）签的，
  装的时候仍会 `UPDATE_INCOMPATIBLE` —— 必须先「导出 → 卸载 → 安装 → 导入」。
- 0.3.x 的数据在 `/data/data/io.github.ccch1mneyyy.dsh/`，要导回：
  **迁移向导已改为检测该包名**，提示三步走。
- `KNOWN_PACKAGES` 仍含 4 个 id，导出→导入两个方向都通。

### 同步
- `tools/` 下开发脚本与 `mockall*.patch.yml` 的包名一并切回；
- `docs/agents/constraints.md` 记录决定与代价。

> 版本号选 `0.4.1` 而不是 `0.4.0`：`CHANGELOG` 里已存在历史上的 `## [0.4.0] — 2026-10-23`，避免重名。

## [0.3.6] — 2026-11-22
vc=83

### 迁移向导文案跟着**存储态**走
`0.3.3` 的向导只说「打开旧版导出」，但没说导出会落到哪 ——
在未授予「所有文件访问」时，备份落在 `Android/data/<包名>/files/Download`，
**卸载旧包会把它一起删**（`.14` 的坑）。

现在向导分两种文案：

| 存储态 | 第 ① 步文案 |
|---|---|
| 已授予所有文件访问 | 打开旧版 →「导出数据」（会存到 `/sdcard/Download`，卸载不删） |
| 未授予 | 先在本版授予「所有文件访问」再导出；否则备份会落在 `Android/data` 下，卸载旧包会一起删 |

### 文档
`docs/agents/constraints.md` 新增「**包名可以回退，但要算清代价**」：
覆盖安装要求「同包名 + 同签名」；回退包名等于让 `0.3.x` 用户的数据再迁移一次
（`KNOWN_PACKAGES` 已支持 4 个 id 双向导入）。

### 判据
```text
未授予（默认）：urandom 触发向导 → 第①步含「先在本版授予「所有文件访问」」
已授予：        第①步为「会存到 /sdcard/Download，卸载不删」
```

## [0.3.5] — 2026-11-22
vc=82

### 修复：导出的备份可能落进「卸载即删」的私有目录
`LogContext.publicExportDirOrNull()` 用 `WRITE_EXTERNAL_STORAGE` 判定能否写公共 Downloads ——
但 targetSdk ≥ 29 且无 legacy 时，该权限在系统侧**恒为未授予**（本机实测 `granted=false`）。
于是导出**永远**退到 `Android/data/<包名>/files/Download`，卸载/清数据即被删 ——
这正是「备份随卸载消失」的真实成因。

**改法**
- API 30+ 用 `Environment.isExternalStorageManager()`（「所有文件访问」）判定；
  低于 30 保留旧的 `WRITE_EXTERNAL_STORAGE` 判定。
- 落点打一行日志：`导出落点：公共 Download…` / `导出落点：私有目录 <path>（卸载会删）`。
- 启动时打 `存储态：isExternalStorageManager=true/false`，并注明 guest 的 `/sdcard`
  是真手机存储还是 app 私有副本。

### 判据
```text
未授予：日志「存储态：… false（guest /sdcard = app 私有副本）」
        导出 → 「导出落点：私有目录 …（卸载会删）」
已授予：日志「… true（guest /sdcard = 真手机存储）」
        导出 → 「导出落点：公共 Download」，文件在 /sdcard/Download
```

## [0.3.4] — 2026-11-22
vc=81

### 修复：设置 → 开发环境 显示「无法获取状态（引擎插件未激活？）」
**根因**（P4 换包名 + P3 去 Termux 的两处遗留叠加）：

1. 宿主 `ProotHost` **从未注入 `DSH_FILES`**；
2. 插件 `mobile-ui` 的兜底常量写死了旧包名 `com.dsh.android`。

于是插件拼出的 `/data/user/0/com.dsh.android/files/dsh-env.mjs` 根本不存在，
`spawn` 失败 → 返回 null → UI 显示「无法获取状态」。

**真机对照**：在 guest 内直接跑 `dsh-env.mjs status --json` 是**成功**的
（`exit=0`，返回完整 JSON，`builtin.node=v24.22.1`、`totalMb=363`）——
说明脚本本身没问题，纯粹是插件定位不到它。

**改法**
- `ProotHost` 注入 `DSH_FILES=<filesDir canonicalPath>`；
- 插件兜底改为 `DSH_FILES → dirname(dirname(DSH_HOME)) → cwd`，
  并删除 `termux/usr/bin/node` 分支（P3 之后那条路已不存在）。

### 工程化（B）
`publish-apk.yml` 增加 **versionCode 严格递增**校验：与上一个正式 release 比较，
不递增直接失败（防止旧版本被重新打 tag 覆盖线上产物）。读不到历史值时跳过，不阻塞首发布。

### 文档（R3）
`docs/agents/verification.md` 顶部加「历史文档（0.3.0 起不适用）」标注 ——
bionic / Termux 双宿主时代的验收步骤已在 P2/P3 删除，只作历史对照。

### 判据
```text
设置 → 开发环境：能看到 6 组（Node/Python/SSH/Java/Rust/Go）与「已用 N MB」
日志不再出现 `devenv status 失败`
```

## [0.3.3] — 2026-11-22
vc=80

### 新增：迁移向导（换包名不再「静默丢数据」）
P4 换包名后，旧包 `com.dsh.android` 与本版是**两个独立应用**：数据不通用，
卸载旧包会带走它的会话/凭据/引擎数据 —— 而此前界面上**没有任何提示**。

启动时检测旧包是否还在，在且本版**还没有会话数据**时弹一次三步向导：

```text
① 打开旧版 →「导出数据」
② 回到本版 →「导入数据」选刚导出的 zip
③ 确认会话都在，再卸载旧版
```

按钮：`打开旧版` / `稍后` / `不再提示`（后者写 `dsh_migration.dismissed`）。
本版已有 `home/.dsh/sessions` 时直接跳过，不打扰已迁移完成的用户。

### 调试入口（验收用）
```bash
adb shell am start -n io.github.ccch1mneyyy.dsh/com.dsh.android.MainActivity \
  -a com.dsh.android.action.MIGRATION_HINT --ez force true
```

### 判据
```text
有旧包 → 启动即弹「检测到旧版 DSH」，日志 migration 相关行
无旧包 → 不弹（绝大多数用户）
本版已有会话 → 不弹（日志「迁移向导跳过：本版已有会话数据」）
```

## [0.3.2] — 2026-11-22
vc=79

### 新增：全面屏有了用户入口（桌面长按快捷方式）
在此之前 `fullscreen` **只能**由模型调 `statusbar` 工具开启，用户想自己切一下没有任何
入口。现在长按桌面图标有两个动作：

```text
全面屏：开   → SystemBarAppearance.fullscreen = true
全面屏：关   → false
```

等价的命令行（验收用，也可自动化）：

```bash
adb shell am start -a com.dsh.android.action.FULLSCREEN \
  -n io.github.ccch1mneyyy.dsh/com.dsh.android.MainActivity --ez enable true
```

实现：`res/xml/shortcuts.xml` 两个 shortcut（`singleTask` 下走 `onNewIntent`）→
`MainActivity.handleFullscreenIntent()` → `SystemBarAppearance.apply(...)`，
与 `statusbar` 工具改的是**同一个字段**（会落盘、重启仍生效）。

### 判据
```text
am start -a com.dsh.android.action.FULLSCREEN … --ez enable true
  → 日志「快捷方式：全面屏=true」+「内容让位：top=0」
--ez enable false
  → 「内容让位：top=<状态栏高度>」
```

## [0.3.1] — 2026-11-22
vc=78

### edge-to-edge 加固
- 顶部让位改为 `systemBars() or displayCutout()` 的**并集**：只取 `systemBars()` 时，
  挖孔/刘海机型上状态栏高度可能小于安全区，页面标题会钻进孔里。
- 键盘：`ime()` 高度变化时打一行日志（`键盘弹出：ime=…px，底部让位=…` / `键盘收起`），
  真机上不接电脑也能从日志判读让位是否正确。

### 文档
- `docs/plan/…`：补「旧包 `com.dsh.android` 消失」的**归因结论** —— 用户手动卸载，
  与本工程清理逻辑无关（`purgeLegacy` 只动 `files/` 内 runtime 目录，从不 `pm uninstall`）。
  同时固化「换包名 = 新安装、旧数据不继承，删旧包前必须先导出」。
- `docs/agents/constraints.md`：insets 取并集的规则 + 键盘日志约定。

### 判据
```text
grep "键盘弹出" app.log   → ime>0 时出现一行，且底部让位 = ime（≥ 导航栏高度）
挖孔机：内容顶边 ≥ 挖孔安全区高度
```

## [0.3.0] — 2026-11-22
vc=77

**首个正式版**：`0.2.2-rc.1` 的 Android 移植完成单运行时架构重构后的定版。
预发布线 `0.3.0-refactor.0` … `0.3.0-refactor.21` 的改动全部收在本版内。

### 架构（P0–P6）

| 阶段 | 结果 |
|---|---|
| P0 | 基线快照（111 文件 / 3.2 MB + SHA256SUMS） |
| P1 | `libproot.so` / `libproot-loader.so` / `libtalloc.so` / `libandroid-shmem.so` 收进 jniLibs；`.dynstr` 等长原位改写（`patch-dynstr.py`），不用 patchelf |
| P2 | 单宿主化：删 `EngineHosts` / `TermuxBionicHost` / `ProotGlbcHost` / `EngineBootGate`（全零调用方） |
| P3 | 运行时去 Termux：13 处 `IS_PROOT` 双分支、`$PREFIX` 候选、三个前缀修补函数全删；`purgeLegacy`（删而不归档）+ `swapIn` 启动清扫 |
| P4 | 包名 `com.dsh.android` → `io.github.ccch1mneyyy.dsh`（只改 `applicationId`，`namespace` 不动） |
| P5 | targetSdk 29 → 30 → 34，逐档真机验；根治「`/data/user/0` 与 `/data/data` 两套前缀」 |
| P6 | bionic 出包链清零（`android-release.yml` / 7 个构建脚本 / `bootstrap-required.txt`）；引擎版本改单一来源 `tools/engine-version.txt` |

### 能力与修复

- **targetSdk 35**：系统强制 edge-to-edge，改用 `setDecorFitsSystemWindows(false)` +
  真实 `WindowInsets` 让位（`webContainer` padding），系统栏区域底色由 window 背景提供。
- **解包进度可见**：`State.Extracting` 接线（copy 0–30% / extract 30–98%）、
  `.xz` 已读字节做分母、通知权限推迟到 `UiStage.UiReady`（不再遮住进度）。
- **冷启 `HTTP=-1`**：健康探测改 20 s 窗口重试，失败文案带「试了 N 次 / 最后错误」。
- **工作区选择器**：`$HOME` 由宿主注入 `filesDir/home`、`home` 整体 bind、
  `/root` 下建兼容入口 —— 对话框可见「手机存储 / 下载 / 应用目录」三行并可进入。
- **数据迁移**：换包名后导出→清数据→导入实测通过；`exportResultText` 新增
  「卸载或清除数据会一起删掉备份」告警。

### 真机判据（全部实测）

```text
冷启          engine.ready × 3 连跑，engine.failed = 0
edge-to-edge  内容让位 top=152 == dumpsys statusBars [0,0][1280,152]
全面屏        top=0，--dsh-android-system-top = 47px（=152/3.2）
解包进度      10%→30%(copy)→40→52→61→74→80→93→100%，112.5 s 到 ready
选择器        ENTER_OK 手机存储=67 / 下载=32 / 应用目录=13
```

## [0.3.0-refactor.21] — 2026-11-22
vc=76

### targetSdk 35：edge-to-edge 改造（系统强制，必须自己让位）
API 35 起：`decorFitsSystemWindows` 恒为 false，`statusBarColor`/`navigationBarColor`
的赋值**被忽略**。原实现依赖「系统自动避开系统栏」，失效后表现为标题被时钟压住。

**改法**
- `MainActivity.enableEdgeToEdgeCompat()`：`setDecorFitsSystemWindows(false)` +
  `setOnApplyWindowInsetsListener(binding.root)`，`systemBars()` / `ime()` 的真实 insets
  落到 `webContainer` 的 padding；**全面屏时让位为 0**。
- 系统栏区域颜色改由 **window 背景** 提供（`applyPageBackground` 的 `setBackgroundDrawable`）。
- `statusBarHeightPx()` 首选运行期 `insetTopPx`（根治 vc19「整行下移」的物理/CSS 像素混用）。
- 键盘走 `ime` inset（edge-to-edge 下 `adjustResize` 不生效）。

### 判据
```text
内容顶边 y == 状态栏高度；全面屏时 == 0
键盘弹出：内容上移，输入框不被遮挡
```

## [0.3.0-refactor.20] — 2026-11-21
vc=75

### 修复（第三层，最终）：引擎进程的 `$HOME` 一直是 `/root`
vc74 截图：对话框路径框写着 **`/root/`**、下面空。查 `/proc/<proot pid>/cmdline`：

```text
HOME=/root
DSH_USER_HOME=/data/data/io.github.ccch1mneyyy.dsh/files/home
```

**根因**：`runtime/manifest.json` 的 `launch.argv` 是

```text
/usr/bin/env -i HOME=/root USER=root … DSH_HOME=/root/.dsh … {GUEST_ENV}
```

`env -i` 之后逐条 `KEY=VALUE` **后者覆盖前者**。`DSH_HOME` 早就在 `{GUEST_ENV}` 里
覆盖了（所以会话/凭据一直在 `files/home/.dsh`，没丢），但 **`HOME` 从没被覆盖** ——
引擎进程的 `$HOME` 始终是 `/root`；`dsh-env.mjs` 只影响它 spawn 的子进程。

**改法**
1. `ProotHost` 的 `{GUEST_ENV}` 里补 `HOME=<filesDir/home>`。
2. 兼容层：客户端把上次浏览路径记在 localStorage，老用户升级后**仍会跳 `/root`**，
   所以在 `rootfs/root` 下也建同一组入口（`手机存储 / 下载 / 应用目录`），每次启动重建。

### 判据
```text
/proc/<pid>/environ 里 HOME=/data/data/<pkg>/files/home
对话框（无论从 /root 还是 files/home 进）都能看到三行入口
```

## [0.3.0-refactor.19] — 2026-11-21
vc=74

### 修复（续）：选择器起点正确了，但目录里**只有 .dsh**
vc73 把 `HOME` 改成 `filesDir/home`，探针（`ProotProbeActivity` 内跑 node）实测：

```text
os.homedir=/root                                   ← 探针进程本身，不经过 dsh-env
DSH_USER_HOME=/data/data/<pkg>/files/home
probe root=/data/data/<pkg>/files/home
.dsh dir=true link=false  enterable=true          ← 只有 .dsh！
```

**根因**：`ProotHost` 只绑了 `home/.dsh` 与 `files` 的**别名**（`/data/user/0/...`），
`/data/data/<pkg>/files` 在 guest 内只是 proot 为 bind 目标凑出来的**骨架目录**，
所以 `files/home` 里只剩 `.dsh`，三个入口链接（手机存储/下载/应用目录）全部不可见。

**改法**：`ProotHost` 显式 `bind(filesDir/home)`，让 canonical 侧的 `home` 也是**真目录**。

### 判据（探针）
```text
.dsh / 下载 / 应用目录 / 手机存储 四行，全部 enterable=true
ENTER_OK 手机存储 entries=...   ENTER_OK 下载 entries=...
```

## [0.3.0-refactor.18] — 2026-11-21
vc=73

### 修复：新建工作区对话框里**一行都没有**
**现象**（vc72 真机截图）：点「新建工作区」→「选择工作区目录」，标题是「主目录」，
下面**空白**，看不到「手机存储 / 下载 / 应用目录」。

**根因**：`dsh-host-directory-picker-auto` 的 browse 后端在没给路径时用 `homedir()` 当起点。
`dsh-env.mjs` 在 P3（`refactor.3`，清退 Termux）时把 `HOME` 硬编码成 rootfs 的 **`/root`**，
而入口链接建在 **`filesDir/home`** —— 起点走错了树，列表自然为空。

**改法**
- `ProotHost` 注入 `DSH_USER_HOME = filesDir/home`（canonicalPath，guest 内可见）。
- `dsh-env.mjs` 的 `HOME` 改为读 `DSH_USER_HOME`，兜底 `/root`。
- `docs/agents/constraints.md` 记下「`$HOME` 必须是 filesDir/home」。

### 判据
```text
对话框打开即列出「手机存储 / 下载 / 应用目录」三行
点「手机存储」可逐级进入并新建文件夹
```

## [0.3.0-refactor.17] — 2026-11-21
vc=72

### 可观测性：解包进度每 10% 记一行日志
真机验收时设备可能处于锁屏/息屏（AOD），uiautomator 抓不到界面。为了让「进度是否在推进」
可被**离线证据**证明（也方便用户报「卡住」时定位卡在 copy 还是 extract），
`EngineManager` 在进度回调里每跨 10% 打一行：

```text
runtime progress 30% (extract)
runtime progress 40% (extract)
...
```

### 判据
```text
pm clear → 启动 → grep "runtime progress" app.log
应看到 0/10/…/90/100 递增，且 phase 从 copy 过渡到 extract
```

## [0.3.0-refactor.16] — 2026-11-21
vc=71

### 修复（续）：解包进度仍看不见 —— 真因是**通知权限弹窗盖住了**
vc70 把进度接到了 `State.Extracting`，但真机复测仍然看不到百分比：
`POST_NOTIFICATIONS` 是在 `ensureStorageAccess()` 里、**解包开始之前**申请的，
系统弹窗（「允许"DSH"发送通知？」）停在整个解包过程之上 —— uiautomator 只能看到那个弹窗。

**改法**
- `storagePermissionLauncher` 回调里不再立刻申请通知权限（只记日志）。
- `ensureStorageAccess()` 的早返回路径同样不再申请。
- 新增幂等包装 `ensureNotificationAccessAfterUiReady()`，在 **`UiStage.UiReady`**（界面可用）时申请一次。

效果：解包全程只有 App 自己的覆盖层，`正在解包引擎 N%` 可见；权限弹窗出现在界面可用之后。

### 判据
```text
pm clear 后首启：解包期间 uiautomator 能读到「首次启动，正在解包引擎 N%」且 N 增长
界面可用后才出现通知权限弹窗
```

## [0.3.0-refactor.15] — 2026-11-21
vc=70

### 修复：解包时进度条消失 / 没有百分比
**根因**：`startProot()` 的 `installer.ensure(...)` 回调**只写日志**，从不更新 `State`；
`State.Extracting` 只被 0.5.0 之前的 bionic 解包路径使用。于是 PRoot 解包 1.3 GB 期间，
界面停在「正在启动引擎…」，用户看到的是「进度消失/卡死」。

**改法**
- `RootfsInstaller.extractXz()`：新增 `CountingInput` 统计 **.xz 已读字节**，把
  `Progress("extract", done, total)` 的 `total` 从 `-1` 改成真实压缩包长度。
- `EngineManager.startProot()`：按 **copy 0–30% / extract 30–98%** 加权，节流后写
  `State.Extracting(pct)`；解包结束立刻回到 `State.Starting`。

### 增强：新建工作区怎么选「其它文件夹」
`ensurePickerRoots()` 在 `filesDir/home` 下建三个入口链接：

```text
手机存储 → /sdcard
下载     → /sdcard/Download      ← 本次新增，最常用
应用目录 → filesDir
```

对话框起点是 HOME，点进去即可浏览；面包屑「主目录」返回。

### 判据
```text
清数据后首启：覆盖层出现「首次启动，正在解包引擎 N%」且 N 单调增长到 98→100
文件选择器里能看到「手机存储 / 下载 / 应用目录」三行
```

## [0.3.0-refactor.14] — 2026-11-21
vc=69

### 数据迁移演练（真机，新包 `io.github.ccch1mneyyy.dsh`）
流程：**导出 → `pm clear` 清数据 → 重新启动 → 导入 → 内容指纹核对**

| 阶段 | 实测 |
|---|---|
| 导出 | 2 个会话 + profiles/storages/skills，共 18 条目 / 56.0 KB；落点 `Android/data/<包名>/files/Download/dsh-backup-20261121-133626.zip` |
| 清数据 | `pm clear` Success；rootfs 与 `home/.dsh` 全清，重启后引擎自造 1 个新会话 `session-9aa04eb6…` |
| 导入 | 选 `dsh-backup-drill.zip` → 「开始恢复」 |
| 核对 | 会话目录恢复为 **`session-9bb9e914…` + `session-a97fddd5…`**（正是备份里那两个），`home/.dsh` 文件数回到 **89** |

### 演练暴露的真问题（本版修复）
`pm clear` 会**连 app 专属外部目录一起删**：第一次导出的两份 zip 在
`Android/data/<包名>/files/Download/` 里，清数据后全没了。

- `BackupDialog.exportResultText()`：当导出位置在 `Android/data/**` 或 `filesDir` 下时，Toast 追加
  「⚠️ 卸载或清除数据会一起删掉；建议先复制到「下载」/ 发给自己；授予「所有文件访问」后会直接写公共下载目录」。
- `docs/agents/constraints.md` 新增「数据备份位置」一节。

### 判据
```text
导出到 app 专属目录 → Toast 含「卸载或清除数据会一起删掉」
有全盘权限时 → 直接写公共 Download，无该提示
```

## [0.3.0-refactor.13] — 2026-11-21
vc=68

### 修复：冷启偶发「引擎就绪检查失败：HTTP=-1」
**现象**：安装后首次启动，引擎已打印 `dsh web <url>?token=…`，但紧接着的健康检查拿到 `HTTP=-1`，
整次启动被判失败（vc66 实测 59 s 时命中；第二次启动 13 s 正常出首帧）。

**根因**：就绪判定只做**一次** 3 s HTTP 探测。PRoot 里 node 的 `listen` 建立与 `accept` 队列就绪
之间有毫秒级间隙，单次探测正好撞上就得到 `-1`，而 `-1` 又不带原因，现场只剩一句「HTTP=-1」。

**改法**
- `ProotHost.healthProbe()` 取代 `health()`：返回 `(HTTP 码, 失败原因)`，`health()` 保留为薄包装。
- `EngineManager`：token 到达后按 **20 s 窗口 / 400 ms 间隔**重试探测；`!host.isAlive()` 立即停。
- 失败信息升级为：`HTTP=<code>（试了 N 次 / 20000ms 窗口；最后错误：<异常类型: 消息>）`。

### 判据
```text
冷启（force-stop 后首启）：引擎起 → 首帧，无 HTTP=-1 误判
人为把窗口压到 1ms 时：失败信息应包含「试了 N 次」「最后错误」
```

## [0.3.0-refactor.12] — 2026-11-21
vc=67

### 变更（P4：解除包名限制，换 applicationId）
- `applicationId`：`com.dsh.android` → **`io.github.ccch1mneyyy.dsh`**；gecko flavor → **`io.github.ccch1mneyyy.dsh.webview`**。
- **`namespace` 保持 `com.dsh.android`**：它是源码包（R / BuildConfig 的包），与安装包名无关；
  改它要搬几百个文件与全部 import，收益为零。
- `UserDataImporter.KNOWN_PACKAGES`：加入两个新 id，**保留两个旧 id** —— 老备份仍能导进来。
- 工具脚本默认包名同步：`apply-clickfix.sh`（可用 `PKG=` 覆盖）、`mcp-android-ui.mjs`、
  `dsh-sessions.sh`、`mockrun.sh`、`build-uiagent-screens.mjs`；mock 夹具里的插件绝对路径也一并改。
- 文档：`AGENTS.md` / `docs/agents/constraints.md` 的约束表新增包名一行。

### 数据迁移（换名 = 新安装，不继承）
1. 旧包（`com.dsh.android`）里：设置页 →「导出数据」，选会话/凭据/工作区，存到 `/sdcard/Download`
2. 安装新包（`io.github.ccch1mneyyy.dsh`）—— **两个包可以同时装着**，不冲突
3. 新包里：设置页 →「导入数据」，选刚才的归档；导入器会把归档里旧包名的绝对路径改写成新包名

### 判据
```text
aapt/dumpsys: 新包 applicationId = io.github.ccch1mneyyy.dsh，namespace 仍是 com.dsh.android
新包首启：解包 rootfs → 引擎起 → 首帧
旧包仍在、数据未动（可随时回退）
```

## [0.3.0-refactor.11] — 2026-11-21
vc=66

### 变更（P6 收尾第二批：删 bionic 构建脚本，version.sh 改单一来源）
- **`tools/version.sh`**：引擎版本不再从四个 bionic 脚本里 `sed`，改为读 **`tools/engine-version.txt`** 单一来源；
  `verify-engine-upgrade.sh` 的断言串若还在就作交叉校验（不一致才报错）。汇总行改用 `ENG_SRC`。
- **删除 7 个 bionic 构建脚本**（0.5.0 单运行时后不产出任何东西，`apk.yml` 也不执行它们）：
  `build-engine-bin.sh`、`build-native-assets.sh`、`build-node-pty.sh`、`build-extra-native.sh`、
  `build-node-addon-system.sh`、`build-node-addon-require-builtin.sh`、`node-runtime-wrap.sh`。
- `apk.yml`：去掉这 7 个脚本的路径触发。
- `EngineManager`：注释里「由 `tools/build-engine-bin.sh` 生成」改为历史说明。

### 判据
```text
tools/version.sh --check → VERSION PASS，且多出一行「引擎版本单一来源 0.2.2-rc.3」
grep -rn "build-engine-bin|build-node-runtime|build-bootstrap" tools .github  → 0
apk.yml 全绿，装机后引擎照常起
```

## [0.3.0-refactor.10] — 2026-11-21
vc=65

### 变更（P6 收尾第一批：清 bionic 出包链）
- **删除** `.github/workflows/android-release.yml`：0.5.0 之前的 bionic 出包链，会现场造
  `bootstrap-aarch64.zip` 并断言它在 APK 里，与当前单运行时无关（且只手动触发，从不随 tag 跑）。
- **删除** `tools/build-bootstrap.sh`、`tools/bootstrap-required.txt`。
- `tools/check-apk-assets.py`：去掉 bootstrap 的 soname 深检（连同 `required_sonames()`）。
- `tools/ci-fetch-assets.sh`：`REQUIRED` 去掉 `bootstrap-aarch64.zip`。
- `tools/verify-ci.py`：默认查询的工作流 `android-release` → `apk`。
- `docs/agents/release-signing.md`：CI 段改写为现行三段式（apk → sign → publish），并说明旧链已删。

### 判据
```text
grep -rn "bootstrap" .github tools app/build.gradle.kts  → 只剩历史文档
apk.yml / verify.py / check-apk-assets.py 全绿
```

### 已知（下一批）
- 仍有 bionic 期构建脚本：`build-engine-bin.sh` / `build-node-runtime.sh` / `build-native-assets.sh`
  / `build-node-pty.sh` / `build-extra-native.sh` / `build-node-addon-*.sh`。
  它们与 `tools/version.sh` 有耦合（version.sh 会从 `build-engine-bin.sh` 等抓引擎版本串做一致性校验），
  删除必须同时改 `version.sh`，因此单独一批处理。

## [0.3.0-refactor.9] — 2026-11-21
vc=64

### 变更（P5 第三档：targetSdk 30 → 34）
- `targetSdk = 34`（P5 最后一档）。
- `EngineService`：API 34+ 改用三参 `startForeground(..., FOREGROUND_SERVICE_TYPE_SPECIAL_USE)`，
  与 manifest 的 `foregroundServiceType="specialUse"` + `PROPERTY_SPECIAL_USE_FGS_SUBTYPE` 对齐。
- `AndroidManifest.xml`：新增 `<queries><package android:name="moe.shizuku.privileged.api"/></queries>`
  —— targetSdk 30+ 的包可见性会让 `getPackageInfo` 抛 NameNotFound，Shizuku 特权通道会静默降级。
- 检查结论（本档无需改动）：`PendingIntent` 已全部带 `FLAG_IMMUTABLE`（AdbPairing 的可变那条带 `FLAG_MUTABLE`）；
  所有组件 `android:exported` 都已显式声明；全仓无 `registerReceiver`（34 的 receiver 导出标志要求不触发）。

### 判据
```text
装机 targetSdk=34
引擎起（token + 首帧）；前台服务通知在
Shizuku 桥仍就绪（log：Shizuku 桥已就绪）
无 EACCES / avc: denied / MissingForegroundServiceType
```

### 已知
- 35（edge-to-edge 强制）**没做**：`SystemBarAppearance` 有 vc19 回归史，作为独立议题排期。
- 下一步是 P4（包名）与 P6（收尾）。

## [0.3.0-refactor.8] — 2026-11-21
vc=63

### 修复（vc61/vc62 引擎起不来的完整根因）
两套前缀不一致，guest 里只存在一种：

```text
File.absolutePath  = /data/user/0/com.dsh.android/files/...   ← assets/overlay 里大量用它
File.canonicalPath = /data/data/com.dsh.android/files/...     ← ProotHost 只绑了这条
```

vc62 只修了 `--patch` 的参数（改用 canonical），但 overlay **内容**里仍然写着
`/data/user/0/.../agnes-multimodal/...` 之类的插件路径 ⇒ 14 个插件 `ERR_MODULE_NOT_FOUND`，引擎退出。

本版一次性解决：在 guest 里为 `filesDir` **增加别名绑定**
`-b <canonical filesDir>:<absolute filesDir>`，两套前缀都成立。
既有资产、overlay、以及未来任何用 `absolutePath` 拼出来的 guest 路径都不会再 ENOENT。

### 判据
```text
targetSdk=30；引擎打印 token 行 + 首帧
0 个 failed to import
```

## [0.3.0-refactor.7] — 2026-11-21
vc=62

### 修复（vc61 起不来的真因）
`ProotHost` 把 overlay 列表以 **`absolutePath`** 传给 guest 的 `--patch`，而 `dshHome` 是按
**`canonicalPath`** 绑定进 guest 的：

```text
dshHome.absolutePath  = /data/user/0/com.dsh.android/files/home/.dsh   ← guest 里不存在
dshHome.canonicalPath = /data/data/com.dsh.android/files/home/.dsh     ← guest 里唯一存在
```

引擎启动即 `ENOENT: failed to read overlay .../mobile-ui.patch.yml`，5 秒内退出。
`envFile` 早在用 `canonicalPath`（注释写着「按原绝对路径绑定，guest 内逐字有效」），
overlay 这条漏了。改为 `overlays.map { it.canonicalPath }`。

### 同版包含
- P5 第二档（targetSdk 30）：`MANAGE_EXTERNAL_STORAGE`、30+ 引导「所有文件访问」、
  `/sdcard` 三级取源（全盘 → app 外部目录 → 老逻辑）、`bind /sdcard ->` 日志。

### 判据
```text
引擎正常起（token 行 + 首帧）
无 failed to read overlay
targetSdk=30；logcat 见 bind / sdcard -> <路径>
```

## [0.3.0-refactor.6] — 2026-11-21
vc=61

### 变更（P5 第二档：targetSdk 29 → 30）
- `targetSdk = 30`。API 30 起 `requestLegacyExternalStorage` 被系统**忽略**，`READ/WRITE_EXTERNAL_STORAGE`
  不再授予真 `/sdcard` 的任意访问 —— 本档必须处理存储模型。
- `AndroidManifest.xml` 声明 `MANAGE_EXTERNAL_STORAGE`（`tools:ignore="ScopedStorage"`），并改写那段
  「targetSdk=28 不必申请」的过期注释。
- `MainActivity.ensureStorageAccess()`：30+ 且未授予「所有文件访问」时**引导一次**
  （`ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION`，失败退 `ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION`），
  `SharedPreferences` 记名，不反复弹设置页。
- `ProotHost.defaultPhoneStorage()` 三级取源：
  ① 30+ 且有全盘权限 → 真 `/storage/emulated/0`
  ② 30+ 且无 → `Android/data/<包名>/files/sdcard`（app 专属，始终可写）
  ③ 29- → 老逻辑（有 READ_EXTERNAL 就给真 /sdcard）
- 绑定点加日志 `bind /sdcard -> <宿主绝对路径>`，真机排障一眼看出走哪一级。

### 判据
```text
装机 targetSdk=30
有全盘权限：guest /sdcard -> /storage/emulated/0
无全盘权限：guest /sdcard -> Android/data/<包名>/files/sdcard，且写入成功
引擎照常起，日志无 EACCES / avc: denied
```

### 已知
- 回退状态下「路径不同」：`AndroidOpenWith` 把 `/sdcard/...` 归一化成 `primary:` 的 content URI，
  这种状态下指不到真实文件。要彻底一致，必须让用户授予全盘访问。
- 34 档还要处理 FGS 类型与 edge-to-edge（`SystemBarAppearance` 有 vc19 回归史）。

## [0.3.0-refactor.5] — 2026-11-21
vc=60

### 变更（P5 第一档：targetSdk 28 → 29）
- `targetSdk = 29`；`AndroidManifest.xml` 显式 `requestLegacyExternalStorage="true"`
  （API 29 仍支持 legacy 存储模型，`/sdcard` 直读直写行为不变）。
- **注释与文档修订**（旧文档仍在说「必须 15 字符 / 必须 28」，会误导下一次改动）：
  `app/build.gradle.kts` 两段、`AGENTS.md`「两条硬约束」整节、`docs/agents/constraints.md`、
  `docs/agents/dev-env.md`（11 处失效路径与已删脚本）、`EngineManager` 顶部架构注释、`DshApplication` 注释。

### 判据（本档必须逐条过）
```text
首启解包（1.3 GB）成功
工作区选 /sdcard/... 可读写
悬浮球 + 无障碍 + 截图可用
切后台 10 min 引擎不断连
日志无 EACCES / avc: denied
```

### 已知
- 下一档 30 需要 `MANAGE_EXTERNAL_STORAGE`（API 30 起 legacy 失效），届时 `READ/WRITE_EXTERNAL_STORAGE` 不再够用
- 34 还要处理 FGS 类型与 edge-to-edge（`SystemBarAppearance` 有回归史）

## [0.3.0-refactor.4] — 2026-11-21
vc=59

### 变更（P3 修订）
- **启动时也清扫**：`EngineManager` 在构造 `ProotHost` 之前调 `RuntimeFiles.sweepStale(runtime)`。
  vc58 只在 `RootfsInstaller` 的安装路径里清扫，而「装到一半被杀」的残骸因为 `.rootfs.stamp`
  仍然命中，永远不会再进安装路径 —— 真机实测就留下过 695 MB 的 `rootfs.staging-*`。
- 其余与 `0.3.0-refactor.3` 相同（P3：运行时去 Termux）。

### 判据
- 人为造一个 `files/runtime/rootfs.staging-probe/`，重启 App 后该目录消失，日志出现「启动清扫残留：…」
- 引擎照常起

## [0.3.0-refactor.3] — 2026-11-20
vc=58

### 变更（P3 · 运行时去 Termux）

| 文件 | 改动 |
|---|---|
| `assets/dsh-env.mjs` | 删 `IS_PROOT` 双分支（13 处）、`termux/usr` 兜底、`$PREFIX` 候选；`PREFIX=/usr`、`HOME=/root` 固定；`DSH_FILES` 改为「env 优先，否则取脚本自身所在目录」，不再写死任何 applicationId |
| 同上 | 删 `rewriteTermuxPaths` / `fixGradleLauncher` / `fixPrefixShims` 三个 Termux 专有修补 |
| `assets/check-devenv.mjs` | 删 `files/termux/usr/bin/node` 兜底与写死包名；`NODE=/usr/local/bin/node` |
| `assets/dsh-android-shell.mjs` | `runLocal` 候选表固定为 `/bin/bash` → `/usr/bin/bash` → `/system/bin/sh`，不再看 `$PREFIX`；错误文案不再打印 PREFIX |
| `runtime/RuntimeFiles.kt` | `retireLegacy`（归档）→ `purgeLegacy`（**删除**）：`engine` / `usr` / `termux` / `proot-libs` / `runtime/legacy-bionic` |
| 同上 | 新增 `sweepStale(runtimeDir)`：删 `rootfs.staging-*`、`rootfs.old-*` |
| `runtime/RootfsInstaller.kt` | 安装前调用 `sweepStale` 并记日志 |
| `EngineManager.kt` | 调用点改 `purgeLegacy`，事件名 `runtime.migration` → `runtime.purge` |
| `app/src/test/.../RuntimeS6Test.kt` | 单测跟随删除语义 |
| `tools/dsh-env.sh`、`tools/env-smoke.sh`、`tools/dsh-env.mjs`、`tools/check-devenv.mjs` | 删除（前两个 shebang/前缀指向 termux，后两个是 assets 的过期副本） |

### 判据
- `grep -rn "termux|Termux" app/src tools --include=*.mjs --include=*.sh` = 0
- `grep -rn "IS_PROOT" app/src` = 0
- 设备 `files/` 下无 `usr` / `termux` / `proot-libs`
- 引擎照常起、`dsh-env.mjs status --json` 可用

### 已知
- Kotlin **文档注释**里仍有历史说明（`EngineManager` 顶部「为什么用 Termux 的 node 构建」等），P6 统一清扫
- `docs/agents/dev-env.md` 等文档仍指向已删脚本，P6 同步
- 无线调试的 `adb` 二进制保持不动：它在 **guest 内**由 runner spawn，走 proot loader，不占 API 29 的 exec 面（P5 再评估）

## [0.3.0-refactor.2] — 2026-11-20
vc=57

### 变更
- **P2 · 单宿主化**：删除整条「宿主可选择」链路 —— `HostMode` 三值枚举、`TermuxBionicHost`、`ProotGlbcHost`、`EngineHost` 抽象、`EngineBootGate`（含必失败的 bionic 回落）、`HostSettingsSection`（零调用方的死 UI）。
- `EngineManager`：删 `bootWithHost()` / `legacyEndpointProvider` / `hostCapabilities()` —— 三者均**零调用方**；本地启动只剩一条 `ProotHost` 路径。
- `EngineHost.kt` 收敛为只剩 `EngineHostException`。
- 效果：启动失败不再被「回落 bionic」覆盖成第二条错误，第一条真实原因直达日志与界面。

### 判据
- `grep -rn "HostMode|TermuxBionicHost|ProotGlbcHost|EngineHosts|EngineBootGate|HostSettingsSection" app/src` = 0
- 启动日志 `宿主=proot`；破坏 rootfs 后首条错误即真因
- 引擎照常起，菜单与会话不受影响

### 已知
- 远端引擎（原 `RemoteHost`）随之移除：它此前只被 `EngineHosts.create` 引用，而后者零调用方 ⇒ 功能上从未接通。要做远端作为独立功能另行立项，不进本阶段。
- targetSdk 仍 28、包名仍 `com.dsh.android`（P4/P5）。

## [0.3.0-refactor.1] — 2026-11-20
vc=56

### 变更
- **P1 · jniLibs 全面化**：`libtalloc.so` / `libandroid-shmem.so` 收进 jniLibs；`assets/runtime/proot-libs/` 与 `files/proot-libs` 彻底移除。
- 新增 `tools/runtime/patch-dynstr.py`：对 `libproot.so` 的 `.dynstr` 做**等长原地改写**（`libtalloc.so.2` → `libtalloc.so`），不动节表、不改文件大小（patchelf 方案实测 SIGSEGV，故不用）。
- `ProotHost`：删 `ensureProotLibs()` 与 `LIB_LOCK`，`LD_LIBRARY_PATH` 只保留 `nativeLibraryDir`。
- 原生来源单一化：`nativeLibraryDir` 现有 4 个 `.so`（libproot / libproot-loader / libtalloc / libandroid-shmem）。

### 判据
- APK `lib/arm64-v8a/` 四件套齐全；设备 `runtime/manifest.json` 的 `jniLibs` 为 4 项。
- 引擎照常起（token 行可解析）；`files/` 下无 `proot-libs`。

### 已知
- 本阶段未改 targetSdk / 包名（P4/P5）。

## [0.3.0-refactor.0] — 2026-11-20
vc=55

### 变更
- **重构基线包**：本版**不含重构改动**，代码与 `0.2.2-rc.3` 功能等价，仅版本号前移，用作 A/B 对照与「重构后是否回归」的判据。
- versionName **0.3.0-refactor.0** / versionCode **55**；与 `0.2.2-rc.3`(vc54) 同签名，可覆盖安装。
- 引擎 `@deepseek-ai/dsh` **0.2.2-rc.3**（PRoot 单运行时）；移动端 UI **1.1.0-194**。
- 重构主线立项：[`docs/plan/refactor-single-host-purge.md`](docs/plan/refactor-single-host-purge.md)（P0–P6：单宿主 / 运行时去 Termux / 解除包名与 targetSdk 限制）。

### 已知
- targetSdk 仍为 28、包名仍为 `com.dsh.android`（P4/P5 才改）。
- 构建期仍从 Termux deb 取 proot/talloc/shmem（P3 只归零运行时依赖）。

## [0.2.2-rc.3]（vc54，已下线） — 2026-11-18
vc=54
### 变更
- 引擎 `@deepseek-ai/dsh` **0.2.2-rc.3**（正式版位，非 prerelease）。
- versionName **0.2.2-rc.3** / versionCode **54**；发行签名 `79d0dab6…dc96`，与 `0.2.2-rc.3-debug`(vc53) 同源，可直接覆盖升级。
- 移动端 UI **1.1.0-189**（修复 43：官方项齐后才注入，「⋯」点击不再改 DOM）。
- 构建变体：`system` + `release`（`assembleSystemRelease`），不走 debug 签名。

### 已知
- 「⋯」首次点击需点两次（待修 44）；插件市场两项为两段式渲染（待修 45）。

本文件记录本项目所有值得注意的变更。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

> **关于版本号**：`versionName` 表达「对外是不是同一版」，`versionCode` 才保证
> 唯一性。历史上存在多个内容不同但 `versionName` 相同的构建（如 `0.2.9-rescue`
> 对应 vc 21/22/23），那期间靠 `versionCode` 区分。自 **0.3.0** 起引入新产品能力
> 时改前两位版本号。

> **versionCode 机器可读**：每个版本小节标题后第一行写 `vc=<数字>`，
> `sh tools/version.sh --check` 会校验「最新小节的 vc == build.gradle.kts 的 versionCode」
> 且「严格大于上一小节的 vc」。历史上 `0.2.9-rescue` 对应 vc 20/21/22/23，
> 正是靠 versionCode 区分同一 versionName 的不同构建。

---
## [0.2.2-rc.3-debug] — 2026-11-18
vc=53

### 变更

- 引擎 `@deepseek-ai/dsh` **0.2.2-rc.3**（显式版本；`latest` 仍指 rc.1，不写死版本会静默拉回旧版）。
- versionName **0.2.2-rc.3-debug** / versionCode **53**；调试签名不变，`pm install -r` 覆盖升级，不卸载、不清数据。
- 移动端 UI **1.1.0-186**。
- **补丁语料按 rc.3 重建**：`IMG_TYPE_GUARD` / `IMG_TYPE_ANCHOR` 改为 rc.3 压缩后的单行 `isImageMediaType` 形态；`make-patches.py` 改为按版本合并 pin（不再覆盖 rc.1 记录）。
- **构建期补丁门禁**：`apply-patches.py --require-version`，缺当前版本 pin 即构建失败；`build-runtime.sh` 的 `DSH_VERSION` 改读 `tools/engine-version.txt`，`PNPM_VERSION` 对齐 `11.28.5`。
- **空间预检**：`ASSUME_UNPACKED_BYTES` `1_350` → `3_400` MiB（升级峰值 = 旧 rootfs + staging + 缓存归档）。
- **CI**：`apk.yml` 注入 `DSH_VERSION`；`REL_TAG`、资产名与 Release 说明改为动态取值；发布步骤默认关闭（`vars.PUBLISH_FROM_APK`），改由 `publish-apk.yml` 手动派发；`verify-ci.py --workflow apk.yml`。
- Office Kit 保留（`office_convert` / `office_render` / `office_recalculate`），未做重包裁剪。

### 修复

- **单运行时验收路径**：旧脚本仍指向 bionic 时代的 `files/termux/usr/bin/node` 与 `files/engine`。新增 `ProotProbeActivity --es run_script` 的 proot 执行通道与宿主侧 `tools/verify-rc3-device.sh`；rootfs 的 `usr/bin/node` 是 glibc ELF，不能 `run-as` 裸跑。
- `verify-ci.py` 固定查询 `android-release.yml`，与 `apk.yml` 出包链路不符 → 支持 `--workflow`。

### 验收

```text
sh tools/version.sh --check                        → VERSION PASS（vc=53 / engine=0.2.2-rc.3）
node tools/check-engine-anchors.mjs /root/dsh-rc3  → 5/5，EXIT=0
runtime/patches/pins.json                          → 6 个补丁 × {0.2.2-rc.1, 0.2.2-rc.3}
tools/verify-rc3-device.sh                         → engine=0.2.2-rc.3 / patch-marks=5/5
```

## [0.2.2-rc.1] — 2026-11-16
vc=52
### 变更
- **版本号对齐 DSH 引擎 `0.2.2-rc.1`**：原 `0.5.0` 命名作废，`versionName` 改为
  `0.2.2-rc.1`、`versionCode=52`（`tools/app-version.txt` 同步）。
- 随附移动端 UI `1.1.0-185`：插件页 ⓘ/▾ 点击修复、三入口市场滚动适配、
  登录授权页交系统默认浏览器打开。
- 其余变更沿用下方 `0.5.0` 小节。

## [0.5.0] — 2026-11-15
vc=51

### 变更
- **单运行时 PRoot / glibc**：引擎、`bash`、uid 2000 特权通道、root 通道、沙箱 runner 全部
  跑在 APK 内置的 Ubuntu 24.04 rootfs 里（node 24.22.1、pnpm 10.28.2、git、python3、curl）。
  bionic 资产（`engine.bin`、`node-runtime.bin`、`bootstrap-*.zip`、原生 addon）已从 APK 删除。
- **数据迁移**：`$DSH_HOME`（sessions / storages / profiles / skills / deskpet / 凭据）、
  `workspace/`、`logs/` 原地保留；0.4.x 的 `engine/`、`usr/`、`termux/usr` 在首次健康启动后
  改名进 `runtime/legacy-bionic/`（改名不删，`termux/home` 不动）。
- **救援与自愈**：L2 救援 profile 与 `try-boot` 走 PRoot；rootfs 关键文件缺失或版本戳失效时
  自动重新解包（约 80 s），用户数据不动；安全模式改为「标记 rootfs 重建」。
- **进程治理**：每次启动独立 pidfile、按进程树作用域停止；试启动不再按 cmdline 全局清杀，
  在跑的引擎不会被探测误杀。
- **密钥不出现在命令行**：调用方环境变量写进 `$DSH_HOME/.proot-env-<runId>`（0600，退出即删），
  `ps` 不再能看到 API key。
- **镜像自带开发工具**：`git` / `python3` / `curl` 随 rootfs 下发，重解包不再丢 dev-env
  （代价：APK 由 143 MB 增至 187 MB）。
- **DNS 回归修复**：dev-tools 镜像步骤把构建机的 `resolv.conf`（`nameserver 127.0.0.53` +
  `search *.compute.internal`）带进了 rootfs，导致设备上**所有域名解析失败**（登录显示
  「账号资料暂不可用」、插件市场回退离线目录且提示 `fetch failed`）。构建期改为装完即还原
  公共 DNS，`verify.py` 增加解析器硬断言，客户端对已知坏值就地自愈（老安装无需重装）。
- **图片附件**：修复 `@img/colour` 被平台裁剪误删导致的 `Cannot find module`（发图必失败），
  `verify.py` 增加硬断言。
- **window.open 页面级接管（1.1.0-185）**：WebView 里 `window.open` 返回的弹窗不会
  真的导航，登录授权页既不显示也不外跳。移动端插件在页面里接管 `window.open`：
  真实 URL 直接走主框架导航（宿主 `shouldOverrideUrlLoading` 转 `ACTION_VIEW`），
  `about:blank` 预开窗口返回带 `location.replace/assign` 的代理，同样落到默认浏览器。
- **外链与登录统一走系统默认浏览器**：`window.open` 预开的 `about:blank`
  窗口原先只交给内核、从未挂到任何窗口上，导致登录授权页既不渲染也不
  导航（日志停在「已建空白窗口」）；插件市场里用 `window.open` 打开的
  收录插件页同样静默失效。现在给 popup 挂一个 1×1 隐形宿主让内核能
  调度导航，首个非本地 URL 立即交给系统默认浏览器（如 Chrome），
  并回收宿主与 WebView。`onCreateWindow` 已知 URL 的情况保持直接外跳。
- **移动端 UI `1.1.0-184`**：修复插件页 ⓘ 说明与 ▾ 添加方式按钮「点了没反应」。
  触摸按下时重置宿主的兼容点击去重窗口，同一次手势只放行一个 click，连点两次仍能开、关；
  插件说明气泡在触摸设备上重新可见并夹在视口内。
  市场容器判据改为「前两个子节点是 DIV」，滚动过 300px 出现回顶按钮后布局适配不再整段失效；
  分类栏与回顶按钮不再 sticky/fixed 错位，三个入口滚动时宽度、字号与内边距保持一致，
  离开市场仍逐条还原原始样式。修复限定 `mobile-ui-plugin`，契约测试覆盖第三子节点、
  sticky 归位与非 DIV 结构。
- **移动端 UI `1.1.0-183`**：插件页按「标题 + 刷新/添加/下拉」「说明 + ⓘ + 更新状态」
  「已安装 / 插件市场」三层排版；内置配置与实验性插件分组标题在上、列表在下，
  「更多 ›」与实验性插件标题同行，窄屏自动换行。
  三个市场入口（设置、插件标签页、侧栏面板）统一字号与内边距，挂载微任务内完成布局，
  消除进场的缩放与宽度跳变；头部保留自然高度，列表独立承接触摸纵向滚动。
  设置内保留标题栏、配置文件/关闭按钮与横向分类导航，修复重复标题；离开市场还原原样式。
  修复代码限定 `mobile-ui-plugin`，新增布局契约回归测试与三入口真机帧级验收。
  修正市场窄屏样式对宿主导航和宽度的覆盖；移除不可达的旧设置两级化代码，
  仅用稳定属性与可还原的内联布局，切换分类/桌面尺寸时恢复宿主原有样式。
- **移动端 UI `1.1.0-181`**：左侧栏图标与右侧栏同规（28×28 / `label-secondary` / 1px 描边），
  关闭态 `visibility:hidden + contain:strict`，消除「工作区条飞出」与图标加粗。

## [0.4.3] — 2026-11-09
vc=49

### 变更

- 引擎 `@deepseek-ai/dsh` **0.2.2-alpha.2 → 0.2.2-rc.1**（`0.2.2-rc.1-1`）
- 首帧兜底日志降为 `[I]`：阈值 1.5 s 不变，本机内核常走兜底，属正常慢帧
- 救援判据修正：只认「超时兜底 + 页面仍停在官方启动页」，不再把 `plugin-load-failed` 诊断当判据
- `engine.staging-<stamp>-<pid>` 唯一化 + 过期残留清扫（并发安装不再互相覆盖）
- 日志异步档增加 1.5 s 时间兜底 flush，`engine.log` / `web.log` 不再整段丢失
- 解包目录替换三层退路（硬删复查 → 挪开旧目录 → 逐文件复制）
- mobile-ui `1.1.0-176`：座位只在会话视图退场；左按钮并入 header 布局体系
- 版本号单一来源：`tools/app-version.txt` + `tools/mobile-ui-version.txt`
- CHANGELOG 模板化：`docs/changelog/<versionName>.md`
- `verify-engine-upgrade.sh --tools` 自举 helpers，换机不再依赖 `/data/local/tmp`

### 门禁

- 引擎 0.2.2-rc.1 · 开发环境 nodejs 2/2 · 会话索引 2/4 · 补丁标记 5/5 · 工具 bubble/ui/logs/statusbar/browser PASS · root SKIP
- 真机：Xiaomi 25104RADAC / Android 16 / arm64-v8a

---

## [0.2.2-rc1] — 2026-11-07
vc=47
### 变更
- **版本号对齐 dsh 官方**：`versionName = 0.2.2-rc1`，与引擎 `@deepseek-ai/dsh@0.2.2-rc.1`
  同名；`versionCode = 47` 继续严格递增（39 → 47），保证从 0.4.9（vc46）可覆盖升级，
  不会触发 `INSTALL_FAILED_VERSION_DOWNGRADE`。
- **引擎升级到 `0.2.2-rc.1`**：`engine.bin` 81,470,515 B，
  sha256 `1d909f00489314896d7af120070df8ea90aee5b74d327e9bbbf744fa773aed73`，
  MANIFEST 52,835 文件 / 386,190,604 字节，`assetStamp = 0.2.2-rc.1-1`。
  Node `26.12.1`，pnpm `11.28.5`，会话格式 `v4`（旧会话可直接读取）。
- **移动端 UI `1.1.0-169`**：一次性带入 rc.1 的六条适配——
  ① 侧栏开合以 `data-sidebar-collapsed` 为唯一事实源；
  ② `data-sidebar-drawer` 下恢复 fixed + 宽度 + left 动画，原生 `pI_x6G_drawerMask` 置 none；
  ③ 设置弹窗排除 `.hHd-Xa_root` / `.pI_x6G_sidebarCol`（rc.1 侧栏根节点带 role=dialog/aria-modal）；
  ④ 左右栏按钮完全交回官方：不建自建按钮、不写内联 `position/top`，只清历史内联样式；
  ⑤ `[data-mobile] .pI_x6G_leadingSeat { z-index:60 }`，修复左按钮被右栏溢出面板
     （`.P3OORG_panel` 以 `right:0` 铺满、`_tabCell` z-index:40）吃掉命中；
  ⑥ 插件市场行图标整行归一化：删重复 glyph / 重复 svg，只留一个并裁成 2×2 四格。
- `@linxin666/dsh-web-all` 与 `dsh-app-pet` 在 `dsh.profile.bundles` 中启用。
- 补回 `publish-release-from-run.yml`（0.4.2 基线缺失该 workflow），资产名随 tag 推导，
  上传使用 `secrets.RELEASE_PAT`。
## [0.4.2] — 2026-11-01
vc=39

### 修复

- **设置页标题重复三层**：顶栏「设置」、居中「‹ 页面名」、内容区再一个同名 H1/H2，
  连「特权权限（uid 2000 / root）」这种带后缀的标题也重复。统一为「返回键 + 页面名」
  一层顶栏，内容区同名标题全部隐藏。
- **根页两个「设置」**：官方面板是 `flex-flow: row wrap`，返回条被挤成 60px 窄条，
  标题跑到右侧。改为绝对定位满宽顶栏，根页只保留一个标题。
- **三个退出入口并存**：`‹`、`✕`、「打开配置文件」同时存在。官方 header 隐藏，
  只留 `‹`（二级 → 列表 → 关闭）。
- **内容区只有 26px 高**：设置面板改为单列 `nowrap`，内容区 `flex:1 + overflow-y:auto`，
  顶部留 48px 给顶栏。
- **开发环境只有「…」**：加载态给文案，读取加 10s AbortController 超时，
  失败给原因 + 「重新读取」；空态不再是一片空白。
- **悬浮气泡露出原始键名**：补 `showDetails / hideDetails` 中英文词典项。
- **⋯ 菜单「对话 / 轨迹」无法连续切换**：原来标签在菜单构建时算一次、点击用闭包旧值。
  改为点击瞬间读取当前激活 tab、点完立即把本项翻成反向目标，菜单不关也能来回切。
- **会话行「⋯」菜单弹出 1–2 秒后自动消失**：`@linxin666/dsh-web-all` 的移动端
  `installMobileSidebarDismiss` 在 `sessionRow` 点击后用 rAF 程序化点击官方抽屉
  toggle，菜单锚点被带出视口。`dsh-android-mobile` 增加守卫：菜单打开期间、以及
  行操作点击后的 600ms 内，拦掉这类 `toggle.click()`；真实点击与菜单项动作不受影响。
- **「创建你的插件」只开新会话、草稿为空**：`@linxin666/dsh-web-all` 会把
  `uiWorkspace` 实例上的 `startSession` 替换成 native 空壳，调用后没有任何效果，
  所以草稿与创造模式都不落地。`dsh-android-mobile` 改为取原型链上的 DSH 原版
  `startSession` 并用正确 receiver 调用，参数与官方完全一致（`agentPreset:"cordis"`、`prompt`、`whenDraftExists:"append"`），不再做 DOM 兜底。
- **dshmarket 在移动端被压成 32px 宽**：市场根节点复用了官方 `uV2eYG_root` 的
  `align-items:center`，导致标题、搜索、卡片全部挤成一条。`dsh-android-mobile`
  在市场根节点内恢复 `align-items:stretch` 与 100% 宽，394px 视口下卡片恢复到 362px。
- **dsh-web-all 折叠态残留 52px 图标条**：web-all 的 `[data-pane="sidebar"]`
  规则把侧栏钉成 52px 绝对定位轨道，设置页正文被压到右侧。`dsh-android-mobile`
  在 `[data-mobile]` 下关闭态直接 `display:none`，仅 `.mp-drawer-open` 时恢复
  320px 固定抽屉；设置 dialog 是 body 级 portal，不受隐藏影响。
- **dsh-web-all 叠加第二层抽屉遮罩**：移动端已有 `mp-drawer-mask`，web-all 的
  `[data-dsh-frame]::after` 会再盖一层。抽屉打开时给 `<html>` 加
  `data-mp-drawer-open`，只关掉 web-all 的 `::after`，保留市场/会话全部点击。

### 变更

- **「创建你的插件」改走原版 DSH 调用**：
  `uiWorkspace.startSession(void 0, { agentPreset: "cordis", prompt, whenDraftExists: "append" })`；
  三个入口按 region 使用官方提示词（左侧栏 / 会话视图 / 右侧栏），不再回退到 DOM 流程。

### 发布

- 移动端 UI build：`1.1.0-154`（CI run `41301507952`，APK 185,668,979 B）。
- 正式修复 build：`1.1.0-161`（CI run `41775381968`，APK 185,610,007 B，client 577,643 B；
  dsh-web-all 折叠态 52px 图标条完全收起，验收 `0/9 · ✅`）。
- 第三方 UI build：`1.1.0-160`（CI run `41633704830`，APK 185,591,763 B，client 577,112 B；
  dshmarket 全宽布局 + dsh-web-all 双遮罩收敛，验收 `0/9 · ✅`）。
- 官方菜单修复 build：`1.1.0-159`（CI run `41593566860`，APK 185,593,927 B，client 575,358 B）。
- 会话视图入口 build：`1.1.0-158`（CI run `41586246550`，APK 185,529,739 B，client 573,910 B）。
- 过渡 build：`1.1.0-157`（CI run `41482760262`，含草稿 DOM 兜底，仅存档，不作为最终方案）。
- 验收记录：[`docs/agents/mobile-ui-verification.md`](docs/agents/mobile-ui-verification.md) 的 1.1.0-161 行（`0/9 · ✅`）。
- 发布产物：GitHub Release `v0.4.2` 两个附件已于 2026-11-04 替换为 `1.1.0-161`：
  - `dsh-android-0.4.2-arm64.apk`：185,610,007 B，sha256 `d75ad652ba12ead6233a5ad2b3c568368df9664ab95eee558d394f95a8e34e2e`
  - `dsh-android-0.4.2-gecko-arm64.apk`：274,685,019 B，sha256 `8c21d57e1f7fecffe61dd55241294d53833130f6881efa1540a0f769da46368a`

---

## [0.4.1] — 2026-10-23
vc=38

### 修复

- **AI 浏览器的入口不在约定的位置** —— 0.4.0 用的是右边缘贴边把手，而需求是
  「从应用右侧边栏进入」。0.4.1 把它做到官方右侧边栏里。
- 新增客户端插件 `dsh-android-browser-pane`：经 `sidebarRightTabs.register`
  注册一种 tab + 经 `slots.register("sidebar.right.pane.tab")` 提供正文。
  点开即调原生 `openAiBrowser()`（`PageBridge` 新增方法，两份 flavor 白名单
  已同步）。**独立成包**，不动 `mobile-ui.zip` —— 那个 zip 是跨工作树共享的
  符号链接资产，重打会把另一条分支的移动端修复整个回退掉。
- 右边缘把手暂时保留作退路，侧栏入口确认可用后可删。

---

## [0.4.0] — 2026-10-23
vc=31

主题：**AI 拥有一台属于自己的手机浏览器**。

### 新增

- **AI 浏览器** —— 一个独立于官方界面的原生 WebView（`AiBrowserView`）。
  引擎自带的侧栏浏览器是 `iframe`，而 GitHub（`X-Frame-Options: deny`）、
  Google（CSP）拒绝被嵌入，那个方案连登录页都加载不出来；原生 WebView
  没有这个限制，且渲染在本地、零延迟、不消耗服务器资源。
- **完整的浏览器壳**：前进/后退/刷新/首页/地址栏/加载进度/多标签（上限 6）/
  文件下载（落 App 专属外部 Download 目录，不需要存储权限）/ 文件上传 /
  视口截图。
- **`browser` 工具**（`dsh-android-browser`）—— 模型可以自己开网页、读页面、
  点按钮、填表单、登录、截图。读页面回的是**可交互元素清单**（带稳定编号），
  而不是一堆 HTML，因为让模型猜 CSS 选择器在真实站点上几乎必然落空。
- **登录态持久**：Cookie 每次 `onPageFinished` 都 flush，App 重启后仍是登录状态。
- **控制权仲裁**：AI 操作时吃掉所有触摸（避免用户随手一点让正在填的表单失焦），
  顶部 chip 显示「AI 操作中」，用户点一下即可接管 —— 共享同一个浏览器。
- **右边缘「浏览」把手**：启动层收起后常驻，浏览器打开时自动隐藏。

### 修复

- 工具栏按钮不显示 —— `ImageButton` 继承 `ImageView`、**不是 `ViewGroup`**，
  `addView(tv)` 被隐式接收者解析成外层 `FrameLayout.addView`，文字被加到根布局
  左上角（被页面盖住）。改为纯 `TextView` 按钮。
- `type` 动作的 JS 里把 `var` 写成 `val`（Kotlin 笔误），会让所有输入操作抛
  `SyntaxError`。已用 `node --check` 逐段验证拼接后的五段 JS。

---

## [Unreleased]

### 计划中

- 补齐开源仓库配置（README / LICENSE / CONTRIBUTING / SECURITY / CI）

---

## [0.3.0] — 2026-10-17

### 新增

- **Shizuku 权限通道** —— uid 2000 执行不再只依赖 adb。不需要 5555 端口、
  不需要 adbkey 被信任、重启后依然有效。此前对「Android 10 且只有有线 adb」的
  用户是结构性死锁。
- **插件市场**（`dsh-android-market`）+ 远程目录双插件。
- **配对服务端加固** + 管理面板；新增五组门禁测试。
- **界面改三标签页**。

### 修复

- **白屏真根因（HTTP 431）** —— auth cookie 累积导致请求头超限；同时 GeckoView
  不跟随 303 重定向。新增救援判据。
- **救援判据漏报** —— `parseGatewayFailure` 无法识别 typert gateway 整体下线的场景。
- **ELF 路径改写必须用运行时真实包名** —— 编译期常量在被改包名的安装上会指向
  不存在的目录。
- **补传诊断包跨进程互斥** —— 单靠 `AtomicBoolean` 挡不住重叠的主进程实例。
- **L1 隔离作用在过期快照上** + quarantine 有一条完全静默的 `false` 分支。
- **救援阶梯日志从不落盘** + `rescue/` 状态文件从不进诊断包。

---

## [0.2.9] — 2026-10-14

### 新增

- **内建 uid 2000 执行通道**（`shell` 工具）。
- **悬浮球** —— 可自定义外观、帧动画、视频图层。
- **`bubble` / `pet` / `ui` / `logs` 工具插件** —— 让模型自己操作悬浮窗、看屏幕、
  查日志。
- **四级救援阶梯 + 安全模式** —— 坏插件不再让 App 打不开。

### 修复

- **「界面反复出错」误报** —— 渲染重载计数没有时间窗，长期运行的内核回收会
  累计成「反复崩溃」。
- **界面重载永远判失败** —— 四层缺陷叠加，内核被回收后无法自动恢复。
- **「已停止自动恢复」后仍在重载** —— 在飞的重载链没有失效机制。
- **主线程卡死现场无栈** —— 补主线程栈快照，此前 4 份真实用户现场全部无法定位。
- **文件上传任何格式都失败** —— 上传 Worker 改到主线程。
- **号池「API 密钥无效、重启又恢复」** —— 固定槽位表耗尽。

---

## [0.2.7] — 2026-10-13

### 新增

- **内置 Web 内核版**（gecko flavor，GeckoView 140）—— 不依赖系统 WebView，
  与 system 版 `applicationId` 不同，可同装一台机器。
- **内置号池** —— TLS 层注入，密钥不落盘、不进 JS。

### 修复

- **旧 WebView 内核白屏** —— 改为把前端 bundle 按 chrome73 降级编译，而不是
  只打 polyfill（polyfill 补不了语法）。

---

## [0.2.6] 及更早

引入 `system` / `gecko` 双 flavor 之前的历史版本。核心适配工作在此阶段完成：

- Termux 环境自举（bootstrap / node / pnpm）
- **`link` 转译层** —— SELinux 不给 `link()` 权限
- **自带沙箱 runner** —— Android 没有 bwrap / Landlock
- **ripgrep / sharp / node-pty 的 android 变体**
- WebView 文件选择器与下载器
- 目录选择器接上手机存储

细节见 [`docs/agents/`](docs/agents/README.md)。

---

## 链接

- [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)
- [语义化版本](https://semver.org/lang/zh-CN/)
