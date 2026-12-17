# 升级计划：0.3.0-rc.1 → 0.3.0-rc.2（Android 壳，v0.3.0-rc.2-1）

- 编制时间：2026-12-17（12-17 二次评审修订 v3）
- 输入：`deepseek-harness-dsh-v0.3.0-rc.1`（当前基线）＋`deepseek-harness-dsh-v0.3.0-rc.2`（新源码树，工作区已解包）
- 口径：延续 rc.1 的 **A 口径**（行为对齐官方 + 保留 Android 壳 / mobile-ui / 自有补丁默认开），**清装为主**（主人已导出数据）
- 预期工期：**约 2 天**（rc.2 是小版本修补，不动架构；阶段估时合计 2.1 天）

---

## 0. 事实底稿（rc.1 → rc.2 代码对比，已实测）

### 0.1 版本与依赖面

| 项 | rc.1 | rc.2 | 备注 |
|---|---|---|---|
| root `package.json` version | `0.3.0-rc.1` | `0.3.0-rc.2` | 全部 443 个包版本同步抬升 |
| `engines.node` | `^24.22.3 \|\| >=26.13.1` | 同左 | Node 24.22.3 不用换 |
| `packages/*/*/package.json` 数量 | 444 | **443** | **唯一删除：`@deepseek-ai/dsh-cua-bundle`**；无新增包名 |
| `@deepseek-ai/dsh` npm 默认 dependencies | 99 | **98** | 仅 `- @deepseek-ai/dsh-cua-bundle`，无新增 |
| upgrade-guide 新条目 | — | **仅 1 条** `v0.3.0-rc.2/cua-native-cleanup` | 只影响“从源码构建过实验版”的 `make clean`，与 Android 产物无关 |
| `docs/persistence-changes` | — | 仅 9 个 README/i18n 文档 diff（无格式/迁移新增） | 会话格式不变 |

### 0.2 CUA 内置化（rc.2 唯一的结构性改动）

```text
packages/experimental/{cua,cua-animations,cua-macos,cua-windows,cua-mcp,app-cast}
  → packages/computer-use/*（包名不变）
packages/bundle/web-app：
  + cua.patch.yml（进入 bundle.patch 列表；package.json files/exports 同步）
  + dependencies：dsh-app-cast / dsh-computer-use / dsh-cua / dsh-cua-animations / dsh-frame-forwarding
  + optionalDependencies：dsh-cua-macos(os:darwin) / dsh-cua-windows(os:win32,linux)
packages/boot/app-boot/src/migrate-cua.ts（新增）
  profile 加载时：若 manifest 的 bundles/deps 含 @deepseek-ai/dsh-cua-bundle：
    - 从 bundles/dependencies 摘掉它
    - 往 cordis.patch.yml 插 cua-runtime 组（自定义 profile 且无 web 时取 web-app/cua.patch.yml）
    - 补 ui-cua enabled:true
  → profile.ts:784 调 migrateCuaBundle(...)
```

`cua.patch.yml` 的平台开关（PRoot 下 `process.platform === 'linux'`）：

```yaml
ui-cua:      disabled: !!js "process.platform !== 'darwin' && process.platform !== 'win32'"  # linux → 禁用
cua-macos:   disabled: !!js process.platform !== 'darwin'                                  # 禁用
cua-windows: disabled: !!js process.platform !== 'win32'                                   # 禁用
cua-runtime 组下 cua-provider-registry / frame-forwarding / app-cast / cua-animations：inject: [cuaEnabled]
```

> 注：`dsh-cua-windows` 的 `os` 含 `linux`，属 web-app 的 optionalDependencies；在 `--ignore-scripts` + `npm_config_os=linux` 的 rootfs 构建里会**真的装进 rootfs**，所以阶段 1 要观察体积与启动日志（虽然 `disabled` 使其不激活）。

### 0.3 其它源码变更（非注释类，全部列出）

| 包 | 变更 | 对我们的影响 |
|---|---|---|
| `packages/client/ui-plugin-manager` | 新增 API `pluginNavigation.openItem(id)`；新增 slot `plugins.item.control`（keyed/root）；卡片 artwork 支持自定义 `icon`；`cardEnd` 改为必渲染（`<div class=cardEnd>` 恒出现）；CSS 删掉 `dsh-cua-bundle` 专属规则 | **实测 npm rc1/rc2 的 CSS Module hash 不变（均为 `X_2TxG`）**；但 `cardEnd` 恒渲染（多一个 div 子节点）、新增 slot/icon → 插件页布局/点击必查；mobile-ui 的 `qSYn7G_*` 是更早版本的旧 hash，由现有别名桥接映射到 `X_2TxG`，本次无需新增别名 |
| `packages/client/ui-session-panel` | 活动分节折叠预算修复：手动展开不再改变 10 项预算；`fold` 只看 `autoCollapsed` | 非破坏；手机上活动面板折叠表现略变 |
| `packages/core/agent-loop` | 配置项 `agents` 从 `z.never()`（配置即报错）→ **忽略 + 警告** | 放宽，不破坏 |
| `packages/llm/llm-deepseek/listing-cache.ts` | `info` 日志只在 listing 变化时打；`notify` 逻辑同 | 仅日志量变化 |
| `packages/boot/app-boot/profile.ts` | 调 `migrateCuaBundle` | 首次启动会读/可能改写 `profiles/*/package.json` 与 `cordis.patch.yml` |
| `packages/experimental/office-frame-forwarding-bundle/cordis.patch.yml` | `frame-forwarding` 行改为顶层 `- id: frame-forwarding / inject: []`（不再依赖 cua） | Office 预览在 Linux 上不再受 cuaEnabled 影响 |
| 其它（ui-deliverables/session-log-export/file-upload/ui-settings/client-modules/core-tools/open-in-app/ui-chat/ui-trajectory/llm-pi-ai/liveshare/read-aloud 等） | 仅注释/文档路径改动（`.agents/notes/...`→`docs/...`） | 无 |

