# 升级计划：0.3.0-rc.4 → 0.4.0-rc.1（Android 壳，v0.4.0-rc.1-1 / vc221）

> 创建时间：2026-12-27
> 基线：`main` @ `dd06ebb`（`v0.3.0-rc.4.5 / vc220`）；engine `0.3.0-rc.4`；mobile-ui `1.1.0-286`；随包插件 market `1.0.3` / agnes `1.0.3` / app-pet `1.0.5`。
> 目标：engine `0.4.0-rc.1`；app `0.4.0-rc.1-1 / vc221`；mobile-ui `1.1.0-287`；随包插件 market `1.0.4` / agnes `1.0.4` / app-pet `1.0.6`；preset-razor 同步至 rc.1 官方 cordis 基线。

## 0. 预检结论

- 干净的 `@deepseek-ai/dsh@0.4.0-rc.1`（linux/arm64，`--ignore-scripts`）已验证：lock 650 包、`@deepseek-ai/*` 392 个目录、Node 要求 `^24.22.3 || >=26.13.1`（rootfs Node 24.22.3 达标）、`node:sqlite` + FTS5 trigram 可用。
- 8 个文本锚点（5 原有 + 3 新增）全部命中；6 个 runtime 补丁 `make-patches --check` 6/6 `[WANT]`、`apply-patches` 6/6 OK、`check-engine-patch-marks` 必检 2/2 命中。
- 4 处必须改造项（已在预检与二次复查中定位）：
  1. **锚点补全**：`tools/check-engine-anchors.mjs` 与 `AnchorAudit.kt` 的 `ENTRIES` 从 5 条补至 8 条（补 `subprocess-inspector`、`picker-start`、`preset-cordis-persona`）。
  2. **插件管理 DOM 钩子适配**：`mobile-ui-plugin/dsh-android-mobile/lib/client.js` 中 7 个失效 `qSYn7G_*` 选择器，4 个直接换 `X_2TxG_*`（`card`/`cardTitle`/`cards`/`group`），3 个（`cardDetails`/`details`/`section`）按 rc.1 双栏新 DOM（`.X_2TxG_detailSections`/`.X_2TxG_detailsBody` 等）重写描述注入与分组逻辑。
  3. **preset-razor 基线重出**：删 3 个退役包（`dsh-workflow-ptc`/`dsh-tool-workflow`/`dsh-tool-ralph`）+ `workflowEngine: true` 隔离 + 旧账 `dsh-tool-subagent-control/list-agents`，补 rc.1 官方 cordis 新增 6 行；新增 `tools/check-preset-razor.mjs` 校验 `exports`。
  4. **Cordis 关联服务键 `.` → `:`**：`mobile-ui` 的 `remote.account` → `remote:account`、`market-plugin` 的 `remote.pluginManager` → `remote:pluginManager`。
- **数据不可逆提醒**：rc.1 启动时会自动将 `workspace` 存储域从 v2 升到 v3（多本地目录环境模型），旧版本无法读取改写后的文件；升级前需留好回滚 tag 与备份。

## 阶段 0：分支与回滚锚

```bash
cd /root/gh187
git status -sb
git switch -c upgrade/v0.4.0-rc.1
git tag -f pre-0.4.0-rc.1-rollback HEAD
```

- 推送 `upgrade/v0.4.0-rc.1` 与 `pre-0.4.0-rc.1-rollback` 到远端。

## 阶段 1：补丁、pins 与锚点门禁

1. 将 `/root/gh187-pin/runtime/patches/` 的 6 个 `.diff` 与 `pins.json`（含新增 `0.4.0-rc.1` 段，保留全部旧段）同步回 `/root/gh187/runtime/patches/`。
2. 扩充 `tools/check-engine-anchors.mjs` 与 `app/src/main/java/com/dsh/android/engine/AnchorAudit.kt`（5 → 8 条）。
3. 新增 `tools/check-preset-razor.mjs`，校验 `preset-razor-plugin/dsh-preset-razor/cordis.patch.yml` 内所有 `@deepseek-ai/*` 包与子路径导出均存在于目标引擎 `node_modules`。

**验收点**：`make-patches.py --check` 0 FAIL；`apply-patches.py --require-version --check` 6/6 OK；`check-engine-patch-marks.mjs` 必检 2/2。

## 阶段 2：代码改造（preset-razor / mobile-ui / market / 随包插件）

