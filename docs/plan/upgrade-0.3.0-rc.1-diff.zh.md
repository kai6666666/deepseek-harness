# 差异清单：0.2.2-rc.5 → dsh-v0.3.0-rc.1

- 生成时间：2026-12-13（设备 `com.dsh.android` / Android 15 / API 35 / arm64-v8a）
- 目标版本：`@deepseek-ai/dsh@0.3.0-rc.1`，来源官方 Release `dsh-v0.3.0-rc.1`（发布于 2026-12-12T12:06:13Z，prerelease，**资产为空，只有源码**）
- 对比基线（按主人确认）：**两张表** —— 表一=工作区 `deepseek-harness-0.2.2-rc.5` 树；表二=真仓库 `/root/gh187` `main@973d052`
- 粒度（按主人确认）：一页主题概览 + 关键包 breaking 清单 + 我们代码的文件:行号
- **范围修订（2026-12-13 主人指令）**：**社区插件不管**——不安装、不验收、不进回归；本轮只保 **内置插件**（随 APK 的 3 个 tgz + 12 个 assets zip + `bundle/android` + 10 个 mobile-ui 子包）

## 取数与口径（可复现）

| 数据源 | 取法 | 结果 |
|---|---|---|
| npm 依赖图 | `registry.npmjs.org/@deepseek-ai/dsh/{0.2.2-rc.5,0.3.0-rc.1}` 的 `dependencies` | 91 → 99 包，+10 / −2 / 87 抬版 |
| 源码树 | GitHub `git/trees/dsh-v{0.2.2-rc.5,0.3.0-rc.1}?recursive=1` 逐路径差集 | 新增 6644 条 / 删除 934 条 |
| 官方迁移指南 | 本地树 `docs/upgrade-guide/**/guide.zh.md` | 0.2.2-rc.5 之后共 **78 条**（alpha.1×1、alpha.2×30、alpha.3×24、alpha.4×22、v0.3.0-alpha.1×1） |
| 持久化变更 | 本地树 `docs/persistence-changes/` | 64 个文件（含 schema.json），会话格式已有 v0→v4 五个迁移包 |
| 我们的锚点 | `/root/gh187` grep + 工作区实测 | 41 个文件硬编码 `0.2.2-rc.5`；6 个 runtime 补丁；10 个 mobile-ui 子包；3 处插件兼容表 |

> 说明：上游 Release **没有** rootfs / runtime-chunks / manifest。我们的引擎一向由 `tools/runtime/build-runtime.sh` 以 `tools/engine-version.txt` 为版本源现场构建（`build-runtime.sh:38` → `:285 npm install @deepseek-ai/dsh@$DSH_VERSION`），所以「换引擎」= 抬版本 + 重出 rootfs + 重做 pins，不是下载现成资产。

---

## 一、一页速览（8 个主题）

| # | 主题 | 一句话 | 对我们 |
|---|---|---|---|
| 1 | 体量与依赖 | 依赖 91→99，解包 6.23 MB→**9.74 MB**（+56%），87 个包同版号齐抬，cordis `~4.1.0→~4.2.0` | rootfs 体积与首次安装时间上涨，APK 需重新量 |
| 2 | Node 硬门槛 | `engines.node`：`>=24.9.0` → **`^24.22.3 \|\| >=26.13.1`** | 我们固定 `NODE_VERSION=24.22.1`（`build-runtime.sh:39`）**低于下限，必换** |
| 3 | 会话架构换代 | `dsh-session` 拆成「库 + `dsh-session-store` 插件 + `dsh-session-data` 数据层 + `dsh-session-persistence-sqlite`」 | 我们默认 JSONL 不受影响；一旦启用 SQLite，schema v1→v3 单向升级 |
| 4 | 工具层重构 | `tool-executor-native/-ptc` → **`tool-registry-native/-ptc`**，`setExecutor()`→`setRoot()`，`apply_patch` 默认跟随 `edit` | 预置工具白名单/权限/预设若点名旧 ID 会失配 |
| 5 | 执行环境改名 + 线协议 | `dsh-environment*` → **`dsh-exec-host*`**，守护进程线协议 `{major:1,minor:0}`（整数 3 一律拒连） | 我们只用 local，风险低；`--dump-config` 里旧行名要清 |
| 6 | 客户端前端 | React 18.3 → **React 19.3**；新增 `uiResponsive`（`useMobile`/`useMediaQuery`）标准 props；`session.panel.indicator` 插槽**删除**；`client-ui-rewind` 移除 | mobile-ui 10 个子包 + `ui-fixes.js` 必须对 React19 重编；统计药丸改走 `sessionActivities` |
| 7 | 连接器大扩张 | 新增 `packages/connector` +297 文件（飞书/钉钉/Notion/Linear/企微/腾讯文档/腾讯会议/upstream-skills），`account` 拆 `deepseek-auth` + `deepseek-account` | Android 不装即不加载；但 profile bundles 解析面变大 |
| 8 | 文档与工程体系 | 新增 `docs/upgrade-guide`（539 文件）、`persistence-changes`（64）、`docs/core-guidelines`；桌面新增 `apps/desktop-publisher` | 给我们一份「官方迁移剧本」，第 5 节就是照它抄的 |