### 0.4 我们侧接触面预判（代码级）

| 面 | 预判 | 阶段1/3 必查 |
|---|---|---|
| 6 个补丁目标 | `ui-conversation` src 无改（image-media-type 锚点稳）；`attachment-local` 仅 package.json（fsync 锚点稳）；`dsh-llm-pi-ai` 仅注释；`dsh-app-boot/profile.ts` 与 `dsh-llm-deepseek/listing-cache.ts` 有实质改 → 锚点需重跑 `make-patches.py` 验证 | `make-patches --version 0.3.0-rc.2 --check` 预检 + 正式生成；`apply-patches --dsh-version 0.3.0-rc.2 --require-version` 6/6；pins 加 0.3.0-rc.2 段（保留 rc.1 段） |
| 老文本锚点 | `check-engine-anchors.mjs` 仍查 5 个（flock / fail-loud / terminal-shell / attachment-fsync 等） | 阶段 1 先跑一次，缺失项要改 Kotlin 或确认已废弃 |
| mobile-ui DOM 选择器 | `ui-conversation`、`ui-primitives` src **完全未动**；实测 npm rc1/rc2：`ui-conversation` 均 `wSkVaW`，`ui-plugin-manager` 均 `X_2TxG`（删 CSS 规则不改 hash）；mobile-ui 的 `qSYn7G_*`/`Y0dWHa_*` 是更早版本旧 hash，靠既有「CSSModule 别名桥接」维持 | 抓 `mobile-polish` WebView console（logcat/chromium 或 CDP）确认别名桥接；DOM 查元素同时带旧/新类名；插件页实测（#13）；不要把 `app.log` 当 WebView console 日志源 |
| `MP_PLUGIN_DESCS` | 唯一删除包 `dsh-cua-bundle` 不在描述表（grep 0）；无新增包名 → **无需改描述表** | 用 rc.2 443 包名重跑比对，期望 0 条指向不存在包（4 条历史残留维持） |
| 3 个随包插件 tgz | 改 `dshReleases` **必须同时抬版本号**：`BundledPlugins.kt` 只在 `entry.version > prev.version` 时重装（当前设备 state 已记 `1.0.0/1.0.0/1.0.3`，`bundled:true`）→ 同版本只改 json 的 tgz **不会装到老设备上** | 版本：market `1.0.0→1.0.1`、agnes `1.0.0→1.0.1`、app-pet `1.0.3→1.0.4`；重打 tgz/manifest；同步 `docs/agents/bundled-plugins.md` 的文件名/state 示例；真机验 state 三个新版本 |
| `engine-overlay/disable-native.yml` | 仍为废弃文件，不参与构建 | 不动 |
| `bundle/android` | 字段不变（session-query-sqlite / plugin-manager） | 保持 |
| build-runtime 参数 | NODE 24.22.3 / PROOT 5.1.107.105 / CA 20261130ubuntu0.24.04.1 均不用动 | 只需跑一次 |
| WebView 降级 | 无 `webview-compat.zip`，同 rc.1 no-op | 无 |

### 0.5 首版计划评审修补（12-17，v1→v2）

| 首版漏洞 | 修正 |
|---|---|
| 阶段 2 要 `version.sh` PASS，却把 CHANGELOG 留到阶段 5 —— `apk.yml:269` 跑 `sh tools/version.sh --check`，要求 CHANGELOG 最新标题 = versionName、vc = versionCode（`CHANGELOG` 当前最新是 `0.3.0-rc.1-1 vc200`） | **CHANGELOG 的 `0.3.0-rc.2-1` 小节（含 `vc=201`）提前到阶段 2** 与版本号同提交；阶段 5 只补全正文 |
| `apply-patches.py --check --require-version 0.3.0-rc.2` 参数错误（实际 `--dsh-version` 是带值参数，`--require-version` 是布尔；还需 `--prefix`） | 命令改为 `apply-patches.py --prefix <engine> --dsh-version 0.3.0-rc.2 --patches runtime/patches --require-version [--check]` |
| `check-engine-patch-marks.mjs` 少传 `<engineDir>`；且漏了 `check-engine-anchors.mjs` | 两条都写进阶段 1（先 anchors 后 patch-marks） |
| 3 个插件只加 `dshReleases` 不抬版本 → `BundledPlugins` 版本相等不重装，老设备拿不到新 tgz | 三个插件 PATCH 版本各 +1，同时改包内版本与 `dshReleases`，验设备 state 更新 |
| 只写「插件页 hash 审计」，没写 mobile-ui 的别名桥接与具体 hash | 写明 `qSYn7G_*`/`Y0dWHa_*` 是 mobile-ui 旧 hash、由别名桥接维持（v2 曾误标为「属 ui-plugin-manager、预计换 hash」，v3 已按实测纠正，见 0.5.1） |
| profile 迁移只查 `web` | 设备上实际有 `web` 与 `rescue` 两个 profile（均含 `@deepseek-ai/dsh-web-app`、无 cua-bundle）→ 两个都做前后哈希 no-op 断言 |
| smoke 没写 `_smoke-repo-rc2` 怎么来、没写断言脚本同步 | 增加创建步骤；断言改动同步到 `_smoke/` 与仓库 `docs/plan/smoke/phase1-smoke-inner.sh` |
| 漏了版本字符串 sweep / README 最新版回填 / `verify-rc3-device.sh` | 补进阶段 2/5/可选验收 |
| 首版「1~1.5 天」与工作量表 2.1 天矛盾 | 改为「约 2 天」 |
| 分支基点写 `11ed58f`，实际文档提交后 HEAD 是 `2facff1` | 改为当前 HEAD（`2facff1`，含 rc.2 计划提交） |

