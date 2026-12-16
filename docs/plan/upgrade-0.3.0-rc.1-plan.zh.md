# 升级计划：0.2.2-rc.5 → dsh-v0.3.0-rc.1（五阶段）

- 目标口径（主人已确认）：**A —— 行为对齐官方 v0.3.0-rc.1；Android 壳与 mobile-ui 保留；自有补丁默认开启**
- 起点：`/root/gh187` `main@973d052`（1703 提交，工作区那棵树已落后，不作为基线）
- 分支：`upgrade/v0.3.0-rc.1 ← main@973d052`
- 版本号：`versionName = 0.3.0-rc.1-1 / -2 / …`，`versionCode` 从 **200** 起；tag `v0.3.0-rc.1-1` 带后缀
- 数据：主人已导出；**按清装口径**（B）
- **范围（2026-12-13 主人指令）：社区插件不管**（不装、不验、不恢复）；只更新**内置插件**——3 个 tgz + 12 个 assets zip + `bundle/android` + 10 个 mobile-ui 子包
- 产出边界（本轮）：只出文档；本计划进入执行需要主人再发一次令
- 每个阶段都有**验收点**与**可中断点**：任何一段停下来都不留半截状态

---

## 阶段 0：前置准备（约 0.5 天）

### 0.1 冻结回滚锚点

```bash
cd /root/gh187
git tag -f pre-0.3.0-rollback main            # 回滚锚
git push -f origin pre-0.3.0-rollback
git switch -c upgrade/v0.3.0-rc.1 main
```

同时保留三份「旧世界」：

| 保留项 | 位置 | 用途 |
|---|---|---|
| rc.5 rootfs 缓存 | `/root/.cache/dsh-runtime/`（`ubuntu/`、`node/`、`deb/`） | 回滚时不必重新下载 |
| rc.5 APK | `工作区/.dl150/dsh-android-vc188-rc5-main.apk`（sha256 `5ece5d4b…`） | 设备回滚 |
| 插件快照 | ~~`/data/local/tmp/dsh-profile-snapshot`~~ 不再使用（社区插件不管） | — |

### 0.2 取上游源码

```bash
cd /storage/emulated/0/MT2/apks/deepseek\ harness
# 已有目录可直接用；校验它确实是 0.3.0-rc.1
python3 -c "import json;print(json.load(open('deepseek-harness-dsh-v0.3.0-rc.1/package.json'))['version'])"
# 期望：0.3.0-rc.1
```

### 0.3 Node 24.22.3 可得性预检

新引擎 `engines.node = ^24.22.3 || >=26.13.1`，我们现在是 24.22.1。先确认镜像站有 24.22.3 的 linux-arm64 包，再进阶段 1：

```bash
curl -fsSL https://npmmirror.com/mirrors/node/v24.22.3/SHASUMS256.txt | grep linux-arm64.tar.xz
```

### 0.4 设备与磁盘

```bash
df -h /storage/emulated/0        # 构建 rootfs 需 ~3 GB 临时空间
ls -la /data/local/tmp/dsh-profile-snapshot
```

**验收点**：分支存在；`pre-0.3.0-rollback` 已推；上游 `package.json` 版本为 `0.3.0-rc.1`；24.22.3 包可下载。
**可中断点**：到这一步设备零改动，随时 `git switch main` 走人。

---

## 阶段 1：引擎重建 + 补丁重做（1~2 天）

### 1.1 抬版本与 Node

```bash
printf '0.3.0-rc.1\n' > tools/engine-version.txt
sed -i 's/^NODE_VERSION=.*/NODE_VERSION=24.22.3/' tools/runtime/build-runtime.sh
grep -n 'DSH_VERSION=\|NODE_VERSION=' tools/runtime/build-runtime.sh
```

### 1.2 重建 rootfs

```bash
# 先空跑自检（只做 base+node，约 10 分钟）
DSH_RT_SKIP_ENGINE=1 tools/runtime/build-runtime.sh
# 再全量（node + dsh 0.3.0-rc.1 + pnpm + git/python3/curl）
tools/runtime/build-runtime.sh
```

产物：`rootfs-arm64.tar.xz`、`manifest.json`、`jniLibs` 四件套（路径见脚本 `--out`）。

### 1.3 引擎冒烟（在 proot 内）

```bash
proot -r <rootfs> -0 -w /root \
  /usr/local/bin/node /opt/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js --version
# 期望：0.3.0-rc.1
proot -r <rootfs> -0 -w /root /usr/local/bin/node -v
# 期望：v24.22.3
proot -r <rootfs> -0 -w /root /usr/local/bin/node \
  /opt/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js --profile web --dump-config | head -60
# 期望：无 "invalid plugin"; 有 tool-registry-native 行; 有 session-store 行
```