---

## 二、表一：工作区 `deepseek-harness-0.2.2-rc.5` → v0.3.0-rc.1

结论先行：**工作区里那棵树不是上游源码，是我们的 Android 壳仓库**（含 `app/`、`mobile-ui-plugin/`、`engine-overlay/`、`runtime/patches/`、`tools/`，无上游 `packages/`）。所以「目录级对照」只能按**角色映射**做：

| 我们的目录/文件 | 上游 0.3.0 对应物 | 对照结论 |
|---|---|---|
| `app/`（Kotlin 壳、SDK 35、PRoot 单运行时） | 无（上游只有 desktop/cli/web） | 只能保留，靠 `--dump-config` 与 `--version` 对齐行为 |
| `mobile-ui-plugin/`（10 个子包，`dsh-android-mobile@1.1.0-251`） | `packages/client/*`（+853 文件，移除 273） | **重放主战场**：React19 + responsive props + 设置行分组 slot |
| `app/src/main/assets/dsh-android-shell.mjs`（112 KB）、`dsh-env.mjs`（29 KB）、`ui-fixes.js`（12 KB）、`webview-polyfill.js`、`dsh-android-root.mjs`、`check-devenv.mjs` | `packages/client/web`（浏览器模块表/共享模块） | 我们改的是「注入层」，上游改的是「模块表契约」，必须逐条对 React19/插槽面 |
| `engine-overlay/disable-native.yml`（禁 `subprocess`/`attachment-local` 等 7 行） | `packages/bundle/*` 的 cordis 行 + `packages/subprocess`、`attachment` | 行 ID 与原生依赖都变了，overlay 需重写（见 4.1） |
| `runtime/patches/*.diff`（6 个）+ `pins.json`（按版本写死 before/after 哈希） | 上游 `patches/`（存在）、`packages/*` 的具体实现 | 6 个补丁**全部要为新版本重做**（锚点/hash 必漂移） |
| `tools/`（version.sh、build-runtime.sh、make-patches.py、runtime-chunks.py、ci-fetch-assets.sh、check-*.mjs） | 上游 `scripts/` + `Makefile` | 保留；`build-runtime.sh` 的版本源与 Node 版本必须抬 |
| `bundle/android`、`files/*.cjs`、`third_party/`、`preset-razor-plugin`、`preset-skills-plugin` | `vendor/*`、`vendor/im/*`（+309）| 结构不同，无迁移义务；插件需重装验证 |
| `docs/agents/*`（含 `release-checklist.zh.md`、`runtime-delta.md`） | `docs/`（+`core-guidelines`、`upgrade-guide`、`persistence-changes`） | 我们的文档体系继续，但要并入上游 78 条迁移点 |
| `.github/workflows/*`（apk/publish/sign-upgrade） | `.github/workflows`（删除 1 条） | 保留，`publish-apk.yml:86` 的 tag 断言继续生效 |

顺带记一条：工作区那棵树**落后**于真仓库——`.git` 是空仓库（无 commit），目录 mtime 停在 12-07；`main@973d052` 上才有 vc185~vc188 的成果。

---

## 三、表二：`main@973d052` → v0.3.0-rc.1（含「工作区落后多少」）

