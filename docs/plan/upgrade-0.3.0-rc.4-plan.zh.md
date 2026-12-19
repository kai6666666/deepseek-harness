# 升级计划：0.3.0-rc.2 → 0.3.0-rc.4（Android 壳，v0.3.0-rc.4-1 → 正式版 v0.3.0-rc.4）
> 最终状态（2026-12-19）：**已发布正式版 `v0.3.0-rc.4`**（versionName 0.3.0-rc.4 / versionCode 207，Release 只留 `dsh-android-0.3.0-rc.4-arm64.apk` 215,045,454 B / sha256 `72f1f636…2db3`）；已合并 `main`；tag = `main` HEAD（源码快照一致）；旧测试版 `v0.3.0-rc.2-1` 已删。


- 基线：`fix/devenv-remote` @ `35f8f13`；engine `0.3.0-rc.2`；app `0.3.0-rc.2-4 / vc204`；mobile-ui `1.1.0-256`。
- 目标：engine `0.3.0-rc.4`；app `0.3.0-rc.4-1 / vc205`；mobile-ui 默认保持 `1.1.0-256`（如遇样式兼容再 bump `1.1.0-257`）。
- 输入：工作区 `deepseek-harness-dsh-v0.3.0-rc.4` 源码树；对比详见 `docs/plan/upgrade-0.3.0-rc.4-diff.zh.md`（工作区 `_diff-0.3.0-rc.4.md`）。
- 状态：计划待主人确认，尚未改引擎版本/代码。

## 0. 先决结论（升级前已知）

- rc.2→rc.4 **无包删除、无源码文件删除**；npm 依赖树仅 +9 个可选非 Android 平台包，Android arm64 核心包集预期不变。
- **功能收窄**：Chat 模式只保留 `web_search` / `web_fetch`，不再带入其它插件工具，也不再注入 `Current working directory` 上下文；Standard / PTC 预设不变。
- **桌面行为**：CUA 默认开启（macOS/Windows），内置 `computer-use` skill 默认开启；Android 的 `cua.patch.yml` 平台禁用未变，仍不激活 CUA。
- **Bash**：执行/回放允许省略 `description`（空串仍拒绝；模型 schema 仍要求 `description`）。
- **阻塞问题超时**：新增 Host 侧 `watchTimeout/holdTimeout` 与审批/问答倒计时；前台可编辑问答原有接手机制保留。
- 6 个 runtime 补丁目标文件源码未变（仅包版本号变化）；仍需按 rc.4 生成 pin 段并复验 6/6。

## 阶段 0：分支与回滚锚

```bash
cd /root/gh187
git status -sb
git switch -c upgrade/v0.3.0-rc.4
git tag -f pre-0.3.0-rc.4-rollback HEAD
git push origin upgrade/v0.3.0-rc.4
git push origin pre-0.3.0-rc.4-rollback
```

- 确认当前设备 vc204 可用（已装、关于页网络配置、rustup、诊断包手动化、固定端口静默均通过）。
- 保留 vc204 APK 与 `runtime/patches/pins.json` 旧段，作为回滚锚。

**验收点**：新分支与两个远端 ref 可见；工作区干净。

## 阶段 1：rc.4 依赖与补丁预检（不改仓库以外的运行状态）

1. **npm 元数据/依赖预检**：确认 `@deepseek-ai/dsh@0.3.0-rc.4` 存在、deps=98、Node 要求不变；按 build-runtime 同款平台环境安装到临时目录（`/root/rt-rc4/opt/dsh`）：