### 0.6 12-17 预检已做（真实 npm 包，非仅源码）

- 已从 npm 实拉 rc.2 的 `dsh-app-boot` / `dsh-llm-deepseek` / `dsh-llm-pi-ai` / `dsh-llm` / `dsh-attachment-local` / `dsh-client-ui-conversation`，在临时假引擎上跑：
  - `make-patches.py --engine <tmp> --version 0.3.0-rc.2 --check` → **6 个全部 `[WANT]`，0 FAIL**
  - 生成 diff 并实际 `apply-patches.py --prefix <tmp> --dsh-version 0.3.0-rc.2 --patches runtime/patches --require-version` → **6/6 OK**，再 `--check` → **6/6 已应用**
  - `check-engine-patch-marks.mjs <tmp>` → **必检 2/2 命中**（fail-loud-boot、attachment-fsync）；3 个 optional ⚠️ 同 rc.1
- 老文本锚点 `check-engine-anchors.mjs <tmp>`（补拉 `node-addon-system@0.1.2`）：**5/5 全中**（flock-platform / fail-loud-app-boot / fail-loud-release / terminal-shell / attachment-fsync）
- UI 产物实测（npm 包 `lib/client.js`）：
  - `dsh-client-ui-plugin-manager` rc.1 与 rc.2 的 CSS Module hash **均 `X_2TxG`**（不因删一条 CSS 规则而换 hash）
  - `dsh-client-ui-conversation` rc.1 与 rc.2 均 `wSkVaW`（125 次）
- CUA 行为（源码+单测）：`packages/bundle/web-app/tests/cua-platform.spec.ts` 明确断言 linux 下 `ui-cua` 不加载、**不 import `dsh-computer-use`**、`cua-runtime` 组在无 `cuaEnabled` 时过滤子行；`!!js` 的 YAML 解析在 rc.2 `app-boot` 的 config-schema 中明确受支持
- 设备实况：`web` 与 `rescue` 两个 profile 的 `package.json` 都只有 `@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-web-app`（无 `dsh-cua-bundle`）；三个随包插件 state 为 `1.0.0/1.0.0/1.0.3`、`bundled:true`

### 0.5.1 v2→v3 二次评审修补（12-17）

| v2 的错误/遗漏 | v3 修正 |
|---|---|
| 断言 `qSYn7G_*`/`Y0dWHa_*` 属 ui-plugin-manager 且 CSS 改会换 hash，并把风险标「中高」 | 实拉 npm 包对比：ui-plugin-manager rc1/rc2 均 `X_2TxG`（删一条 CSS 规则不换 hash）；conversation 均 `wSkVaW`；`qSYn7G` 是更早版本旧 hash，由 mobile-ui 既有别名桥接映射 → 风险降为「DOM 变化致视觉回归」，不再假设换 hash |
| 要求去 `app.log` 看 `CSSModule 别名桥接` 日志 | WebView console 不写 `app.log`。改为 `logcat`/chromium console 或 CDP 查元素双类名（`qSYn7G_card` + `X_2TxG_card`） |
| 未实测 rc.2 补丁锚点，只是计划里「要跑」 | 已实拉 npm 包预检：`make-patches --check` 6 WANT；临时引擎实际打补丁 6/6 OK；patch-marks 必检 2/2；anchors 5/5（补 `node-addon-system@0.1.2`） |
| 未记录 CUA 在 linux 的设计保证 | 引上游 `cua-platform.spec.ts`：linux 不 import `dsh-computer-use`、cua-runtime 过滤 `cuaEnabled` 子行；`!!js` 在 app-boot config-schema 中明确支持 → CUA 风险降级，但仍保留真机断言 |
| 随包插件只改 `manifest.json`/tgz，没写文档同步 | 补 `docs/agents/bundled-plugins.md` 文件名/state 示例、`plugin-data-repair.md` 旧 tgz 说明 |
| 阶段 5 只写「rootfs+manifest+runtime-chunks」 | 对齐 `publish-apk.yml`：APK、`plugins-mobile-ui-1.1.0-253.zip`、`runtime-chunks.json`、`rootfs-*.tar.xz`（含 part1..3）、`manifest.json`；`SHA256SUMS.txt` 要等全部上传后重算全量（非只有 APK 一行） |
| README 只提 `README.md` | 补 `README.en.md`（当前还停在 v0.2.2-rc.3）；另按 release checklist 补 `docs/plan/progress.md` |
| 未写 CI 其余固定门禁 | 阶段 2 明确 JS 语法、UI 契约（`--dead`/`--max 68`）、单测三条自动门禁；若改 client.js 先本地过 |
| smoke 断言基线只在 `_smoke` | 两处 README 基线（`_smoke/README.md` 与 `docs/plan/smoke/README.md`）都要更新 |