### 3.1 工作区落后 main 的内容（升级前必须补齐）

| 项 | 位置 | 来源 |
|---|---|---|
| P3 浏览器面板化（工具走 `aiBrowserEnsurePane()`，不占 Fullscreen） | `b5a5961` merge vc187 | 工作区无 |
| 统计药丸/弹层交回官方（R1 开关式） | `3f3b390`（vc188） | 工作区无 |
| mobile-ui 版本三处同源 `1.1.0-251`（I20） | `3fce278` + `EngineManager.kt:8535` | 工作区无 |
| `tools/check-tag-source.sh` 三态自检 | `2765ce8`、`5c62a28` | 工作区无 |
| 发布检查单 | `docs/agents/release-checklist.zh.md`（`973d052`） | 工作区无 |
| CHANGELOG 的 vc157 小节（`version.sh` 会因此失败） | `5d433c3` | 工作区无 |

⇒ 升级计划必须以 `/root/gh187 main` 为基线切分支，**不能**拿工作区那棵动手。

### 3.2 我们的锚点 vs 上游（接口面）

| 锚点 | 我们的值 | 0.3.0-rc.1 要求 | 差距 |
|---|---|---|---|
| 引擎版本 | `tools/engine-version.txt` = `0.2.2-rc.5` | `0.3.0-rc.1` | 抬 |
| app 版本 | `0.2.2-rc.5` / `188` | `0.3.0-rc.1-1` / `200` | 抬（I22） |
| mobile-ui | `1.1.0-251`（三处同源） | 续号到 `1.1.0-252`（CI 闸门只认 `1.1.0-<数字>`） | 抬 |
| Node | `24.22.1` | `^24.22.3` | **不满足，必抬** |
| pnpm | `11.28.5` | 无硬要求（上游用 pnpm 10/11 均可） | 观察 |
| 内核依赖 | Ubuntu 24.04.5 / proot 5.1.107.102 / talloc 2.5.0 / shmem 0.7 | 不变 | 无 |
| runtime 补丁 | 6 个 diff + `pins.json`（仅 `0.2.2-rc.1/rc.3/rc.5` 段） | 需 `0.3.0-rc.1` 段 | 重做 |
| 插件兼容表 | 3 处写 `"0.2.2-rc.5": "compatible"` | 加 `0.3.0-rc.1` | 加 |
| 平台裁剪 overlay | 7 行（`subprocess`/`attachment-local`/`shell-env`/`tool-fs-search`/`open-in-app`/`ui-open-in-app`/`directory-picker`） | 原生依赖清单变了（koffi/sharp/node-pty 扩散） | 重写 |

---

## 四、关键包 breaking 清单（按「影响 Android / 不影响」分组）

### 4.1 影响 Android 运行时（P0）