1. **`preset-razor-plugin/dsh-preset-razor/cordis.patch.yml`**：
   - 删除 `workflowEngine: true`、`dsh-workflow-ptc`、`dsh-tool-workflow`、`dsh-tool-ralph`、`dsh-tool-subagent-control/list-agents`。
   - 补入 rc.1 官方 cordis 预设新增项（`dsh-progress-updates`、`dsh-time-context`、`dsh-tool-schedule`、`dsh-tool-cordis`、`dsh-plugin-manager/tools`、`dsh-plugin-market/tools`）。
   - 抬 `PRESET_RAZOR_VERSION`（`EngineManager.kt` + `preset-razor-plugin/dsh-preset-razor/package.json`），运行 `tools/check-preset-razor.mjs` 通过。
2. **`mobile-ui-plugin/dsh-android-mobile/lib/client.js`**：
   - `remote.account` → `remote:account`。
   - 7 个 `qSYn7G_*` 引用更新为 rc.1 `X_2TxG_*` 新 DOM 结构（卡片、标题、列表、分组、详情体）。
   - mobile-ui 三处同源抬至 `1.1.0-287`（`package.json` / `tools/mobile-ui-version.txt` / `EngineManager.MOBILE_UI_VERSION`）。
3. **UI 契约**：
   - `node tools/ui-contract/extract.mjs --engine /root/rt-rc401/opt/dsh --out tools/ui-contract/contract.json`
   - `node tools/ui-contract/audit.mjs --dead` → **0 死引用**。
4. **三个随包插件**：
   - `market-plugin/dsh-android-market/lib/client.js`：`remote.pluginManager` → `remote:pluginManager`。
   - `market` `1.0.3 → 1.0.4`、`agnes` `1.0.3 → 1.0.4`、`app-pet` `1.0.5 → 1.0.6`，`dshReleases` 各补 `"0.4.0-rc.1": "compatible"`。
   - 运行 `bash tools/build-bundled-plugins.sh` 与 `bash tools/build-plugin-assets.sh`。

## 阶段 3：版本号与文档同步

- `tools/engine-version.txt` → `0.4.0-rc.1`
- `tools/verify-engine-upgrade.sh:190` → `0.4.0-rc.1`
- `tools/app-version.txt` → `versionName=0.4.0-rc.1-1` / `versionCode=221`
- `app/build.gradle.kts` → `versionName = "0.4.0-rc.1-1"` / `versionCode = 221`
- `CHANGELOG.md` 顶部写入 `0.4.0-rc.1-1` 条目、`docs/plan/upgrade-0.4.0-rc.1-plan.zh.md` 同步落盘。
- 运行 `sh tools/version.sh --check` → `VERSION PASS`。

## 阶段 4：CI 构建与产物验收

1. 提交全部改动，推送 `upgrade/v0.4.0-rc.1` 与 `pre-0.4.0-rc.1-rollback`。
2. 触发 GitHub Actions `apk.yml`（ref `upgrade/v0.4.0-rc.1`），监控 `runtime` 与 `assembleSystemDebug` / `assembleSystemRelease` 全绿。
3. 下载 debug APK，执行 `python3 tools/check-apk-assets.py`，真机安装回归（会话全文搜索、辅助模型配置、工作区多目录、插件管理双栏描述与分组、preset-razor 激活、6 个补丁标记）。
4. 回归通过后由主人确认是否合并 `main` 并发布正式版 `v0.4.0-rc.1`。

## 执行状态（2026-12-28）

- 阶段 0–3 已完成；分支 `upgrade/v0.4.0-rc.1`（`8b60217` + `35e773a`），回滚 tag `pre-0.4.0-rc.1-rollback` = `dd06ebb`。
- CI：`apk.yml` run **52277647561** success（runtime / assembleSystemDebug）；首次 52276665323 因 termux `proot_5.1.107.105` 404 失败 → 已把 `proot` 抬到 5.1.107.106、`libtalloc` 抬到 2.6.0（脚本 + sha 固定值），二次 CI 通过。
- 真机：已安装 `0.4.0-rc.1-1 / vc221`；runtime `r1-arm64-v8a-dsh0.4.0-rc.1-node24.22.3-ubuntu24.04.5-26a64345e17f`；mobile-ui `1.1.0-287` 已加载；6 个补丁标记在 `rootfs/.../node_modules` 实测命中；`anchor-miss.json` 不存在。
- 真机观察：`dsh-soul@3.0.0` 与 `dsh-open-market@0.5.2` 被 rc.1 兼容门槛 skip（requirements 上限 `<0.4.0-0` / `<0.3.0`，用户插件需作者更新）；`4 entries did not activate`（`otel` / `session-telemetry-otel` 缺 `@opentelemetry/api-logs`，`desktop-product-telemetry` 缺 `@opentelemetry/otlp-exporter-base`，`product-analytics` pending；系 build-runtime 既有 @opentelemetry prune，前 2 条 rc.4 时代就存在）。
- 未做：合并 `main`、打 tag `v0.4.0-rc.1`、`publish-apk.yml` 发布（待主人确认）。