---

## 阶段 0：前置准备（~0.2 天）

### 0.1 分支与回滚锚点
```bash
git switch upgrade/v0.3.0-rc.1
git switch -c upgrade/v0.3.0-rc.2      # 从当前 HEAD（2facff1，含全部 rc.1 修复 + rc.2 计划）切出
git tag pre-0.3.0-rc.2-rollback upgrade/v0.3.0-rc.1 && git push origin pre-0.3.0-rc.2-rollback
```

### 0.2 rc.2 包可得性
- npm registry 确认 `@deepseek-ai/dsh@0.3.0-rc.2` 可下载（deps 98，无 `dsh-cua-bundle`）
- `@deepseek-ai/dsh-web-app@0.3.0-rc.2` 依赖里带 `@deepseek-ai/dsh-cua-windows`（os:win32,linux）→ 注意 Linux 上会装进 rootfs

**验收点**：分支/回滚 tag 已推；registry 元数据拿到；rc.2 源码树与 `docs/upgrade-guide/v0.3.0-rc.2` 已确认。

---

## 阶段 1：引擎重建 + 补丁重做（~0.5 天）

### 1.1 版本源与 build-runtime
- `tools/engine-version.txt` → `0.3.0-rc.2`
- `tools/runtime/build-runtime.sh` 的 `NODE_VERSION / PROOT_VERSION / CA_CERTS_VERSION / UBUNTU_VERSION` **不改**（24.22.3 / 5.1.107.105 / 20261130ubuntu0.24.04.1 / 24.04.5）
- 走 CI `workflow_dispatch`（本机 PRoot 跑不了 arm64 chroot，沿用 rc.1 结论）

### 1.2 六补丁重生成与 pins
1. 取 rc.2 npm 包到 `/root/rt-rc2/opt/dsh`（按 build-runtime 同款 `npm_config_platform=linux npm_config_os=linux npm_config_cpu=arm64 npm_config_arch=arm64 npm install --omit=dev --ignore-scripts --no-audit --no-fund @deepseek-ai/dsh@0.3.0-rc.2`）
2. **锚点预检（不写文件）**：
   ```bash
   node tools/check-engine-anchors.mjs /root/rt-rc2/opt/dsh
   python3 tools/runtime/make-patches.py --engine /root/rt-rc2/opt/dsh --version 0.3.0-rc.2 --check
   ```
   - `make-patches --check` 应 6 项均 `[WANT]`（无 `[FAIL]` guard 命中次数异常）
   - anchors 缺失项要么修 Kotlin、要么确认是已废弃的 optional 项
3. **正式生成**（会覆盖 `runtime/patches/*.diff` 并追加 `pins.json` 的 0.3.0-rc.2 段，保留旧段）：
   ```bash
   python3 tools/runtime/make-patches.py --engine /root/rt-rc2/opt/dsh --version 0.3.0-rc.2
   git diff --stat runtime/patches && git diff runtime/patches
   ```
   人工核 6 个 diff（重点 `app-boot`、`llm-deepseek`），确认旧的 rc.1 pin 没被删
4. **本地验证应用**：
   ```bash
   # 先 --check（未打补丁应 6 个 [WANT]）
   python3 tools/runtime/apply-patches.py --prefix /root/rt-rc2/opt/dsh --dsh-version 0.3.0-rc.2 --patches runtime/patches --require-version --check
   # 实际打到本地副本，再 check 应 6 个 [OK]（已应用）
   python3 tools/runtime/apply-patches.py --prefix /root/rt-rc2/opt/dsh --dsh-version 0.3.0-rc.2 --patches runtime/patches --require-version
   python3 tools/runtime/apply-patches.py --prefix /root/rt-rc2/opt/dsh --dsh-version 0.3.0-rc.2 --patches runtime/patches --require-version --check
   ```
5. **补丁标记**（注意脚本要传引擎目录；必检 2 项 + 可选 3 项）：
   ```bash
   node tools/check-engine-patch-marks.mjs /root/rt-rc2/opt/dsh
   # 期望「必检 2/2 命中」：fail-loud-boot、attachment-fsync；可选 3 项 ⚠️ 同 rc.1
   ```