| 变更 | 官方依据 | 我们的落点（文件:行） | 处置 |
|---|---|---|---|
| Node 必须 ≥24.22.3 或 ≥26.13.1 | `docs/upgrade-guide/v0.2.3-alpha.1/node-24-22-3/guide.zh.md` | `tools/runtime/build-runtime.sh:39 NODE_VERSION=24.22.1` | 抬到 `24.22.3`+，CI/本地缓存同步 |
| 引擎包解包 9.74 MB（+56%） | npm `dist.unpackedSize` | `build-runtime.sh:285-294`（`npm install --omit=dev`） | 重出 rootfs，重量 APK 与首启解包时长 |
| `tool-executor-native/-ptc` 改名 `tool-registry-native/-ptc`；`setExecutor`→`setRoot`；移除 `register(when)/resolve/schemas` | `v0.2.3-alpha.2/tool-registry-roots` | `engine-overlay/disable-native.yml`（未点名，但 overlay 的 id 集依赖 base bundle）；`EngineManager.kt:7266 REQUIRED_ENTRY_IDS` | 用 `--dump-config` 重校 4 个必需 entry id |
| `dsh-session` 不再是插件 → 挂 `dsh-session-store` | `v0.2.3-alpha.3/session-store-package` | 官方 base bundle 已改；我们不改 profile 即无感 | 只需回归会话创建/恢复 |
| 会话数据层 `ctx.sessionData` + `dsh-session-data-persisted` provider | `v0.2.3-alpha.3/session-data-package` | 同上；`Session` 接口加 `readonlyView/prepare` | 回归 fork/恢复/校验 |
| SQLite 持久化改「每事件一行」，schema v1→v3，`frameEvents` 移除，旧版打不开 v3 | `v0.2.3-alpha.2/sqlite-event-rows` | 我们默认 JSONL（不用），但 `packages/session` 下已有 `session-format-v0-to-v4` 链 | 保持 JSONL；若试用 SQLite 先备份 `.segments/sessions.sqlite*` |
| 执行环境改名 `dsh-environment*`→`dsh-exec-host*`，线协议 `{1,0}` | `v0.2.3-alpha.4/exec-host-rename`、`v0.2.3-alpha.3/environment-protocol-1` | 我们只用 local（`DirectLaunch.kt` 直启 node），无 SSH | 低风险；清理旧行名即可 |
| `attachment-local` 仍依赖 `sharp@0.35.5` | `packages/attachment/attachment-local/package.json` | `engine-overlay/disable-native.yml:15`（该文件已废弃） | **实际启用**（12-16 更正：PRoot glibc 下 sharp linux-arm64 可加载） |
| `subprocess-local` 仍依赖 `node-pty@1.2.0-beta.15` + `koffi` | `packages/subprocess/subprocess-local/package.json` | `disable-native.yml:13` | **保持禁用** |
| `koffi@3.1.1` 扩散到 fs-local / session-persistence-jsonl / session-persistence-sqlite / host-directory-picker-native | 上述四个 `package.json` | 我们需要 `fs-local`（文件读写核心） | **已真机验证通过（12-13）**：预构建 `@koromix/koffi-linux-arm64` 在 proot/glibc 2.39 下 `require` + `dlopen('libc.so.6')` + `getpid()` 全通，`--ignore-scripts` 亦可；fs-local / jsonl `import` 阶段不 eager 加载 koffi。详见 `_probe-koffi-20261213.md` |
| overlay 自身有 YAML 缩进缺陷：`- id: ui-open-in-app` 下一行 `disabled: true` 顶格 | `engine-overlay/disable-native.yml` 倒数第 2 行 | 同一文件 | 顺手修正，否则该行可能没生效 |

### 4.2 影响 mobile-ui 与插件（P0/P1）

| 变更 | 官方依据 | 我们的落点 | 处置 |
|---|---|---|---|
| React 18.3 → **19.3**，客户端插件从模块表拿 React19 | `v0.2.3-alpha.2/react-19-client-runtime` | `mobile-ui-plugin/*`（10 子包均为手写 JS，14 个 `.js`、0 个 `.tsx`，仅在可选设置分节 `require('react')`）；`app/src/main/assets/ui-fixes.js` | **无需重编**（只打包 zip）；运行时验可选分节是否仍能拿到 React19 |
| 新增标准 props `useMediaQuery`/`useMobile`（`uiResponsive` 服务），手工构造 Slot props 必须带 | `v0.2.3-alpha.2/responsive-standard-props` | 我们的窄屏布局（I21）大量依赖 `matchMedia`/`isMobileDevice` | 改为读 hooks；若走 DOM 级注入则保留但要验 |
| `settings.general.item` 内多行迁到分组 slot（`…group.display.item` / `.interaction.item` / `.data.item` / `.updates.item`） | `v0.2.3-alpha.2/general-settings-group-slots` | mobile-ui 的设置注入（若有） | 改 target slot |
| `conversation.session.panel.indicator` 插槽 **删除**；改用 `ctx.sessionActivities.registerSource` + `conversation.session.panel.activity.icon` | `v0.2.3-alpha.3/session-panel-indicator-removed` | vc188 的「统计药丸 R1」（`3f3b390`） | **必改**：药丸改活动源 + keyed 图标 |
| `@deepseek-ai/dsh-client-ui-rewind` 整个 bundle 移除（`ctx.rewind`/`rewind` Remote/撤回按钮） | `v0.3.0-alpha.1/client-ui-rewind-removed` | 10 个子包里若引用 | 清理 |
| bundle 插入的行改为加载 **bundle 自己声明的包**（`bundle-row-package-selection`） | `v0.2.3-alpha.2/bundle-row-package-selection` | 我们曾经「profile 内装副本覆盖内置行」的玩法（18 个社区插件） | **降级为不影响**：社区插件不管了，只影响以后手工装插件的行为 |
| 内置插件页描述表 `MP_PLUGIN_DESCS`（156 条）里有 **9 个包在 0.3.0 已不存在**，10 个新默认包没有描述 | 无（我们自己的 UI 层） | `mobile-ui-plugin/dsh-android-mobile/lib/client.js:2119-2163` | 内置插件更新项：删 9 补 10（见 4.4） |
| `apply_patch` 默认跟随 `edit`（默认组合开始提供 `apply_patch`） | `v0.2.3-alpha.2/apply-patch-default-on` | 预设/权限白名单、模型请求面 | 决定是否显式 `applyPatch: false` |
| `dsh-tool-office`→`dsh-tool-document`，`office_*`→`document_*` | `v0.2.3-alpha.2/office-tools-renamed-document` | 4 个自有插件/预设的工具白名单（当前 grep 无命中） | 升级后复查 |
| 新增客户端包：`client-ui-connectors`、`client-ui-exec-host`、`client-ui-responsive`、`client-ui-rewind`（移除前）等 | npm 依赖差 | profile bundles 列表（我们 23 条） | 由官方 base 带来，无需手加 |