```bash
rm -rf /root/rt-rc4
mkdir -p /root/rt-rc4/opt/dsh
cd /root/rt-rc4/opt/dsh
printf '{"name":"probe","private":true}\n' > package.json
npm_config_registry=https://registry.npmjs.org \
npm_config_platform=linux npm_config_os=linux npm_config_cpu=arm64 npm_config_arch=arm64 \
npm install --omit=dev --ignore-scripts --no-audit --no-fund \
  @deepseek-ai/dsh@0.3.0-rc.4
```

   - 记录包清单 diff：rc.2 389 → rc.4 预期仍389（9 个非 Android 可选包不应进入 arm64 树）；若出现 `dsh-cua-macos`/darwin/x64 包，检查 npm 过滤参数与 `verify.py`。
   - 确认新增包均不要求额外 apt 库 / 不触发 `prune` 遗漏；`dsh-cua-windows` 仍按 rc.2 既有 Linux 可选包处理。
   - npm 源优先 `registry.npmjs.org`；若超时/限流，按 `build-runtime.sh` 的备选源重试，临时目录必须从空目录开始，不能复用半装的 `node_modules`。

2. **补丁锚点预检（必须在未打补丁的 rc.4 副本上做）**：

```bash
cd /root/gh187
node tools/check-engine-anchors.mjs /root/rt-rc4/opt/dsh
python3 tools/runtime/make-patches.py --engine /root/rt-rc4/opt/dsh --version 0.3.0-rc.4 --check
```

   - `check-engine-anchors` 预期 5/5 命中（flock / fail-loud-boot / fail-loud-release / terminal-shell / attachment-fsync）；**此脚本检查原文锚点，必须在 apply 之前跑**，打上 fail-loud 补丁后 `proc.exit(1);` 会消失，顺序颠倒会误报。
   - `make-patches --check` 预期 6 个 `[WANT]`、0 FAIL（目标 JS 文件未变）。宿主 Node 若低于 24.22.3，npm install 会出现 EBADENGINE 警告；用 `npm_config_engine_strict=false` 安装临时副本即可，CI 构建仍按 Node 24 正规链路。
   - 生成正式 diff 与 `pins.json` 的 `0.3.0-rc.4` 段（保留旧段），再应用并复核：

```bash
python3 tools/runtime/make-patches.py --engine /root/rt-rc4/opt/dsh --version 0.3.0-rc.4
python3 tools/runtime/apply-patches.py --prefix /root/rt-rc4/opt/dsh \
  --dsh-version 0.3.0-rc.4 --patches runtime/patches --require-version
python3 tools/runtime/apply-patches.py --prefix /root/rt-rc4/opt/dsh \
  --dsh-version 0.3.0-rc.4 --patches runtime/patches --require-version --check
node tools/check-engine-patch-marks.mjs /root/rt-rc4/opt/dsh
```

**验收点**：未打补丁 anchors 5/5；rc.4 pin 全6项写入；首次 apply 6/6 OK，再次 check 6/6 已应用；`check-engine-patch-marks` 必检 2/2（fail-loud-boot + attachment-fsync）。

## 阶段 2：版本号、随包插件与文档同步

1. **引擎/校验版本**
   - `tools/engine-version.txt` → `0.3.0-rc.4`。
   - `tools/verify-engine-upgrade.sh:190` 断言字符串 `0.3.0-rc.2` → `0.3.0-rc.4`（`version.sh --check` 会读这一行，必须同步）。
   - `tools/app-version.txt` → `versionName=0.3.0-rc.4-1` / `versionCode=205`。
   - `CHANGELOG.md` 顶部提前写 `## [0.3.0-rc.4-1] — 2026-12-19（vc205：引擎升级到 dsh 0.3.0-rc.4）` 与 `vc=205`；阶段 5 才补全正文。
   - 运行 `sh tools/version.sh --check`，必须 `VERSION PASS`。