### 1.3 冒烟 + rc.2 专项断言（关键）
- 建 `_smoke-repo-rc2`（复制 `_smoke-repo-rc1` 后替换 rc.1 的 `tools/engine-version.txt` 与 `runtime/patches/`；或从仓库复制 `tools/runtime/apply-patches.py`、`tools/check-engine-patch-marks.mjs`、`runtime/patches/`、`tools/engine-version.txt`）
- 把 rc.2 断言写进 `_smoke/phase1-smoke-inner.sh`，并同步仓库 `docs/plan/smoke/phase1-smoke-inner.sh`：
  1. `dsh --version` = `0.3.0-rc.2`；manifest `runtimeVersion` 含 `dsh0.3.0-rc.2`
  2. `--dump-config`：required `tool-registry-native` / `tool-registry-ptc` / `session-data-persisted` 在；`tool-executor` / `dsh-environment` 不在；无 `invalid plugin`
  3. **CUA 行**：先观察 rc.2 web profile 的 `--dump-config` 输出（`ui-cua`/`cua-runtime` 是否出现、是否带 disabled），再把断言固化：Linux 下 `ui-cua` 不激活；`cua-runtime` 子项不因缺 `cuaEnabled` 把核心启动拖失败；`plugin list` 0 skipping / 0 incompatible。上游单测 `packages/bundle/web-app/tests/cua-platform.spec.ts` 已证明 linux 下不 import `dsh-computer-use`，阶段 1 只是拿真机再确认；若真报 skipping 再查 `bundle/android` 显式禁用
  4. `pins.json` 6 个补丁都有 `0.3.0-rc.2` 段；`apply-patches --check` 在构建机上全过（smoke 脚本已有此断言）
  5. 以上 1~4 是 smoke/构建期断言；App 真机的 `app.log` 断言放在装包后（阶段 2/4）：无 `migrateCuaBundle` 异常、无 `cua` 激活失败、无 `did not activate`
- 装 debug 包后跑：`REPO='/storage/emulated/0/MT2/apks/deepseek harness/_smoke-repo-rc2' sh '/storage/.../_smoke/phase1-smoke.sh'` → 期望 `OK=13 FAIL=0 SKIP=1`（新断言使 OK 数增加后同步更新 `_smoke/README.md` 与 `docs/plan/smoke/README.md` 的基线数）
- 观察 rootfs 体积/解包耗时：记录 rc.2 tar.xz 大小与 `files/runtime/rootfs` `du -sh`，与 rc.1 对比（`dsh-cua-windows` 进包的影响）

**验收点**：CI 成功；`dsh --version=0.3.0-rc.2`；smoke 全绿（`FAIL=0`）；anchors/补丁/插件列表断言全绿；rootfs 体积与耗时已记录。

---

## 阶段 2：Android 壳与版本（~0.3 天）