一条硬判据：`--dump-config` 里必须同时出现 id 为 `tool-registry-native`、`tool-registry-ptc`、`session-data-persisted` 的行，且**不出现** `tool-executor`、`dsh-environment`。

### 1.4 六个补丁重做

| 补丁 | 目标模块 | 判定 |
|---|---|---|
| `attachment-durability.diff` | `dsh-attachment-local/lib/index.js` | 该包在 0.3.0 里**实际启用**（PRoot 是 linux-glibc，`@img/sharp-linux-arm64` 可加载）→ **保留并重生成**（0.3.0 段已入 `pins.json`） |
| `deepseek-tool-order.diff` | `dsh-llm-deepseek/lib/index.js` | 必留（工具顺序影响模型行为） |
| `fail-loud-exit.diff` | `dsh-app-boot/lib/index.js` | 必留（救援阶梯的判据） |
| `image-media-type.diff` | `dsh-client-ui-conversation/lib/client.js` | 必留（图片粘贴） |
| `llm-tool-call-id-fallback.diff` | `dsh-llm/lib/index.js` | 必留 |
| `pi-ai-tool-call-id.diff` | `dsh-llm-pi-ai/lib/index.js` | 必留（pi-ai 有 3 条专门迁移） |

流程：`make-patches.py` 出新 diff → 人工核锚点 → 把 before/after 哈希写进 `pins.json` 的 `0.3.0-rc.1` 段（**旧段保留**）→

```bash
tools/runtime/apply-patches.py --check      # 全部命中
node tools/check-engine-patch-marks.mjs     # 补丁标记自检
```

### 1.5 资产切分与校验

```bash
python3 tools/runtime-chunks.py             # 重切 runtime-chunks.json
python3 tools/check-apk-assets.py           # 四件套齐全
```

**验收点**：`--version` = `0.3.0-rc.1`；`node -v` ≥ 24.22.3；`dump-config` 无 invalid plugin 且行名已是新名；6 个补丁 `--check` 全绿；`check-apk-assets.py` 通过。
**可中断点**：此时只动了 `engine-version.txt`、`build-runtime.sh`、`pins.json` 与构建产物，APK 未动，`main` 未动。

---

## 阶段 2：Android 壳适配（1~2 天）

### 2.1 版本与 preflight

```bash
cat > tools/app-version.txt <<'EOF'
versionName=0.3.0-rc.1-1
versionCode=200
EOF
# CHANGELOG 顶部加小节（version.sh 会断言「CHANGELOG 小节 = versionName」）
sh tools/version.sh       # preflight 必须全绿
```

### 2.2 壳里的引擎接口面复核

| 位置 | 动作 |
|---|---|
| `EngineManager.kt:6415`（探针 `bin.js` 调用） | 用新 CLI 重跑探针，确认 `--port 0` 仍属 web app 内层 flag |
| `EngineManager.kt:7266`（`REQUIRED_ENTRY_IDS`） | 拿阶段 1 的 `--dump-config` 对照 `agent-loop/webserver/modules/connection` 是否仍存在，缺哪个改哪个 |
| `DirectLaunch.kt:13`、`ReleaseFeed.kt:16` | 注释/断言里的 `0.2.2-rc.5` 换成新版本 |
| `EngineManager.kt:8535` + `tools/mobile-ui-version.txt` + `mobile-ui-plugin/dsh-android-mobile/package.json` | 三处同源抬到 `1.1.0-252`（I20；CI 只认 `1.1.0-<数字>` 版式） |

### 2.3 平台裁剪 overlay 重写

0.3.0 的原生依赖扫描结果：

| 包 | 原生依赖 | Android 结论 |
|---|---|---|
| `dsh-attachment-local` | `sharp@0.35.5` | **实际启用**（12-16 更正）：引擎跑在 PRoot Ubuntu（`process.platform=linux`、glibc），`@img/sharp-linux-arm64` + `sharp-libvips-linux-arm64` 可正常加载；`engine-overlay/disable-native.yml` 已废弃（`docs/agents/boundaries.md:15`），EngineManager 另有 fsync 容错补丁 |
| `dsh-subprocess-local` | `node-pty@1.2.0-beta.15` + `koffi@3.1.1` | → **继续禁用** |
| `dsh-fs-local` | `koffi@3.1.1` | **我们必须用** → ✅ 12-13 真机验证通过（`@koromix/koffi-linux-arm64` 预构建，`--ignore-scripts` 可装，`require`+`dlopen`+`getpid` 全通） |
| `dsh-session-persistence-jsonl` | `koffi@3.1.1` | 默认 JSONL 后端 → ✅ 同上；`import` 阶段不 eager 加载 koffi |
| `dsh-host-directory-picker-native` | `koffi@3.1.1` | 已禁用 `directory-picker`，保持 |
| `dsh-session-persistence-sqlite` | `koffi@3.1.1` | 默认不启用；若启用需额外验证 |