2. **三个随包插件：兼容表 + 版本号 + tgz 一起抬**（`BundledPlugins.kt` 只在 `entry.version > prev.version` 时重装）
   - `market-plugin/dsh-android-market/package.json`：`1.0.1 → 1.0.2`，`dshReleases` 增加 `"0.3.0-rc.4": "compatible"`。
   - `agnes-multimodal-plugin/dsh-agnes-multimodal/package.json`：`1.0.1 → 1.0.2`，同上。
   - `third_party/dsh-app-pet/package.json`：`1.0.4 → 1.0.5`，同上。
   - 执行 `bash tools/build-bundled-plugins.sh` 重打三个 tgz 与 `manifest.json`，确认新文件名/sha256。
   - 同步 `docs/agents/bundled-plugins.md` 等文档中的版本/文件名示例；旧 tgz 可保留（manifest 只指向新版本）。
   - `mobile-ui` 默认不抬版本；仅当阶段 4 真机发现 `ui-approval`/`ui-user-questions`/`ui-tool` 样式或桥接需要改动时再 bump `1.1.0-257`（三处同源）。

3. **文档/基线**
   - 更新 `docs/plan/upgrade-0.3.0-rc.4-diff.zh.md`（如有新发现）、`docs/plan/smoke/README.md` 增加 rc.4 基线条目；工作区副本同步。

**验收点**：`version.sh --check` PASS；三个 tgz manifest sha 匹配；`rg '0.3.0-rc.2' tools/engine-version.txt tools/verify-engine-upgrade.sh` 无残留。

## 阶段 3：构建与构建期冒烟

1. 提交阶段 1~2 改动并推送 `upgrade/v0.3.0-rc.4`。
2. GitHub Actions 触发 `apk.yml`（`workflow_dispatch`，ref 分支，`assets_release` 留空/按仓库变量，`strict_assets=0`）。
   - `runtime` job 用 `tools/engine-version.txt` 安装 rc.4 并重建 rootfs/manifest；确认 runtimeVersion 含 `dsh0.3.0-rc.4`。
   - `assembleSystemDebug` job 过单测门禁并出 APK；记录 run id、artifact id、APK 大小/sha256。
3. 下载 debug artifact，执行：

```bash
python3 tools/check-apk-assets.py <app-system-debug.apk>
```

   - 预期 20/20 齐备；`assets/mobile-ui.zip` 版本符合预期（默认 `1.1.0-256`）。
4. 冒烟（`_smoke-repo-rc4` 或当前 smoke 机制，`STRICT_BUILD_PATCHES=1` 构建机口径）：

```bash
rm -rf '/storage/emulated/0/MT2/apks/deepseek harness/_smoke-repo-rc4'
cp -a /root/gh187 '/storage/emulated/0/MT2/apks/deepseek harness/_smoke-repo-rc4'
REPO='/storage/emulated/0/MT2/apks/deepseek harness/_smoke-repo-rc4'   sh '/storage/emulated/0/MT2/apks/deepseek harness/_smoke/phase1-smoke-inner.sh'
```

   - `dsh --version` = `0.3.0-rc.4`；`dsh plugin --profile web list` 无 `skipping` / `incompatible`；
   - `--dump-config`：含 `tool-registry-native` / `tool-registry-ptc` / `session-data-persisted`；无旧 `tool-executor` / `dsh-environment`；`ui-cua` 带非 darwin/win32 禁用表达式；`cua-runtime` 组在；
   - 补丁：`apply-patches --check` 6/6；`check-engine-patch-marks` 2/2；`pins.json` 6 个补丁均有 rc.4 段；
   - 新行为断言：chat preset 的 `allow: [web_search, web_fetch]` 与 `required: false` 生效；Bash 无 description 执行通过（可离线 mock 或最小 CLI 调用）；
   - 记录 `OK/FAIL/SKIP`（基线预期与原 smoke 同量级，0 FAIL）；`docs/plan/smoke/README.md` 增加 rc.4 基线，注明 CUA 断言仍要求 `dsh-cua` + `dsh-cua-windows` 存在且 `ui-cua` 平台禁用。

**验收点**：CI success；资产/冒烟全绿；APK 版本 `0.3.0-rc.4-1 (205)`。

## 阶段 4：真机覆盖安装与回归