### 4.3 不影响 Android（折叠一节）

- **桌面/发布链**：`apps/desktop` +105/−88、`apps/desktop-publisher` 新增 57 文件、`apps/web` +211。与 PRoot 单运行时无关。
- **连接器**：`packages/connector` +297（飞书/钉钉/Notion/Linear/企微/腾讯文档/腾讯会议/upstream-skills）。不装不载。
- **实验区大挪移**：`packages/experimental` +1850/−318，`client` +853/−273，`session` +189，`core` +136，`account` +121，`host` +120，`extensions` +84，`mcp` +52。
- **CUA**：`cua-macos`/`cua-windows`/`cua-animations`/`cua-mcp`（`dsh-cua-mcp` 进入默认依赖）。Android 上 CUA 走我们自己的 uiagent 插件，不接上游。
- **工程体系**：`snapshots/*`（+466/+78）、`.agents/notes` +369、`vendor/im` +309、`benchmarks`、`website`、`python`、`scripts`、`patches`（上游自己也带 `patches/` 目录）。

### 4.4 内置插件体检（**社区插件已排除，本节只谈随 APK 的 15 个内置件**）

| 内置件 | 组成 | 对 0.3.0 的结论 |
|---|---|---|
| 3 个 tgz | `dsh-android-market`、`dsh-agnes-multimodal`、`dsh-app-pet` | 依赖 `dsh-plugin-manager` / `dsh-compaction-image-offload` / `dsh-tools`，0.3.0 全在；只需重打包 + 兼容表加行 |
| 12 个 assets zip / 10 个 mobile-ui 子包 | `dsh-android-mobile`（主）、`browser`、`browser-pane`、`bubble`、`logs`、`pet`、`root`、`shell`、`statusbar`、`uiagent` | 真实 import 面 = `dsh-client-modules` / `dsh-tools` / `dsh-shell` / `dsh-session` / `dsh-plugin-manager`，**全部仍在**；风险在 React19 与插槽删除，不在包名 |
| `bundle/android`（cordis.patch.yml） | `session-query-sqlite`（`path` / `openAt`）、`plugin-manager`（`registry` / `fallbackRegistries`） | 4 个字段在 0.3.0 源码里逐一核到，**配置不用改** |
| 插件页描述表 `MP_PLUGIN_DESCS` | `mobile-ui-plugin/dsh-android-mobile/lib/client.js:2119-2163`，156 条 | **唯一实质待改**：9 个包已消失、10 个新包无描述 |

**真实 import 扫描**（用 0.3.0 的 508 个包名逐个比对）：**0 处失效**。那 9 个「消失的包名」全部只出现在**描述表**里，属于文案层：