```text
（12-16 代码核对更正）engine-overlay/disable-native.yml 已废弃、不参与构建，
0.3.0 的 Android 侧不再靠「禁用包」绕过原生依赖：
  · attachment-local：PRoot 下 glibc → sharp linux-arm64 预构建可加载（设备已见 @img/sharp-linux-arm64）
  · subprocess-local：EngineManager 已给进程检查器补 android 分支（平台判断补丁）
```

**验收点**：`./gradlew :app:assembleSystemDebug` 成功；装机后首启能进主界面；`dump-config` 保 4 个必需 entry；koffi 已验可用（12-13 真机探针），overlay 不需为它加裁剪行。
**可中断点**：出的是 debug 包，`main` 未变，可随时装回 vc188。

---

## 阶段 3：内置插件与 UI 重放（1.5~2.5 天）

### 3.1 mobile-ui 10 子包打包（**无需重编**：全是手写 JS）

- 目标：`dsh-android-mobile` / `browser` / `browser-pane` / `bubble` / `logs` / `pet` / `root` / `shell` / `statusbar` / `uiagent`
- 断言：`grep -c 'ReactDOM.render\|findDOMNode' = 0`（已核）；可选设置分节的 `require('react')` 在 React19 下仍返回对象（失败只 warn 跳过）
- 产物：`app/src/main/assets/mobile-ui.zip`（当前 256,616 B，重编后重量）

```bash
cd mobile-ui-plugin && pnpm -r build && cd ..
tools/build-plugin-assets.sh      # 若脚本名不同，用仓库实际入口
```

### 3.2 `ui-fixes.js` 迁移（responsive props）

0.3.0 起 `useMediaQuery`/`useMobile` 由 `uiResponsive` 发布，手工构造 Slot props 必须带。两条路：

1. 若我们的注入是 **DOM/CSS 级**（`ui-fixes.js` 现在的做法）→ 保留，但要验 React19 下不被覆盖；
2. 若走 **Slot props** → 改为读宿主 hooks，并把 `'uiResponsive'` 加进 `inject`。

### 3.3 统计药丸：先运行时验，**不预设要改**

`session.panel.indicator` 已删，但本仓库 `mobile-ui-plugin/**` **0 处引用**（药丸是对官方 `DialogPill` 的 DOM 级接管）。先上机看药丸/弹层是否仍正常；只有官方 DOM 结构变了，才按下面方式改：

```ts
// 1) 注册活动源
ctx.sessionActivities.registerSource({ id: 'dsh-android-stats', observe(sessionId) { … } })
// 2) 在 keyed 插槽注册 16px 图标，key 与 source id 相同
ctx.slots.register('conversation.session.panel.activity.icon', { key: 'dsh-android-stats', … })
```

### 3.4 设置行与 rewind 清理

- 设置注入（若有）改到 `settings.general.group.{display,interaction,data,updates}.item`
- 全仓 `grep -rn 'rewind'`：`ctx.rewind` / `rewind` Remote / 撤回按钮引用全删

### 3.5 内置插件更新与重建（**不含社区插件**）

用 0.3.0 的 **508 个包名**逐个比对过：内置插件对 `@deepseek-ai/*` 的**真实 import 0 处失效**。要改的全在「描述表 + 重打包 + 配置复核」三件事上。

**3.5.1 插件页描述表刷新**（`mobile-ui-plugin/dsh-android-mobile/lib/client.js:2119` 起，`MP_PLUGIN_DESCS`，156 条）

```text
删除 9 条（0.3.0 里已无此包）：
  dsh-agent-presets                       → agent-preset + agent-preset-registry
  dsh-client-runtime                      → 客户端核心服务并入 client 包族
  dsh-client-ui-settings-plugin-inventory → 设置分组 slot 体系
  dsh-client-ui-settings-plugins          → 同上
  dsh-code-runtime-worker-thread          → 无同名包
  dsh-host-apiproxy                       → 由 dsh-api-gateway 承担
  dsh-settings-file                       → 无同名包
  dsh-tool-subagent-report                → 无同名包
  dsh-workflow-worker-thread              → 无同名包

补 10 条（0.3.0 新增的默认依赖）：
  dsh-client-ui-connectors / dsh-client-ui-exec-host / dsh-cua-mcp / dsh-latest-reminder /
  dsh-office-frame-forwarding-bundle / dsh-read-aloud-bundle / dsh-sdk-preset /
  dsh-session-auto-resume / dsh-session-persistence-sqlite / dsh-timeline

顺带补改名族：dsh-tool-registry-native / -ptc、dsh-exec-host*、dsh-session-store、
dsh-session-data、dsh-client-ui-responsive
```

**3.5.2 三个 tgz 重打**（`tools/build-bundled-plugins.sh`）