1. 备份当前设备状态（vc204，rootfs/dev env 状态、profile 文件哈希），安装 vc205 debug APK 覆盖。
2. **rootfs 换版与开发环境数据**：`runtimeVersion` 变化会触发 `RootfsInstaller` 原子替换 `files/runtime/rootfs`，已装在 `/usr` 里的 apt/pip 工具（OpenJDK、Gradle、uv 等）属于旧 rootfs，会被新 rootfs 替换；`$HOME/.rustup`、`$HOME/.cargo`、`files/devenv/env-state.json`、`shared_prefs` 在 rootfs 外，会保留。升级后先确认 `env-state.json` 中 apt 项变「过期/缺失」，按需在开发环境重新安装 Java/Gradle；rustup 真实文件仍在则状态应恢复。
3. 启动检查：
   - app 日志 engine 版本 `0.3.0-rc.4`、mobile-ui 版本、三随包插件 state 变为 `1.0.2 / 1.0.2 / 1.0.5`（`bundled:true`）；
   - `web/package.json` 依赖路径切到新 tgz；`rescue` 两文件哈希保持不变；无 invalid plugin / plugin skipping；
   - 固定端口日志仍为「已有可用特权通道（shizuku），跳过固定端口探测」；无「固定端口未就绪」新增；
   - 设置 → 关于 → 网络配置二级页可用；开发环境 rustup 状态保留（若状态丢失查 `env-state.json`/rootfs 覆盖）；
   - 运行日志页无自动 pending/export；点「上传给开发者」仍现场生成诊断包到 export（网络失败保留本地）；
4. 新功能/行为验证：
   - Chat 模式：新会话工具列表只含 `web_search` / `web_fetch`，不再出现 CUA/Forge/工作树工具；无 `Current working directory` 上下文；Standard 模式工具列表不受影响；
   - Bash：构造 `description` 缺失的 tool 调用可执行，终端卡片正常显示 command；
   - CUA：Android 上 `ui-cua` 不激活、无 `computer-use` 工具/窗口预览；
   - 审批/问答：若触达阻塞问题，确认倒计时/自动拒绝与前台问答原行为；至少回归现有提问卡片正常提交；
   - 界面回归：手机设置页（`ui-user-questions`/`ui-approval`/`ui-tool` 改动的终端卡片与审批卡样式）无错位/白屏。
5. 如果 mobile-ui CSS 桥接或终端卡片需要适配：改 `client.js`、三处版本同源 bump `1.1.0-257`，重跑 CI 与真机。

6. 真机再跑一遍 smoke（含 `check-engine-patch-marks`）：在 proot 内执行同一份 `phase1-smoke-inner.sh`，确认补丁标记、manifest、plugin list 与 `dump-config` 在设备侧同样通过。

**验收点**：以上条目全绿；任何 FAIL 回到对应阶段，不在真机上留半升级状态。

## 阶段 5：发版文档与 prerelease

1. 更新 `CHANGELOG.md`（rc.4-1 正文）、`docs/changelog/0.3.0-rc.4-1.md`、`README.md`/`README.en.md`、`docs/agents/release-checklist.zh.md`、`docs/plan/progress.md`、本计划附录执行记录；工作区副本同步。
2. 提交并推 `upgrade/v0.3.0-rc.4`；先创建并推送发版 tag，再按 I22 用 GitHub API 建 prerelease `v0.3.0-rc.4-1`（不 `--clobber` 正式 tag），9 个资产：APK、`plugins-mobile-ui-<ver>.zip`、`runtime-chunks.json`、`manifest.json`、rootfs 总/分片、`SHA256SUMS.txt`；逐项核对大小与 digest。

```bash
git tag -a v0.3.0-rc.4-1 -m 'v0.3.0-rc.4-1'
git push origin v0.3.0-rc.4-1
```

   - 发布后跑 `sh tools/check-tag-source.sh v0.3.0-rc.4-1 refs/heads/upgrade/v0.3.0-rc.4`，确认 Release 的 Source code 指向发版提交。