1. `tools/app-version.txt` → `versionName=0.3.0-rc.2-1` / `versionCode=201`
2. `tools/verify-engine-upgrade.sh:190` 的 `if [ "$V" = "0.3.0-rc.1" ]` → `0.3.0-rc.2`（`version.sh` 用正则从这行提取断言，**保持该行格式**）
3. **CHANGELOG.md 顶部新增**（必须与版本号同提交，否则 `version.sh --check` / CI 失败）：
   ```markdown
   ## [0.3.0-rc.2-1] — 2026-12-17（vc201：引擎 0.3.0-rc.2；CUA 内置化）
   vc=201
   ### 引擎
   - `tools/engine-version.txt` → `0.3.0-rc.2`；唯一删包 `@deepseek-ai/dsh-cua-bundle`，CUA 包迁到 `packages/computer-use/*` 并由 web-app 的 `cua.patch.yml` 管理（Linux 下 disabled）
   - 6 个 runtime 补丁按 rc.2 重生成；pins 增加 0.3.0-rc.2 段
   ### 状态
   - 测试包（prerelease 预备），阶段 4 回归后发版；正文阶段 5 补全
   ```
4. `mobile-ui-version`：源码无改动 → **保持 `1.1.0-253`**（三处同源：`tools/mobile-ui-version.txt`、`package.json`、`EngineManager.kt` 的 `MOBILE_UI_VERSION`；CI 闸门 `apk.yml:148` 只接受 `1.1.0-<数字>`）；若阶段 3 改了 client.js/样式或别名表则 `+1` 并三处同改
5. `sh tools/version.sh --check` → **PASS**（app=0.3.0-rc.2-1 vc=201 engine=0.3.0-rc.2，CHANGELOG 对齐）
6. **版本字符串 sweep**：
   ```bash
   grep -rn '0\.3\.0-rc\.1' --exclude-dir=.git --exclude-dir=node_modules . | grep -vE '\.md:|pins\.json|dshReleases|0\.3\.0-rc\.1:'
   ```
   预期只剩：3 个插件的旧 `dshReleases` 键、`pins.json` 旧段、文档/CHANGELOG 历史；不得有构建脚本/常量漏改
7. CI `apk.yml` dispatch：`mobile-ui` 版本闸门过；`check-apk-assets.py` **20/20**；产出 `dsh-system-debug`
8. CI 固定门禁自动跑：JS 语法 `node --check mobile-ui-plugin/.../client.js`、UI 契约 `node tools/ui-contract/audit.mjs --dead` + `--max 68`、app 单测；阶段 3 如确需改 `client.js`，先在本地跑这两条与 `node --check`

**验收点**：`dsh-system-debug` 产出；真机安装后 versionName `0.3.0-rc.2-1` / vc201；`version.sh --check` PASS；assets 20/20。

---

## 阶段 3：内置插件与 UI 复核（~0.3 天，改动小）

1. **三个随包插件：兼容表 + 版本号一起抬**
   - `market-plugin/dsh-android-market/package.json`：version `1.0.0→1.0.1`，`dshReleases` 加 `"0.3.0-rc.2": "compatible"`
   - `agnes-multimodal-plugin/dsh-agnes-multimodal/package.json`：`1.0.0→1.0.1`，同上
   - `third_party/dsh-app-pet/package.json`：`1.0.3→1.0.4`，同上
   - 跑 `tools/build-bundled-plugins.sh` → 新 tgz 文件名与 `app/src/main/assets/bundled-plugins/manifest.json`（sha256 更新）；旧 tgz 不要手工删除，`prepareAssets` 会写新文件
   - 真机验：`bundled-plugins-state.json` 三个版本变成 `1.0.1/1.0.1/1.0.4`、`bundled:true`；`bundled-plugins-install.log` 三条 `rc=0`；`profiles/web/node_modules/<name>/package.json` 版本一致
   - 同步文档：`docs/agents/bundled-plugins.md` 的 `dsh-…-1.0.0/1.0.3.tgz` 文件名与 state 示例、版本；`docs/agents/plugin-data-repair.md` 的 pet tgz 下载示例（历史说明可保留但标注旧版）
2. 内置插件真实 import 对 rc.2 **443 个包名**扫描：期望 0 失效（唯一删包 `dsh-cua-bundle` 无引用）
3. `MP_PLUGIN_DESCS` 对 rc.2 包名比对：期望 **0 条指向不存在的包**（`dsh-cua-bundle` 不在表；4 条历史残留不动）
4. **CSS Module / 插件页审计（按实测结论，不再假设换 hash）**：
   - `ui-conversation` 的 `wSkVaW` rc1/rc2 均不变；`ui-primitives` 源码未动 → ⋯ 菜单四项注入仍工作
   - `ui-plugin-manager` 的当前 hash rc1/rc2 均 `X_2TxG`；mobile-ui 里的 `qSYn7G_*`/`Y0dWHa_*` 是更早版本旧 hash，已由别名桥接自动映射，**不要按旧假设去改 alias**
   - 真机用 `logcat`/WebView console 搜 `[mobile-polish] CSSModule 别名桥接`（或用 CDP 确认元素同时带 `qSYn7G_card` 与 `X_2TxG_card` 类名）；插件页（#13）重点验 `cardEnd` 恒渲染「多一个子 div」与新 `plugins.item.control` 槽位不破布局/点击；若真退化，改时遵守 UI 契约门禁（不得新增哈希类名，死引用要清）
5. `bundle/android` 复核（session-query-sqlite / plugin-manager 字段不变）

**验收点**：`check-apk-assets.py` 过；`plugin list` 0 skipping / 0 incompatible；插件页 10 子包 + 3 tgz 显示正常、描述无缺失；⋯ 菜单四项真机仍通过；bundled state 三个新版本。

---

## 阶段 4：真机回归（~0.5 天）

- 复跑 **rc.1 的 18 项回归**（`docs/plan/upgrade-0.3.0-rc.1-plan.zh.md` 阶段 4 表），逐条留截图/日志
- **rc.2 新增重点**：
  - `#13 内置插件页`：ui-plugin-manager 改版（新 `plugins.item.control`、`cardEnd` 恒渲染、自定义 icon）+ CSS hash 变化后的布局/点击/文本注入
  - `#14 统计药丸` / `#15 浏览器面板`：确认未受 ui-session-panel 折叠逻辑改动影响
  - 会话活动面板折叠（SessionPanel 变更）：折叠预算不再随手动展开变化，观察正常
  - CUA：Android 上无 CUA 入口、引擎不报错；`app.log` 无 cua 激活失败 / 无 `did not activate`
  - profile 迁移 no-op：**启动前先备份** `files/home/.dsh/profiles/{web,rescue}/package.json` 与 `cordis.patch.yml` 的 sha256；rc.2 首次启动后 diff，期望**字节不变**、无 `cua-runtime` 行被插入；若残留 `dsh-cua-bundle` 才允许迁移，按备份恢复
  - `agent-loop` 旧 `agents` 配置忽略：我们 profile 不应出现相关 warning
  - 三个随包插件新版本 state/日志核对（阶段 3 已验一次，升级后复验）
- **可选加强**：`tools/verify-rc3-device.sh`（如果环境有 adb；script 内自带 ProotProbe 驱动）
- 验收点：18/18 全绿，追加附录 E 记录。

---

## 阶段 5：发版（~0.3 天）

- tag `v0.3.0-rc.2-1`（prerelease，按 I22 走 API 手工建，不 `--clobber` 正式 tag；`target_commitish` 用最终分支 HEAD）
- `versionName = 0.3.0-rc.2-1`（vc201）；**实际 Release 资产清单**（对齐 `publish-apk.yml`；API 手工建也要传齐）：
  - `dsh-android-0.3.0-rc.2-1-arm64.apk`（来自 run 的 `dsh-system-release`）
  - `plugins-mobile-ui-1.1.0-253.zip` + `runtime-chunks.json`（来自 `plugins-mobile-ui` artifact）
  - `rootfs-*.tar.xz`（含 `rootfs-arm64-v8a.tar.xz` 与 `rootfs-part1..3-arm64-v8a.tar.xz`）+ `manifest.json`（来自 `runtime-arm64-v8a` artifact）
  - `SHA256SUMS.txt`：等所有资产上传后，对除自身外的全部文件重算 sha256（`publish-apk.yml` 就是这么重建的，不是只有 APK 一行）
- `CHANGELOG.md` 的 `0.3.0-rc.2-1` 小节正文补全（阶段 2 已建标题与 vc）；`docs/agents/release-checklist.zh.md` 补「引擎小版本升级」章；`docs/changelog/0.3.0-rc.2-1.md` 写回归结果；按 release checklist 在 `docs/plan/progress.md` 追加一节
- 主页 `README.md` 与 `README.en.md` 最新版号/下载表同步到本版（两文件目前分别是 v0.2.2-rc.5 / rc.3，均已过期）
- 发布后自检：`tools/check-tag-source.sh v0.3.0-rc.2-1`、`gh release view v0.3.0-rc.2-1 --json isPrerelease,assets`、`sha256sum -c SHA256SUMS.txt`（资产数/名称与上面清单逐项核对）

---

## 回滚矩阵

| 层 | 回滚动作 | 备注 |
|---|---|---|
| 分支/tag | `pre-0.3.0-rc.2-rollback` → `upgrade/v0.3.0-rc.1`（2facff1 或 11ed58f） | rc.1 已 18/18 验收 |
| 引擎 | `tools/engine-version.txt` 回 `0.3.0-rc.1` + 重跑 CI | pins 旧段保留 |
| 补丁 | 回滚 `runtime/patches/*` 到 rc.1 commit | 6 个 diff 可 `git checkout` |
| 壳/插件 | 回滚 `tools/app-version.txt` / `mobile-ui-version` / 三个插件包版本 | 无数据格式变更 |

---

## 风险表

| 风险 | 概率 | 表现 | 缓解 |
|---|---|---|---|
| `cua.patch.yml` 的 `!!js` 标签/`cua-runtime` 组在 Linux 仍要激活 → `did not activate` | 中 | 引擎启动失败/救援 | 阶段 1 第 3 条 dump-config+plugin list 硬断言；必要时在 `bundle/android` 或 Kotlin patch 层显式 disabled cua 组 |
| `migrateCuaBundle` 误改 profile（web 或 rescue 若残留 `dsh-cua-bundle`） | 低 | `package.json`/`cordis.patch.yml` 被改写 | 两 profile 备份哈希、启动后 diff；真改坏从备份恢复 |
| `ui-plugin-manager` DOM 变化（`cardEnd` 恒渲染 / 新 `plugins.item.control`）致插件页视觉回归 | 中 | 插件页错位/描述不显示/点击异常 | #13 真机截图 + DOM 检查；hash 实测未变（`X_2TxG`），不要盲目改 alias；真需改 client.js 先过 UI 契约门禁 |
| 插件同版本只改 `dshReleases` 不重装 | **高（已修）** | 老设备保留旧 tgz | 三插件版本 +1；验 state 与 install log |
| `app-boot` / `llm-deepseek` 源自改致补丁锚点漂移 | 中 | make-patches FAIL / apply 失败 | 先用 `--check` 预检；重生成 diff + pins 新段 |
| `dsh-cua-windows` 进 rootfs（os:linux）带额外依赖 | 低 | 体积/安装耗时涨 | 阶段 1 记录 rootfs 大小与解包耗时；超预期再看 prune/chunks |
| Node/Proot/CA 版本误改 | 低 | 构建失败 | 明确不改 build-runtime 参数 |
| 版本闸门（mobile-ui `1.1.0-<数字>`） | 低 | CI 失败 | 保持 `1.1.0-253`；如改则同源 + 过闸门 |
| CHANGELOG/vc 不同步导致 `version.sh --check` 失败 | 中（已修） | CI 阶段失败 | CHANGELOG rc.2 小节提前到阶段 2，随版本同提交 |

---

## 工作量

| 阶段 | 预计 | 关键产出 |
|---|---|---|
| 0 前置 | 0.2 天 | 分支/回滚 tag、registry 确认 |
| 1 引擎+补丁 | 0.5 天 | rootfs rc.2、pins 新段、smoke 绿、CUA 断言 |
| 2 壳与版本 | 0.3 天 | `0.3.0-rc.2-1 / vc201`、CHANGELOG/vc 对齐 |
| 3 插件/UI | 0.3 天 | 三插件版本+兼容表、类名桥接验证、资产 20/20 |
| 4 回归 | 0.5 天 | 18/18 + profile no-op |
| 5 发版 | 0.3 天 | prerelease `v0.3.0-rc.2-1` |
| **合计** | **~2.1 天** | 真机为主 |

---

## 附录 A：阶段 0~3 执行记录（2026-12-17）

| 项 | 结果 |
|---|---|
| 分支/回滚锚 | `upgrade/v0.3.0-rc.2` 自 `425f7cd`（rc.1 HEAD + v3.1 计划）切出；`pre-0.3.0-rc.2-rollback` 已推 |
| 版本提交 | `16837e4`：engine→0.3.0-rc.2；app→0.3.0-rc.2-1 / vc201；CHANGELOG 新节；`verify-engine-upgrade.sh:190` 改 0.3.0-rc.2；mobile-ui 保持 `1.1.0-253` |
| 补丁/pins | 6 补丁按 rc.2 重生成（仅 `fail-loud-exit.diff` 行号上下文变），pins 追加 rc2 段且保留 rc1；本地新副本 apply 6/6 OK、再 check 6/6 OK；patch marks 必检 2/2 |
| 三插件 | market 1.0.1 / agnes 1.0.1 / app-pet 1.0.4，均补 `0.3.0-rc.2: compatible`；`build-bundled-plugins.sh` 产出新 tgz+manifest；docs 同步更新 |
| CI | run `49880970946` attempt1 assemble 失败于 `verify-engine.sh` 下载 kotlin-compiler 的临时 curl 429；`rerun-failed-jobs` attempt2 **success**；runtime job 成功 |
| 资产 | runtime artifact 187,621,636 B（rc1 186,915,234，+706,402）；APK `app-system-debug.apk` 215,099,382 B（rc1 debug 214,477,842，+621,540）；rootfs tar.xz 116,197,248 B（rc1 115,591,608，+605,640）；manifest `dsh0.3.0-rc.2-node24.22.3`；`check-apk-assets.py` 20/20 ✅ |
| 装机 | `cmd package install -r` Success；versionName `0.3.0-rc.2-1` / versionCode201；`firstInstallTime=2026-12-15 19:26:00` 未变（覆盖 debug 成功） |
| 首启 | `am start -W` TotalTime1492ms；解包进度屏见 61%，boot.timeline total=100293ms（runtime unpacked=53874ms，ready=89045ms）；rootfs 918M |
| 随包插件升级 | 设备 state 自动变为 `dsh-android-market 1.0.1` / `dsh-agnes-multimodal 1.0.1` / `dsh-app-pet 1.0.4`，三项 `bundled:true` |
| profile 迁移 | `rescue/package.json` 与 `rescue/cordis.patch.yml`、`web/cordis.patch.yml` 哈希与启动前一致；`web/package.json` 仅三个随包插件依赖路径从旧 tgz 更新到新版本（BundledPlugins 正常升级）；四文件 grep `cua` 均 0；rescue/web 无 `cua-runtime` 插入 |
| smoke | 第一次（booted=0）：**OK=13 FAIL=0 SKIP=1**（apply-patches 6/6 OK，patch-marks 按规则 SKIP）；第二次（booted=1，含新增 3 条 CUA 断言）：**OK=16 FAIL=0 SKIP=1**（apply SKIP 属设计，patch-marks 必检 2/2） |
| CUA 断言 | dump-config 含 `ui-cua` 的 `!!js process.platform !== 'darwin' && process.platform !== 'win32'` 与 `cua-runtime` 组；rootfs 已装 `dsh-cua`/`dsh-cua-windows`/`dsh-computer-use`/`dsh-frame-forwarding`，版本均 0.3.0-rc.2；`app.log` 无 cua/migrate 异常，无 `did not activate` |
| 后续 | 阶段 4 见附录 B（主人实测全部通过）；阶段 5 见附录 C |

---

## 附录 B：阶段 4 真机回归（2026-12-17）

主人真机实测 **全部 18 项通过（18/18）**。本轮 rc.2 变更重点也已覆盖：
- `#13` 内置插件页：ui-plugin-manager 改版（`cardEnd` 恒渲染、`plugins.item.control`、CSS hash 仍 `X_2TxG`）+ 三个随包插件新版本（1.0.1 / 1.0.1 / 1.0.4）正常显示与管理
- `#1` 冷启动 1175 ms（`am start -W TotalTime`）
- `#14` 统计药丸、`#15` 浏览器面板、会话活动面板折叠、CUA 在 Android 无入口且不报错
- profile 迁移 no-op：`rescue` 两文件哈希未变；`web/cordis.patch.yml` 未变；`web/package.json` 仅随包插件依赖从旧 tgz 更新到新版本，四文件 grep `cua` 均 0
- 打包/冒烟：`check-apk-assets.py` 20/20；smoke **OK=16 / FAIL=0 / SKIP=1**

---

## 附录 C：阶段 5 发版（2026-12-17）

- tag/release：`v0.3.0-rc.2-1`（prerelease，GitHub API 手工建，I22）
- APK：`dsh-android-0.3.0-rc.2-1-arm64.apk` 215,083,582 B，sha256 `8200d9fb52e292db02ff3baec5105f01445f2b53486ead4a931b3eb2888f8fad`
- 配套：`plugins-mobile-ui-1.1.0-253.zip`、`runtime-chunks.json`、`rootfs-arm64-v8a.tar.xz`（116,197,248 B）、`rootfs-part1..3-arm64-v8a.tar.xz`、`manifest.json`、`SHA256SUMS.txt`
- 发布后自检：`tools/check-tag-source.sh v0.3.0-rc.2-1 refs/heads/upgrade/v0.3.0-rc.2`、`gh release view ... --json isPrerelease,assets`、逐项 `sha256sum -c`