- `dsh-android-market` / `dsh-agnes-multimodal` / `dsh-app-pet`
- 依赖面已核：`dsh-plugin-manager`、`dsh-compaction-image-offload`、`dsh-tools` 在 0.3.0 全部存在

**3.5.3 十二个 assets zip 重打**（`tools/build-plugin-assets.sh`）

```bash
tools/build-bundled-plugins.sh
tools/build-plugin-assets.sh
python3 tools/check-apk-assets.py
```

**3.5.4 `bundle/android` 配置复核**（id 与字段都还在，只需确认）

```yaml
- id: session-query-sqlite      # 0.3.0 仍有 packages/session-query/session-query-sqlite
  config: { path: ':memory:', openAt: first-search }    # path / openAt 字段仍在
- id: plugin-manager            # 0.3.0 的 packages/boot/plugin-manager
  config: { registry: ..., fallbackRegistries: [...] }   # 两个字段仍在
```

**3.5.5 兼容表三处加 `0.3.0-rc.1`**：`agnes:44` / `market:30` / `app-pet:44`。

**验收点**：10 个 mobile-ui 子包 + 3 个 tgz 全部加载、**0 incompatible / 0 skipping**；插件页描述无「未知包」、无指向已删包的条目；`check-apk-assets.py` 通过。
**可中断点**：UI/插件层回退只需装回旧 `mobile-ui.zip`。

---

## 阶段 4：真机回归（1~2 天）

| # | 用例 | 判据 |
|---|---|---|
| 1 | 冷启动 → 主界面 | ≤ 前版本 +20% |
| 2 | 首启解包（清装） | 进度可读、失败可重试 |
| 3 | WebView 兼容降级 | `ensureWebViewCompat()` 不误触发 |
| 4 | 键盘/输入框 | 不遮挡、无跳动 |
| 5 | 悬浮球 + 无障碍 | 键盘避让正常（P5 系列） |
| 6 | 文件长按七项 | 全通（C08） |
| 7 | `method4` 外部文件打开 | 冷/热启动都开对文件 |
| 8 | 沙箱 `danger-full-access` | 命令可执行、无权限墙 |
| 9 | 预设列表 | 预设可切换、工具白名单不错位 |
| 10 | 会话创建/恢复/fork | 三种全过 |
| 11 | 图片粘贴 | `image-media-type` 补丁生效 |
| 12 | 附件能力 | 附件可正常添加/发送（0.3.0 实际启用 `attachment-local`；12-16 主人实测通过） |
| 13 | 内置插件页 | 10 个 mobile-ui 子包 + 3 个 tgz 全在、0 incompatible、描述无缺失 |
| 14 | 统计药丸 | 与 `dsh go` 同文案同结构（I21） |
| 15 | 浏览器面板（P3） | 六项（I17/I18/I19） |
| 16 | 切后台 10 min | 不断连 |
| 17 | 升级安装（旧→新） | vc188 → vc200 覆盖安装成功 |
| 18 | 救援阶梯 | 人为弄坏 rootfs → 能自愈 |

**验收点**：18 项全绿，逐条留日志截图；任一项红 → 回到对应阶段的验收点，不跳步。
**可中断点**：回归中发现问题只在本分支回改，`main` 仍是可发布 rc.5。

---

## 阶段 5：发版（0.5 天）

### 5.1 为什么不能走 workflow

`publish-apk.yml:86` 断言 `tag == "v" + versionName`。我们的 tag 是 `v0.3.0-rc.1-1`，versionName 是 `0.3.0-rc.1-1` —— 这条**其实能对上**；但对不上的是「正式 Release 的 versionCode 递增校验」与「prerelease 语义」，所以按 I22：**带 `-N` 后缀的测试包走 API 手工建，且绝不 `--clobber` 正式 tag**。

```bash
TAG=v0.3.0-rc.1-1
gh release create "$TAG" \
  --prerelease \
  --title "DSH Android 测试包（$TAG）" \
  --notes "engine @deepseek-ai/dsh@0.3.0-rc.1；versionName 0.3.0-rc.1-1 / versionCode 200；node 24.22.3；mobile-ui 1.1.0-252" \
  out/dsh-android-*.apk out/SHA256SUMS.txt \
  out/rootfs-arm64.tar.xz out/manifest.json out/runtime-chunks.json
```

### 5.2 发布后自检

```bash
tools/check-tag-source.sh                 # 三态：一致 / tag 是 ref 祖先 / tag 不在历史
gh release view "$TAG" --json isPrerelease,assets -q '.isPrerelease, [.assets[].name]'
sha256sum -c out/SHA256SUMS.txt
```

### 5.3 文档回填

- CHANGELOG 补 `0.3.0-rc.1-1` 小节
- `docs/agents/release-checklist.zh.md` 补「引擎大版本升级」专章
- 把本计划的 18 项回归结果写进 `docs/changelog/0.3.0-rc.1-1.md`