3. 记录回滚锚 `pre-0.3.0-rc.4-rollback`；真机未全部通过前不发正式版。

## 风险与预置对策

| 风险 | 对策 |
|---|---|
| `version.sh --check` 要求 CHANGELOG 最新标题=versionName、vc=versionCode，且解析 `verify-engine-upgrade.sh` 断言 | 阶段2一起改 `engine-version.txt`、`verify-engine-upgrade.sh`、`app-version.txt`、CHANGELOG 顶节；先跑 `version.sh --check` |
| `BundledPlugins` 同版本不重装，老设备拿不到新 rc.4 兼容表/ tgz | 三插件兼容表与版本号同时抬，重打 manifest/tgz，真机查 state |
| `apply-patches.py --require-version` 缺 rc.4 pin 会直接失败 | 阶段1先 `make-patches.py` 生成 rc.4 段，保留 rc.2 段，再 `apply-patches` 复验 |
| 6 个补丁锚点虽然源码未变，但 npm 包可能换构建产物/minify 哈希 | 以临时 rc.4 包实跑 `check-engine-anchors`（apply 前）与 `make-patches --check` 为准；任何 FAIL 按锚点修复流程更新 `EngineManager` 常量再生成 |
| 顺序错误：在已打 fail-loud 补丁的副本上跑 `check-engine-anchors` 会误报 `proc.exit(1);` 缺失 | 固定在 apply 之前做 anchors；apply 之后只跑 `check-engine-patch-marks` |
| npm 平台过滤失效时，`libreoffice-kit-darwin-*` / `win32-*` / `linux-x64` 或 `dsh-cua-macos` 进入 rootfs，`verify.py` 拦截或体积膨胀 | 阶段1用 linux/arm64 实测包清单；若确有残留，在 `build-runtime.sh` 的 3.45 平台裁剪段补 `libreoffice-kit-*` / `dsh-cua-macos` 白名单规则并重跑 verify |
| runtimeVersion 变化会整体替换 rootfs，已装 apt/pip 开发环境（OpenJDK/Gradle/uv 等）丢失 | 升级前记录 env-state 与已装项；升级后按阶段4重新安装；把「rustup 在 `$HOME` 保留、apt 项需重装」写进验收，不误判为回归 |
| rc.4 新增可选平台包导致 rootfs 体积/`verify.py` 拦截 | 阶段1用 linux/arm64 平台参数实测包清单；确认 darwin/x64 未进 rootfs；必要时在 build-runtime prune 规则补规则并复验 |
| 误以为 CUA 默认开启影响 Android | `cua.patch.yml` 未改且平台禁用仍在；smoke 固定断言 `ui-cua` disabled 表达式 + `cua-runtime` |
| Chat 工具收窄影响现有预设/手机 UI | 只对 chat preset 生效；验证 Standard/PTC 与 mobile-ui 预设选择器；必要时在文档/UI 提示 chat 仅 web 工具 |
| 上游 `ui-approval`/`ui-user-questions`/`ui-tool` 改动触发 mobile-ui 样式/卡片兼容 | 阶段4专门检查终端卡片、审批/问答卡；必要时 bump mobile-ui `1.1.0-257` 并重跑 CI |
| 升级覆盖 rootfs 导致 rustup/dev-env 状态或 LAN 开关异常 | 升级前记录 `env-state.json`、`shared_prefs`、rootfs 版本；升级后回归 rustup/LAN/诊断包/固定端口四项 vc203/204 修复 |
| 发版资产/预发布打错 tag | 沿用 I22：先 `git tag -a v0.3.0-rc.4-1` 并推送，再手工 API 建 prerelease、先核对 tag 指向 commit `upgrade/v0.3.0-rc.4` 与资产 digest；不 `--clobber`；发布后跑 `tools/check-tag-source.sh v0.3.0-rc.4-1 refs/heads/upgrade/v0.3.0-rc.4` |
| CI 自动发布步骤可能误发旧 tag | `apk.yml` 的自动发布 step 仍写死 `REL_TAG: v0.2.2-rc.5-debug`，且只在 main + `vars.PUBLISH_FROM_APK=true` 触发；升级在 `upgrade/v0.3.0-rc.4` 分支只取 artifact，正式 prerelease 仍手工 API，不依赖该 step |
| `build-runtime.sh` 的 `*.md` 清理会删 rc.4 新增 `dsh-cua/assets/computer-use.md` | Android 因 `ui-cua` 平台禁用不会加载该技能；若 smoke/后续启用 CUA 需要它，在 prune 规则中为 `*/assets/*.md` 加保留例外并重跑 verify |