```text
dsh-agent-presets / dsh-client-runtime / dsh-client-ui-settings-plugin-inventory /
dsh-client-ui-settings-plugins / dsh-code-runtime-worker-thread / dsh-host-apiproxy /
dsh-settings-file / dsh-tool-subagent-report / dsh-workflow-worker-thread
```

**新增描述待补**（0.3.0 新默认依赖）：`dsh-client-ui-connectors`、`dsh-client-ui-exec-host`、`dsh-cua-mcp`、`dsh-latest-reminder`、`dsh-office-frame-forwarding-bundle`、`dsh-read-aloud-bundle`、`dsh-sdk-preset`、`dsh-session-auto-resume`、`dsh-session-persistence-sqlite`、`dsh-timeline`。

> 结论：**内置插件这一侧没有「包名级」的破坏**，只有「前端契约级」的破坏（React19 / `session.panel.indicator` 删除 / responsive props）与「文案表过期」两件事。

---

## 五、包清单变化（精确到名字）

**新增进默认依赖的 10 个**：`dsh-client-ui-connectors`、`dsh-client-ui-exec-host`、`dsh-cua-mcp`、`dsh-latest-reminder`、`dsh-office-frame-forwarding-bundle`、`dsh-read-aloud-bundle`、`dsh-sdk-preset`、`dsh-session-auto-resume`、`dsh-session-persistence-sqlite`、`dsh-timeline`。

**从默认依赖移除的 2 个**：`dsh-deepseek-chat-import`、`dsh-personalized-recommendations`。

**源码树里新增 112 个 `package.json`**（含 `@fixture/*` 测试夹具），删除 16 个。删除中与我们相关的：

| 旧包 | 新归属 |
|---|---|
| `packages/core/tool-executor-native`、`tool-executor-ptc` | `tool-registry-native`、`tool-registry-ptc` |
| `packages/document/tool-office` | `document/tool-document` |
| `packages/credentials/deepseek-account` | 拆 `account/deepseek-auth` + `account/deepseek-account` |
| `packages/client/ui-settings-plugins`、`ui-settings-plugin-inventory` | 并入设置分组 slot 体系 |
| `packages/experimental/action-cards` 等 4 个推荐类包 | 合并为 `client-ui-*` 形态 |
| `packages/experimental/ptc-runtime-python` | 由 `ptc-runtime` + python 资源取代 |
| `packages/session/tool-working-directory` | `context/working-directory-context` |

**依赖抬版里的非 dsh 项**：`@deepseek-ai/cordis ~4.1.0→~4.2.0`、`cordis-plugin-include/loader 1.1→1.2`、`cordis-plugin-timer 1.2→1.3`、`schemastery 3.19→3.20`、`node-addon-require-builtin 0.1.9→0.1.10`。

---

## 六、我们代码里的绑定面（升级时必须逐个改/验）