**验收点**：Release 为 prerelease、资产齐全（apk / SHA256SUMS / rootfs / manifest / runtime-chunks）、sha256 匹配、设备安装显示 vc200。

---

## 附录 A：阶段 1 冒烟脚本（已产出，红跑通过）

位置（**已入库**）：仓库 `docs/plan/smoke/`；工作区同名目录 `_smoke/` 只作镜像。脚本默认 `WS=/storage/emulated/0/MT2/apks/deepseek harness`、`REPO=$WS/deepseek-harness-0.2.2-rc.5`，可用环境变量覆盖。

| 文件 | 跑在哪 | 作用 |
|---|---|---|
| `phase1-smoke.sh` | Android shell | 暂存输入 → 起 PRoot → 收报告 |
| `phase1-smoke-inner.sh` | PRoot 内 | 9 组断言，退出码 = FAIL 数 |
| `README.md` | — | 用法、两个判据域、rc.5 红跑基线 |

```bash
sh "/storage/emulated/0/MT2/apks/deepseek harness/_smoke/phase1-smoke.sh"
```

- **构建后**（`BOOTED=0`）：验 Node 下限 / 引擎版本 / `--dump-config` 契约 / `pins.json` 段 / `apply-patches --check` / manifest
- **上机后**（`BOOTED=1`）：再加「补丁标记」与「插件加载面」；`apply-patches` 自动 SKIP（Kotlin 运行时锚点会重写引擎，pins 哈希只在构建产物上成立；构建机强制用 `STRICT_BUILD_PATCHES=1`）
- 阶段 1 的验收命令就从这一条开始；**红跑基线**：rc.5 设备上 `OK=7 / FAIL=6 / SKIP=1`（node 24.22.1、旧行名、补丁标记 2/5），换到 0.3.0 构建产物后必须 `FAIL=0`

## 回滚矩阵

| 出问题的层 | 回滚动作 | 耗时 |
|---|---|---|
| 引擎 | `git checkout pre-0.3.0-rollback -- tools/engine-version.txt tools/runtime/build-runtime.sh runtime/patches/pins.json` + 用缓存重建 | 15~30 min |
| 壳 | 装回 `dsh-android-vc188-rc5-main.apk`（sha256 `5ece5d4b…`） | 2 min |
| 插件/UI | 换回旧 `mobile-ui.zip` + 快照 `package.json` | 5 min |
| 全盘 | `git switch main`；删除 `upgrade/v0.3.0-rc.1` | 即时 |

## 风险表

| 风险 | 概率 | 影响 | 预案 |
|---|---|---|---|
| ~~`koffi` 在 Android 上无法加载~~ | ~~中~~ | — | **已排除（12-13 真机）**：预构建命中 glibc 分支，`require`+`dlopen`+`getpid` 全通，`--ignore-scripts` 也可装 |
| 描述表 `MP_PLUGIN_DESCS` 过期（9 条指向已删包、10 个新包缺条目） | **高** | 插件页文案错配/卡片空白 | 按 0.3.0 包名重刷，脚本导出缺失清单 |
| `bundle/android` 的 config 字段漂移 | 低 | 会话检索/插件源失效 | 已核 `path`/`openAt`/`registry`/`fallbackRegistries` 均在 0.3.0 |
| React19 下 mobile-ui 渲染异常 | 中 | 界面错位/白屏 | 逐子包灰度，`ui-fixes.js` 兜底 DOM 级修正 |
| 药丸改活动源后与官方面板冲突 | 中 | 统计不一致 | 走 keyed 插槽，不抢官方 section |
| Node 24.22.3 的 arm64 包不可得 | 低 | 阶段 1 卡死 | 退 26.13.1（满足 `>=26.13.1`），或自编 |
| rootfs 体积 +56% 导致首启解包变慢 | 中 | 体验回退 | 重切 chunks、压缩等级调优、首启进度条文案 |

## 工作量

| 阶段 | 估时 | 说明 |
|---|---|---|
| 0 前置 | 0.5 天 | 全部可回滚 |
| 1 引擎 | 1~2 天 | 主要耗在 6 个补丁的锚点重找 |
| 2 壳 | 1~2 天 | 探针/entry id/koffi 验证 |
| 3 内置插件/UI | 1.5~2.5 天 | React19 重编 + 药丸改活动源 + 描述表与重打包 |
| 4 回归 | 1~2 天 | 18 项真机 |
| 5 发版 | 0.5 天 | API 手工建 |
| **合计** | **5.5~9 天** | 真机迭代为主，CI 只做编译与资产校验 |

## 附录 B：阶段 0~2 实测结果（2026-12-14）