## 改动文件清单（执行时）

```text
tools/engine-version.txt
tools/verify-engine-upgrade.sh
tools/app-version.txt
CHANGELOG.md
runtime/patches/*.diff + pins.json（新增 rc.4 段）
market-plugin/dsh-android-market/package.json + 新 tgz
agnes-multimodal-plugin/dsh-agnes-multimodal/package.json + 新 tgz
third_party/dsh-app-pet/package.json + 新 tgz
app/src/main/assets/bundled-plugins/manifest.json
docs/agents/bundled-plugins.md
docs/plan/smoke/README.md
docs/plan/upgrade-0.3.0-rc.4-plan.zh.md（执行记录）
（如样式适配）mobile-ui-plugin/dsh-android-mobile/lib/client.js + package.json + tools/mobile-ui-version.txt + EngineManager.kt MOBILE_UI_VERSION
```

## 执行记录（2026-12-19，阶段 0~4）
- 分支：`upgrade/v0.3.0-rc.4`，回滚锚 `pre-0.3.0-rc.4-rollback` 均已推。
- 阶段1：rc.4 目标包拉取实测（npm 依赖树 398 个 `@deepseek-ai/*`，比 rc.2 多 9 个可选非 Android 平台包；Android arm64 实际 rootfs 389 个，无平台包泄漏）；`check-engine-anchors` **5/5**；`make-patches --check` **6 个 `[WANT]`**；生成后 `apply-patches` **6/6**，`--check` **6/6 已应用**，`check-engine-patch-marks` 必检 **2/2**；`pins.json` 写入 6 个 `0.3.0-rc.4` 段并保留旧段。
- 阶段2：`tools/engine-version.txt=0.3.0-rc.4`、`verify-engine-upgrade.sh` 断言同步、`app=0.3.0-rc.4-1 / vc205`、`version.sh --check PASS`；随包插件 `market 1.0.2 / agnes 1.0.2 / app-pet 1.0.5` + `dshReleases 0.3.0-rc.4`，tgz/manifest 已重打；mobile-ui 保持 `1.1.0-256`。
- 阶段3：CI run `50465013510` **success**；APK `215,062,830 B`，sha256 `e00c4ef31bb7fd3163f3f65f2cb59ca8b6300bc8c56a8fddd5c34f9151dd2d4f`；`check-apk-assets.py` **20/20**；runtimeVersion `r1-arm64-v8a-dsh0.3.0-rc.4-node24.22.3-ubuntu24.04.5-264d4fb1ff80`。
- 阶段4：真机覆盖安装 vc205 成功；rootfs 分片替换完成；三随包插件 state 更新为 `1.0.2/1.0.2/1.0.5`（bundled:true）；`web/cordis.patch.yml`、`rescue` 两文件哈希不变，`web/package.json` 已切到新 tgz；`plugin list` 0 skipping/0 incompatible；无固定端口失败新增，`特权通道自愈：已有可用特权通道（shizuku），跳过固定端口探测` 正常；pending/export 为空；rootfs 内 Java/Gradle/uv 已按预期随旧 rootfs 移除，`$HOME/.rustup`、`.cargo` 保留；Android 仍禁用 CUA（dump-config 断言过）；`chat.patch.yml` 实测 `allow: [web_search, web_fetch]` / `required: false`；Bash 编译产物 `description` 校验已放宽。
- 真机 smoke：**OK=16 / FAIL=0 / SKIP=1**（构建后域；补丁标记在阶段1临时引擎已验证 2/2）。
- 阶段5 待主人真机实测确认后再发 `v0.3.0-rc.4-1` prerelease。