| 文件:行 | 内容 | 影响 |
|---|---|---|
| `tools/engine-version.txt:1` | `0.2.2-rc.5` | 引擎版本唯一来源，抬到 `0.3.0-rc.1` |
| `tools/app-version.txt:1-2` | `versionName=0.2.2-rc.5` / `versionCode=188` | 抬到 `0.3.0-rc.1-1` / `200` |
| `tools/mobile-ui-version.txt:1` | `1.1.0-251` | 与下面两处必须同源（I20） |
| `mobile-ui-plugin/dsh-android-mobile/package.json` | `version: 1.1.0-251` | 同上 |
| `app/src/main/java/com/dsh/android/EngineManager.kt:8535` | `MOBILE_UI_VERSION = "1.1.0-251"` | 同上 |
| `tools/runtime/build-runtime.sh:38` | `DSH_VERSION` 取 `engine-version.txt` | 自动跟随 |
| `tools/runtime/build-runtime.sh:39` | `NODE_VERSION=24.22.1` | **低于新下限，必改** |
| `tools/runtime/build-runtime.sh:280` | `exec /usr/local/bin/node /opt/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` | 启动器路径不变，需实测新 bin.js 参数 |
| `tools/runtime/build-runtime.sh:285-294` | `npm install @deepseek-ai/dsh@$DSH_VERSION` | 体量 +56%，缓存与解包时长要重测 |
| `runtime/patches/pins.json` | 6 个 diff × 3 个版本段（`0.2.2-rc.1/rc.3/rc.5`） | 新增 `0.3.0-rc.1` 段，旧段保留 |
| 同上：`attachment-durability.diff` | `dsh-attachment-local/lib/index.js` | 该包**实际启用**（12-16 更正）→ 补丁保留 |
| 同上：`deepseek-tool-order.diff` | `dsh-llm-deepseek/lib/index.js` | 必重做 |
| 同上：`fail-loud-exit.diff` | `dsh-app-boot/lib/index.js` | 必重做（救援阶梯依赖它） |
| 同上：`image-media-type.diff` | `dsh-client-ui-conversation/lib/client.js` | 前端包已重编译，锚点必漂 |
| 同上：`llm-tool-call-id-fallback.diff` | `dsh-llm/lib/index.js` | 必重做 |
| 同上：`pi-ai-tool-call-id.diff` | `dsh-llm-pi-ai/lib/index.js` | `pi-ai` 在 0.3.0 有 3 条专门迁移（model-catalog / request-defaults / 1.9-catalog） |
| `engine-overlay/disable-native.yml:13,15` | 曾禁 `subprocess`、`attachment-local` | 12-16 更正：overlay 已废弃、不参与构建；两者改为补丁放行（glibc 预构建可用） |
| `engine-overlay/disable-native.yml` 末尾 | `ui-open-in-app` 行缩进破损 | 修正 |
| `agnes-multimodal-plugin/dsh-agnes-multimodal/package.json:44` | `"0.2.2-rc.5": "compatible"` | 加 `0.3.0-rc.1` |
| `market-plugin/dsh-android-market/package.json:30` | 同上 | 同上 |
| `third_party/dsh-app-pet/package.json:44` | 同上 | 同上 |
| `app/src/main/java/.../EngineManager.kt:6415` | 探针 `node /opt/dsh/.../bin.js` | 探针参数对新 CLI 重校 |
| `app/src/main/java/.../EngineManager.kt:7266` | `REQUIRED_ENTRY_IDS = agent-loop/webserver/modules/connection` | 用 `--dump-config` 重校 |
| `app/build.gradle.kts:49`、`:286` | `versionCode = 98`、`versionName = "0.2.2-rc.5-debug.13"` | CI 会用 `app-version.txt` sed 覆盖（`apk.yml:254-255`），本地构建要记得同步 |
| `.github/workflows/publish-apk.yml:86` | `tag == "v"+versionName` 断言 | 带 `-1` 后缀 ⇒ 只能 API 手工建 Release（I22） |
| `.github/workflows/apk.yml:254-255` | sed 覆盖 gradle 版本 | 不用改，但要在分支上生效 |
| `tools/version.sh:22,45` | 读 `app-version.txt` / `engine-version.txt`，并验 CHANGELOG 小节 | 新版本号必须写 CHANGELOG，否则 preflight 失败 |

---

## 七、自有改动清单（请主人逐条勾选，默认全保留）

> 抽取口径（按主人确认）：`main@973d052`（1703 提交）相对上游 `v0.2.2-rc.5` 的**全量差异**，按模块归类，每条标注来源。默认按「条目 10 = A：行为对齐官方、Android 壳与 mobile-ui 保留、自有补丁默认开启」全部重放；主人在「保留」列打 ✗ 的，我会在计划阶段 3 里删掉对应重放步骤。