| 项 | 结果 |
|---|---|
| 分支 / 回滚锚 | `upgrade/v0.3.0-rc.1`（自 `d2c5d16` 切出）；`pre-0.3.0-rollback` 已推 |
| 本地构建可行性 | 本机 Ubuntu 在 PRoot 内，`chroot` 无法跑 arm64 apt ⇒ **rootfs 只能走 CI**（`apk.yml` 的 QEMU 步骤）；本机只做引擎副本验证 |
| CI 运行 | run `49143140174` 成功：`runtime-arm64-v8a` 186,915,234 B；`dsh-system-debug` 213,382,348 B |
| 六个补丁 | 全部按 `0.3.0-rc.1` 重生成，6/6 真打过并命中 after 哈希；`image-media-type` 锚点改为 `IMAGE_MEDIA_TYPES.includes(value)` |
| 装机 | `versionName 0.3.0-rc.1-1` / `versionCode 200`（debug）；注意 SELinux：APK 需先 `cp` 到 `/data/local/tmp` 再 `pm install` |
| 冒烟 | **OK=13 / FAIL=0 / SKIP=1**：node `v24.22.3`、dsh `0.3.0-rc.1`、`dump-config` 含 `tool-registry-native`/`tool-registry-ptc`/`session-data-persisted` 且无旧行、manifest 对齐、plugin list 0 skipping |

两处实测修正：
1. **web profile 没有 `exec-host-local` 行** —— 0.3.0 的 exec-host 不进 web roster，硬判据改成上面三行。
2. 补丁标记里 `flock-android` / `terminal-shell` / `fail-loud-release` 三项来自**已无调用点的 Kotlin 补丁器**（PRoot 后由构建期 diff 接管），在 `check-engine-patch-marks.mjs` 里标为 optional，必检 2/2（`fail-loud-boot`、`attachment-fsync`）。

## 附录 C：阶段 3 实测（2026-12-14）