## 追加修复：rc.4 下随包插件路由 503（vc206）
- 真机 vc205 暴露：`dsh-android-market` 显示「读取市场目录失败：HTTP 503」、`dsh-agnes-multimodal` 显示「无法连接配置服务」。
- 根因：两插件宿主半路由仍在调用 `connection.requestRejection(req)`；该 API 从 DSH 0.2.2-rc.2 起已由 `connection.admit(req)` / WebServer `auth:'required'` + `webserver/authorize` 取代（rc.4 `HostConnectionService` 无此方法，`typeof ... !== 'function'` 命中 fail-closed 503，且路由先经浏览器 cookie 成功准入，说明 WebServer 准入本身正常）。
- 修复：移除插件内重复的旧 `connection.requestRejection` 准入函数与调用；路由统一依赖 WebServer 默认 `auth:'required'` 的 Host/Origin/Cookie 校验（并保留 GET/HEAD 方法限制与 payload/错误处理）。
- 版本：market `1.0.2→1.0.3`、agnes `1.0.2→1.0.3`（app-pet 保持 `1.0.5`），重打 tgz+manifest；app `0.3.0-rc.4-1→0.3.0-rc.4-2 / vc206`。
- CI run（vc206）成功；APK 215,061,214 B，sha256 `bb454e16beb766b0b82fb70ff8c34602c5ac5dff6587f541d0459931903826f4`；真机安装 vc206，bundled state 变为 market/agnes `1.0.3`，Agnes「多模态配置」正常加载内置免费号池（无错误），市场正常显示 19 个插件目录（无 503）。

## 发布记录（2026-12-19）：v0.3.0-rc.4-2 正式版
- 主人决定：远程连接计划暂停；本轮只做「发布 0.3.0-rc.4 正式版 + 删除测试版 + 合并分支」。
- 合并：`main` fast-forward 到 `upgrade/v0.3.0-rc.4`（50 commits，无分叉）。
- 发布：`publish-apk.yml`（run `50485781542`；`artifact_name=dsh-system-release`、`prerelease=0`、`src_ref=main`）← 构建 run `50484432084`（main push）；tag `v0.3.0-rc.4-2`（= v + versionName）指向 `3bc1d7b`。
- 资产 9 个：APK `215,045,262 B` / sha256 `62acf90545ef71b8330a85ef0f69547d9ced6b4aacb216719276d22a4b8ea9c5`；`SHA256SUMS.txt` 8 行，逐行与 Release 资产 digest 一致；Release 已为 latest。
- 删除：旧 prerelease `v0.3.0-rc.2-1`（vc201 测试版）及其 tag。
- 发布后改名（GitHub 页面）：tag → `v0.3.0-rc.4`（=`c018f32`）；APK 资产 → `dsh-android-0.3.0-rc.4-arm64.apk`（sha256 不变）。
- 版本号对齐 Release tag：app `versionName 0.3.0-rc.4-2 → 0.3.0-rc.4`、`versionCode 206 → 207`；CI `50489524914`；`publish-apk.yml` `50491526968` 重传 9 资产；APK 215,045,454 B，sha256 `72f1f636…`。
- 按要求只留 APK：删除 Release 上其余 8 个资产（manifest.json / plugins-mobile-ui zip / rootfs 总+3分片 / runtime-chunks.json / SHA256SUMS.txt），仅留 `dsh-android-0.3.0-rc.4-arm64.apk`（215,045,454 B / sha256 `72f1f636…2db3`）；正文同步去掉 SHA256SUMS 引用行。