| ID | 自有改动 | 位置 | 来源 | 0.3.0 下的风险与处置 | 保留 |
|---|---|---|---|---|---|
| C01 | Kotlin 壳 + PRoot 单运行时（首启解包、proot 翻译、三态可用性） | `app/`、`runtime/*.kt` | `4efa797`、`e442436`、`673ea55` | 低；Node 版本与 bin.js 参数需重验 | ☑ |
| C02 | 救援阶梯（L1~L4 + AI 自助修复通道 + `try-boot`） | `EngineManager.kt`（救援相关段） | `1e0…`~`vc149` 多条 | 中；`fail-loud-exit.diff` 是它的判据来源，补丁必须重做 | ☑ |
| C03 | `engine-overlay/disable-native.yml` 平台裁剪 | 同左 | 长期 | 高；原生依赖扩散，需重写与补行 | ☑ |
| C04 | 6 个 runtime 补丁 + `pins.json` 机制 | `runtime/patches/`、`tools/runtime/make-patches.py`、`apply-patches.py` | 长期 | 高；6 个全部重做，`attachment-durability` 可评估弃用 | ☑ |
| C05 | mobile-ui 10 个子包（`1.1.0-251`） | `mobile-ui-plugin/` | 长期、最近 `3fce278` | 高；React19 + responsive + 设置 slot + 药丸改活动源 | ☑ |
| C06 | P3 浏览器面板化（工具不占 Fullscreen，走 `aiBrowserEnsurePane()`） | `mobile-ui-plugin/dsh-android-browser-pane`、`assets/browser-pane.zip` | `b5a5961`（vc187） | 中；面板容器 API 与插槽面若变需适配（不变量 I17） | ☑ |
| C07 | 统计药丸/弹层交回官方（R1 开关式） | `mobile-ui` + `EngineManager` 注入 | `3f3b390`、`3fce278`（vc188） | **高**；`session.panel.indicator` 已删，必须改 `sessionActivities` | ☑ |
| C08 | 会话/文件长按七项、`method4` 外部文件打开 | `dsh-android-shell.mjs`、`ui-fixes.js`、`DirectLaunch.kt` | `ec8def4`（vc157） | 中；React19 事件/ref 语义 | ☑ |
| C09 | 注入层 6 个 assets mjs/js（shell/env/root/check-devenv/ui-fixes/webview-polyfill） | `app/src/main/assets/` | 长期 | 中；共享模块表契约变化 | ☑ |
| C10 | 4 个自有插件（agnes-multimodal / android-market / core-memory / app-pet） | 各自目录 + `third_party/` | 长期 | 中；`bundle-row-package-selection` 改变覆盖语义 | ☑ |
| C11 | 3 处插件兼容表（写死引擎版本 → compatible） | `agnes:44`、`market:30`、`app-pet:44` | 长期 | 低；加 `0.3.0-rc.1` 即可 | ☑ |
| C12 | 发布/校验工具链（`version.sh`、`check-tag-source.sh`、`check-*.mjs`、`runtime-chunks.py`、`ci-fetch-assets.sh`） | `tools/` | 长期，`2765ce8`/`5c62a28` | 低；断言值随版本走 | ☑ |
| C13 | 三套 CI（`apk.yml` / `publish-apk.yml` / `sign-upgrade-apk.yml`） | `.github/workflows/` | 长期 | 低；I22 继续生效 | ☑ |
| C14 | ~~20 个社区插件的运行时组合~~ → **不维护**（主人 12-13 指令） | 设备 `$DSH_HOME/profiles/web` | 12-08 恢复 | 不重放、不验收；清装后不装任何社区插件 | ☐ |
| C15 | 文档体系（`docs/agents/*`、`release-checklist.zh.md`、changelog 13 篇） | `docs/` | 长期 | 低；补 0.3.0 小节 | ☑ |
| C16 | 无障碍/悬浮球/edge-to-edge/外部存储（P5/P21 系列） | `app/` | 多条 | 低；纯壳层 | ☑ |

---

## 八、结论

1. **三条硬前置**（缺一条就出不了包）：Node ≥24.22.3、rootfs 全量重建、6 个 runtime 补丁重做 + `pins.json` 新段。
2. **两条最会咬人（重排后）**：① `session.panel.indicator` 插槽被删（我们代码零引用，药丸走 DOM，列为运行时回归项）；② 插件页描述表 `MP_PLUGIN_DESCS` 有 9 条指向已删包、10 个新包无描述。社区插件那条已按主人 12-13 指令移出范围。
2.5 **一个好消息**：内置插件的**真实 import 0 处失效**（用 0.3.0 的 508 个包名逐个比对），破坏只发生在前端契约层（React19 / 插槽 / responsive）。
3. **一条可以偷懒**：`dsh-environment*→dsh-exec-host*` 与线协议 1.0 —— 我们只用 local 直启，不跑 SSH 守护进程，清理旧行名即可。
4. **一份官方剧本**：`docs/upgrade-guide/` 78 条 + `docs/persistence-changes/` 64 条，升级时逐条对照，比猜可靠。