- 描述表：`MP_PLUGIN_DESCS` 删 9 补 16（10 个新默认依赖 + 6 个改名族），`node --check` 通过
- 版本：**mobile-ui 只能停在 `1.1.0-252`** —— `apk.yml:148` 的闸门是 `case 1.1.0-[0-9]*`，写 `1.2.0-252` 会被判“格式应为 1.1.0-<数字>”直接失败（run 49215962613 实测）
- 打包后复验：`mobile-ui.zip` 内 `package.json` = 1.1.0-252；新描述命中 1 处、旧名 `dsh-agent-presets` 命中 0 处
- CI run `49313948996` 成功（`6f8a836`）；装包后冒烟仍 **OK=13 / FAIL=0 / SKIP=1**
- 设备实测：`files/home/.dsh/mobile-ui/dsh-android-mobile/package.json` = `1.1.0-252`；`lib/client.js` 新描述命中 1、旧名 `dsh-agent-presets` 命中 0
- ⚠️ **CI 每次 debug 包签名不同 —— 根因已找到并修掉**：`app/build.gradle.kts:346` 本来就设计了固定 debug 签名（`tools/dsh-debug.keystore`，密码 `android`），但该文件在 merge `b5a5961` 里被丢掉（`*.keystore` 在 .gitignore，merge 后没重新 `git add -f`），`repoDebugKs.exists()` 为假 → 回落到每个 runner 现生成的 `~/.android/debug.keystore` ⇒ `pm install -r` 报 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`。已 `git checkout 9cd3c9c -- tools/dsh-debug.keystore` 找回并 `git add -f`，提交 `f834787`。下一个测试包起可覆盖安装
- ✅ **统计药丸运行时回归（真机截图 OCR）**：`MP_STATS_ORIGINAL = true` 生效，药丸文案仍为官方原版「`… tok · 缓存命中 …%`」（截图实测），插件未劫持、无「写 DOM→observer→再写」循环
- 三个随包插件（`agnes-multimodal`、`android-market`、`app-pet`）的 `dsh.compatibility.dshReleases` 已补 `"0.3.0-rc.1": "compatible"`（提交 `556764f`）
- `engine-overlay/disable-native.yml` 复核：**该文件已废弃、不参与构建（`docs/agents/boundaries.md:15`）**；12-16 更正：`attachment-local` 实际启用（PRoot glibc + sharp linux-arm64，设备已见 `@img/sharp-linux-arm64`，fsync 补丁标记「Android: 祖先目录」生效）
- `MP_PLUGIN_DESCS` 与 0.3.0 包名比对：4 条历史遗留 `dsh-basic-auth`/`dsh-file-show`/`dsh-memory`/`dsh-agimage` 不在上游包名集（也不在 rc.5 里），属历史残留，本次不动
- ✅ **签名修复已验证**：CI run `49328371696`→`49328371604` 成功（`d3d66d7`），下载 `dsh-system-debug`（16775753664）解出 v2 签名证书 SHA256 = `44:21:71:74:82:91:E0:CA:2C:C5:69:1A:28:31:80:3D:63:F8:95:50:E8:37:F1:31:E8:19:28:F6:1D:BA:D6:AC`，与仓库 `tools/dsh-debug.keystore` 指纹**逐字节一致**；已装到真机（`/data/local/tmp/rc1c.apk`，versionName 0.3.0-rc.1-1 / vc200）
- 阶段 3 收尾核对（代码级）：
  - `check-apk-assets.py /tmp/apk3/app-system-debug.apk` → 20/20 资产齐备，3 个 bundled tgz sha256 OK，✅ 全过
  - 设备 `bundled-plugins-state.json`：`dsh-android-market 1.0.0` / `dsh-agnes-multimodal 1.0.0` / `dsh-app-pet 1.0.3` 三个 `bundled:true` 全部 installed
  - **3.2 修正**：`ui-fixes.js` 在 `app/src/main/assets/ui-fixes.js`（12,759 B，已入库），不在 `mobile-ui-plugin/`；全文件 `useMediaQuery|uiResponsive|findDOMNode|ReactDOM.render` 命中 **0**，属纯 DOM/CSS 注入 → 无需迁 responsive props
  - **3.4 修正**：全仓 `rewind` 命中 0；`mobile-ui-plugin/**` 里 `settings.general.group` 命中 0 → 没有对设置行分组的注入，本条 N/A

## 附录 D：阶段 4 实测（2026-12-15）

| # | 用例 | 结果 |
|---|---|---|
| 1 | 冷启动 → 主界面 | `am start -W`：Status ok，TotalTime **1486 ms**，WaitTime 1558 ms |
| 11 | 图片粘贴补丁 | 设备 rootfs：`dsh-acp/lib/index.js` 与 `dsh-mcp-client/lib/index.js` 均命中 `IMAGE_MEDIA_TYPES.includes(value)` |
| 13 | 内置插件页 | 冒烟断言 0 skipping / 0 incompatible；bundled state 3/3 installed |
| 14 | 统计药丸 | 截图 OCR 为官方原文案「…tok · 缓存命中 …%」 |
| 17 | 升级安装 vc188→vc200 | **Success**（release artifact 16775514209，214,369,462 B）|

**#17 细节**：
- 新旧两包同为 release 签名，证书 SHA256 = `79:D0:DA:B6:82:2C:27:6F:05:4B:B9:D5:3A:24:DD:65:FC:54:B3:A1:85:C9:02:A3:37:2B:10:90:A4:48:DC:96`（CN=DeepSeek Harness, OU=Android, O=DSH, C=CN）→ 一致
- 旧包 `vc188 / 0.2.2-rc.5` 首启后放 marker `files/home/upgrade-marker.txt`，`pm install -r new200.apk` 后：versionCode=200 / versionName=0.3.0-rc.1-1，`firstInstallTime=00:51:11` **未变**，marker 仍在，启动进入登录页 ⇒ 覆盖安装成功、数据保留
- ⚠️ **debug 签名 ≠ release 签名**（debug cert `44:21:…:D6:AC`，release cert `79:D0:…:DC:96`）⇒ 测试包想验覆盖升级必须用 `dsh-system-release`；debug 包只能覆盖 debug 包

**附录 D 补（12-15 晚，debug 包真机）**：
- ❌ **上一版说「debug 有开发态跳过登录」是错的**：`MainActivity.kt:867` 的 `BuildConfig.DEBUG` 只开 WebView 远程调试（`setWebContentsDebuggingEnabled(true)`），无登录旁路。清装 debug 包首启同样走官方引导：通知权限 → 「预览版说明/继续」→ 模式选择/工作区目录 → 主界面。之前 debug 截图直进主界面是残留旧数据
- ✅ **#4 键盘/输入框**：主界面点输入框 `mInputShown=true` / `mIsInputViewShown=true`；输入框占位「描述你想要构建的内容, /调用指令, @文件或…」仍完整可见，无遮挡
- 清装后引导路径（供回归复现）：`允许通知(912,2577)` → `继续(805,1403)` → 引导中选工作区会弹系统目录选择器，取消后回到设置页 → 返回主界面（工作区 `apks` / `PTC模式`）
- ✅ **#16 切后台 10 min**（12-15 22:00~22:12 实测）：HOME 后等 600 s，进程 `pid 10700` 未变、`ps` 仍为 `u0_a654`；回前台后直接续上会话，药丸「1 轮 2 步 · 265 · 66K tok · 缓存命中 3%」仍在，无重连/重建
- ⚠️ 期间发现：若 App 长时间（约 2.5 h）无操作，系统会回收进程（回到前台需重新拉起）；属 MIUI 后台策略，**不是 10 min 断连回归项**，后续如需长驻要另看 `keep-alive` 策略

**阶段 4 实测通过汇总（18/18 全部通过）**：#1、#2、#3、#4、#5、#6、#7、#8、#9、#10、#11、#12、#13、#14、#15、#16、#17、#18

**附录 D 补（12-16，菜单注入失配修复）**：
- 根因：0.3.0 CSS Module 类名由 `_<local>_<hash>` 变 `<hash>_<local>`（`packages/client/tsdown.client.ts:471/1331` `pattern:'[hash]_[local]'`），真机实测 `hRNjzW_itemWrap`/`hRNjzW_itemLabel`/`hRNjzW_itemIcon`；`mobile-ui` 里 `[class*="_itemWrap_"]`、`span[class*="_itemLabel_"]` 等 9 处选择器全部失配 ⇒ ⋯ 菜单里 `浏览更多插件`/`创建你的插件`（`mpInjectHeaderMenuItems`）、`刷新`/`对话⇄轨迹`（`mpInjectMenuItem`）全被静默 return
- 修复（`c1cd6c4`）：改为按 `role=menuitem` + `closest('div[class*="itemWrap"]')` 结构定位模板行/锚点「反馈」；样式类名用 `.find(itemLabel/itemIcon)` + svg 兜底；版本三处同源抬 `1.1.0-253`
- 构建验证：CI run `49825837858` success（`c1cd6c4`）；`mobile-ui.zip` 1.1.0-253
- 真机：`pm install -r /data/local/tmp/apk4.apk` **Success**（`firstInstallTime=12-15 19:26` 未变，debug 固定签名生效）；⋯ 菜单实测出现 `浏览更多插件` / `轨迹`（当前对话视图的切换项）/ `创建你的插件` / `刷新`
- ✅ **菜单修复主人真机实测通过（12-16）**：⋯ 菜单里「浏览更多插件」「创建你的插件」「刷新」「对话⇄轨迹」四项全部可用（上一行记录的修复 `c1cd6c4` 验收完成）
- ✅ **主人真机实测通过（12-16）**：#5 悬浮球+无障碍、#6 文件长按七项、#10 会话创建/恢复/fork、#15 浏览器面板（含 I17/I18/I19）
- ✅ **#12 附件能力（12-16 主人实测）**：可正常添加附件。**更正此前误判**：`attachment-local` 并未禁用（`engine-overlay/disable-native.yml` 已废弃；PRoot 是 linux-glibc，`@img/sharp-linux-arm64`+`sharp-libvips-linux-arm64` 在设备 rootfs 里，`attachment-local/lib/index.js` 已带 fsync 容错标记「Android: 祖先目录」）
- ✅ **#7 `method4` 外部文件打开（12-16 主人实测）**：冷启动 / 热启动两种状态下，presented 文件卡经 Android「用手机应用打开」都能打开正确文件（双文件 A/B 内容区分验证）
- ✅ **#3 WebView 兼容降级（12-16 代码+设备日志核实）**：APK assets 无 `webview-compat.zip`（只有 `webview-polyfill.js`）；`EngineManager.kt:764` 捕获 `FileNotFoundException` 后只记 `Log.i("未打包 WebView 降级前端（webview-compat.zip），按内核原样运行")`，设备 `files/logs/app.log` 实测出现该行 → `ensureWebViewCompat()` 走 no-op、不误触发
- ✅ **主人真机实测通过（12-16）**：#8 沙箱 `danger-full-access`（完全权限下 `/sdcard/Download/dsh-perm-test` 写入成功、无权限墙）、#9 预设列表（预设可切换、工具白名单不错位）
- ✅ **#2 首启解包 / #18 救援阶梯（12-16 本机实测）**：
  - 故意弄坏：`run-as` 把 `files/runtime/rootfs/opt/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` 改名为 `.broken` → 强制停止并重开 DSH → 启动页显示「**首次启动,正在解包引擎 37%** / 只需这一次,之后启动会快很多」（进度可读，截图 heal1.png）→ 约 100 s 后 `bin.js` 自动恢复、`.broken` 消失、进入主界面（自愈成功，`RuntimeFiles.missingCriticalFiles` + `RootfsInstaller.ensure`）
  - **失败可重试**：再次改名后启动，15 s（解包中途）`am force-stop` 杀掉 → 重新启动 → 自动从头重解包并成功恢复 `bin.js`，`rootfs.staging*` 无残留（`RootfsInstaller.ensureLocked` 唯一 staging + 校验后才 rename/写 stamp，失败删 staging 不写 stamp，下次必重试）

---

## 附录 F：转向 rc.2（12-17）

- 阶段 4 18/18 通过后，主人指示先升级到 v0.3.0-rc.2 再发版；rc.1 的 v0.3.0-rc.1-1 发版暂缓。
- rc.1→rc.2 为小版本修补（唯一删包 `dsh-cua-bundle`，1 条与源码构建相关的 migration）；计划见 `docs/plan/upgrade-0.3.0-rc.2-plan.zh.md`。

