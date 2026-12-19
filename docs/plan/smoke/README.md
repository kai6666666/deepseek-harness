# 阶段 1 冒烟脚本（_smoke/）

只做断言，不改仓库、不打包。两份脚本：

| 文件 | 跑在哪 | 作用 |
|---|---|---|
| `phase1-smoke.sh` | Android shell（Shizuku/Root） | 暂存仓库输入到 `/data/local/tmp/smoke-repo`、起 PRoot、回收报告 |
| `phase1-smoke-inner.sh` | PRoot 内 | 9 组断言，输出 `[OK]/[FAIL]/[SKIP]`，退出码 = FAIL 数 |

## 用法

```bash
sh "/storage/emulated/0/MT2/apks/deepseek harness/_smoke/phase1-smoke.sh"
# 可选：REPO=<你的仓库树> APP=<包名>
```

判据分两个域，脚本按 `/root/.dsh/profiles` 是否存在自动识别：

| 域 | 何时跑 | 跑哪些断言 |
|---|---|---|
| 构建后（`BOOTED=0`） | rootfs 刚建好、App 还没首启 | 1 Node 下限 / 2 引擎版本 / 3 `--dump-config` 契约 / 4 `pins.json` 段 / 5 `apply-patches --check` / 7 manifest |
| 上机后（`BOOTED=1`） | 新 APK 装好并首启过 | 1/2/3/4/7 + 6 补丁标记 + 8 插件加载面；5 会 SKIP（设备上 Kotlin 运行时锚点会重写引擎，pins 哈希只在构建产物上成立，构建机要强制可设 `STRICT_BUILD_PATCHES=1`） |

## 今天在 rc.5 设备上的红跑基线（2026-12-13）

```text
OK=7  FAIL=6  SKIP=1   退出码 6
```

| 断言 | 结果 | 为什么红 |
|---|---|---|
| node ≥ 24.22.3 | FAIL | 设备是 24.22.1 |
| dsh --version = engine-version.txt | OK | 都是 0.2.2-rc.5 |
| dump-config 无 invalid plugin | OK | 基线本来就干净 |
| 含 `tool-registry-native` / `tool-registry-ptc` / `session-data-persisted` | 3×FAIL | rc.5 还是旧行名 |
| 无 `tool-executor` | FAIL | rc.5 本来就有 |
| `pins.json` 有 `0.2.2-rc.5` 段 | OK | 6 个补丁都有 |
| apply-patches | SKIP | `BOOTED=1` |
| 补丁标记 | FAIL（2/5） | rc.5 设备上 `flock-android` / `fail-loud-release` / `terminal-shell` 三条不在预期位置 —— 升级时要重校 |
| manifest 一致 | OK | runtimeVersion 含 dsh0.2.2-rc.5 + node24.22.1 |
| plugin list 无 skipping/incompatible | OK | 内置插件加载面干净 |

⇒ **这份红跑同时证明了脚本本身是「会报错」的**：换到 0.3.0 的构建产物上，1/3/4/5 变绿才算过。

## 实现要点（踩过的坑）

1. `/storage/emulated/0` 在 PRoot 里 `bind` 会被 `can't sanitize binding` 拒掉（App 上下文）⇒ 仓库输入改为**暂存到 `/data/local/tmp/smoke-repo`**，只 bind `/data/local/tmp` 与 `$FILES`。
2. `run-as cat` 直接重定向到 `/storage` 会得到 0 字节（shell uid 对工作区目录无写权限）⇒ 报告先落 `/data/local/tmp/smoke-report.md`，由主人/文件管理器搬进工作区。
3. `if cmd | tail -12; then` 的退出码是 `tail` 的 ⇒ 5/6 两段改成「先捕获输出与 `$?`，再判定」。
4. 设备上 `pins.json` 的 before/after 哈希不成立（Kotlin 侧 `EngineManager` 会内联打锚点补丁）⇒ 用 `BOOTED` 自动分流，避免误报。

## 升级后怎么算过

```text
OK 全绿（FAIL=0），且：
- section 3 输出 tool-registry-native / tool-registry-ptc / session-data-persisted 三行
- section 5 在构建机上 STRICT_BUILD_PATCHES=1 跑出「全部命中」
- section 8 在内置插件装好后 0 skipping / 0 incompatible
```

## rc.2 上机绿跑基线（2026-12-17）

```text
OK=16  FAIL=0  SKIP=1   退出码 0   （SKIP 只在 BOOTED=0 时是补丁标记；上机后相反）
```
- 新增 3 条 rc.2 CUA 断言：dump-config 含 `ui-cua` 平台禁用表达式、含 `cua-runtime` 组、rootfs 内 `dsh-cua` + `dsh-cua-windows` 包存在。


## rc.4 上机绿跑基线（2026-12-19）
```text
OK=16  FAIL=0  SKIP=1   退出码 0   （构建后域：SKIP 为补丁标记；补丁标记已在临时引擎验证 2/2）
```
- `dump-config` 无 invalid plugin，含 `tool-registry-native` / `tool-registry-ptc` / `session-data-persisted`，`ui-cua` 平台禁用表达式与 `cua-runtime` 组仍在。
- 6 个补丁 `pins.json` 均有 `0.3.0-rc.4` 段且 `apply-patches --check` 6/6；`plugin list` 0 skipping / 0 incompatible。
- 新增行为已验证：chat preset 仅 `allow: [web_search, web_fetch]` 且 `required: false`；Bash 执行参数 `description` 可省略（模型 schema 仍 required）。
