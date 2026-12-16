# 升级计划：0.3.0-rc.1 → 0.3.0-rc.2（Android 壳，v0.3.0-rc.2-1）

- 编制时间：2026-12-17
- 输入：`deepseek-harness-dsh-v0.3.0-rc.1`（当前基线）＋`deepseek-harness-dsh-v0.3.0-rc.2`（新源码树，工作区已解包）
- 口径：延续 rc.1 的 **A 口径**（行为对齐官方 + 保留 Android 壳 / mobile-ui / 自有补丁默认开），**清装为主**（主人已导出数据）
- 预期工期：**1~1.5 天**（rc.2 是小版本修补，不动架构）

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
  + cua.patch.yml（进入 bundle.patch 列表）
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

### 0.3 其它源码变更（非注释类，全部列出）

| 包 | 变更 | 对我们的影响 |
|---|---|---|
| `packages/client/ui-plugin-manager` | 新增 API `pluginNavigation.openItem(id)`；新增 slot `plugins.item.control`（keyed/root）；卡片 artwork 支持自定义 `icon`；`cardEnd` 改为必渲染；CSS 去掉 `dsh-cua-bundle` 专属规则 | 插件页 DOM/CSS module hash 可能变化 → 需查 mobile-ui 的插件页布局选择器 |
| `packages/client/ui-session-panel` | 活动分节折叠预算修复：手动展开不再改变 10 项预算；`fold` 只看 `autoCollapsed` | 非破坏；手机上活动面板折叠表现略变 |
| `packages/core/agent-loop` | 配置项 `agents` 从 `z.never()`（配置即报错）→ **忽略 + 警告** | 放宽，不破坏 |
| `packages/llm/llm-deepseek/listing-cache.ts` | `info` 日志只在 listing 变化时打；`notify` 逻辑同 | 仅日志量变化 |
| `packages/boot/app-boot/profile.ts` | 调 `migrateCuaBundle` | 首次启动会读/可能改写 `profiles/web/package.json` 与 `cordis.patch.yml` |
| `packages/experimental/office-frame-forwarding-bundle/cordis.patch.yml` | `frame-forwarding` 行改为顶层 `- id: frame-forwarding / inject: []`（不再依赖 cua） | Office 预览在 Linux 上不再受 cuaEnabled 影响 |
| 其它（ui-deliverables/session-log-export/file-upload/ui-settings/client-modules/core-tools/open-in-app/ui-chat/ui-trajectory/llm-pi-ai/liveshare/read-aloud 等） | 仅注释/文档路径改动（`.agents/notes/...`→`docs/...`） | 无 |

### 0.4 我们侧接触面预判（代码级）

| 面 | 预判 | 阶段1/3 必查 |
|---|---|---|
| 6 个补丁目标 | `ui-conversation` src 无改（image-media-type 锚点稳）；`attachment-local` 仅 package.json（fsync 锚点稳）；`dsh-llm-pi-ai` 仅注释；`dsh-app-boot/profile.ts` 与 `dsh-llm-deepseek/listing-cache.ts` 有实质改 → 锚点需重跑 `make-patches.py` 验证 | `make-patches --version 0.3.0-rc.2`；`apply-patches --check --require-version` 6/6；pins 加 0.3.0-rc.2 段（保留 rc.1 段） |
| mobile-ui DOM 选择器 | `ui-conversation`、`ui-primitives` src **完全未动** → `wSkVaW_*` / `hRNjzW_*` hash 预期不变；`ui-plugin-manager` CSS 改了 → 插件页相关 hash 可能变 | 比对 rc.2 构建产物 class token；插件页实测 |
| `MP_PLUGIN_DESCS` | 唯一删除包 `dsh-cua-bundle` 不在描述表（grep 0）；无新增包名 → **无需改描述表** | 用 rc.2 443 包名重跑比对，期望 0 失效 |
| 3 个随包插件 tgz | `dsh.compatibility.dshReleases` 需加 `0.3.0-rc.2: compatible`；真实 import 扫 rc.2 包名（预期 0 失效） | 扫描 + 重打 + 兼容表 |
| `engine-overlay/disable-native.yml` | 仍为废弃文件，不参与构建 | 不动 |
| `bundle/android` | 字段不变（session-query-sqlite / plugin-manager） | 保持 |
| build-runtime 参数 | NODE 24.22.3 / PROOT 5.1.107.105 / CA 20261130ubuntu0.24.04.1 均不用动 | 只需跑一次 |
| WebView 降级 | 无 `webview-compat.zip`，同 rc.1 no-op | 无 |

---

## 阶段 0：前置准备（~0.2 天）

### 0.1 分支与回滚锚点
```bash
git switch upgrade/v0.3.0-rc.1
git switch -c upgrade/v0.3.0-rc.2      # 从 rc.1 分支 HEAD（11ed58f，含全部修复）切出
git tag -f pre-0.3.0-rc.2-rollback upgrade/v0.3.0-rc.1 && git push -f origin pre-0.3.0-rc.2-rollback
```

### 0.2 rc.2 包可得性
- npm registry 确认 `@deepseek-ai/dsh@0.3.0-rc.2` 可下载（deps 98，无 `dsh-cua-bundle`）
- `@deepseek-ai/dsh-web-app@0.3.0-rc.2` 依赖里带 `@deepseek-ai/dsh-cua-windows`（os:win32,linux）→ 注意 Linux 上会装进 rootfs

**验收点**：分支/回滚 tag 已推；registry 元数据拿到；rc.2 源码树与 `docs/upgrade-guide/v0.3.0-rc.2` 已确认。

---

## 阶段 1：引擎重建 + 补丁重做（~0.5 天）

### 1.1 版本源与 build-runtime
- `tools/engine-version.txt` → `0.3.0-rc.2`
- `tools/runtime/build-runtime.sh` 的 `NODE_VERSION / PROOT_VERSION / CA_CERTS_VERSION` **不改**（24.22.3 / 5.1.107.105 / 20261130ubuntu0.24.04.1）
- 走 CI `workflow_dispatch`（本机 PRoot 跑不了 arm64 chroot，沿用 rc.1 结论）

### 1.2 六补丁重生成与 pins
1. 取 rc.2 npm 包到 `/root/rt-rc2/opt/dsh`（`npm install --ignore-scripts --no-audit --no-fund`）
2. `python3 tools/runtime/make-patches.py --engine /root/rt-rc2/opt/dsh --version 0.3.0-rc.2`
3. 人工核 6 个 diff（重点 `app-boot`、`llm-deepseek`）；`pins.json` 增加 `0.3.0-rc.2` 段（旧段保留）
4. `python3 tools/runtime/apply-patches.py --check --require-version 0.3.0-rc.2` → 期望 6/6
5. `node tools/check-engine-patch-marks.mjs` → 必检 2/2（`fail-loud-boot`、`attachment-fsync`），optional 3 项和 rc.1 一样 ⚠️

### 1.3 冒烟 + rc.2 专项断言（关键）
- 装 debug 包后跑 `_smoke/phase1-smoke.sh`（`REPO=…/_smoke-repo-rc2`）→ 期望 `OK=13 FAIL=0 SKIP=1`
- **新增断言（必须在 dump-config/log 里确认）**：
  1. `dsh --version` = `0.3.0-rc.2`；manifest `runtimeVersion` 含 `dsh0.3.0-rc.2`
  2. `--dump-config`：required `tool-registry-native` / `tool-registry-ptc` / `session-data-persisted` 在；`tool-executor` / `dsh-environment` 不在；无 `invalid plugin`；无 `did not activate`/`plugin did not activate`
  3. **CUA 行**：`ui-cua` 在 Linux 下是 disabled（`!!js` 标签被引擎正确解析）；`cua-runtime` 子项不因缺 `cuaEnabled` 而把核心启动拖失败；`plugin list` 0 skipping / 0 incompatible
  4. **profile 迁移 no-op**：我们 profile（`profiles/web/package.json`）不含 `@deepseek-ai/dsh-cua-bundle`，启动后该文件与 `cordis.patch.yml` **字节不变**（先备份哈希）；无 `cua-runtime` 行被插入
  5. `app.log` 无 `migrateCuaBundle` 异常、无 `process.platform` 相关错误

**验收点**：CI 成功；`dsh --version=0.3.0-rc.2`；smoke 13/0/1；上面 5 条全绿。

---

## 阶段 2：Android 壳与版本（~0.3 天）

1. `tools/app-version.txt` → `versionName=0.3.0-rc.2-1` / `versionCode=201`
2. `tools/verify-engine-upgrade.sh`（或等价脚本）断言从 `0.3.0-rc.1` 改为 `0.3.0-rc.2`；`CHANGELOG.md` 暂留到阶段 5
3. `mobile-ui-version`：源码无改动 → **保持 `1.1.0-253`**（三处同源：`tools/mobile-ui-version.txt`、`package.json`、`EngineManager.kt:8535`）；若阶段 3 改了 client.js 则 +1 并三处同改
4. `sh tools/version.sh` → PASS（app=0.3.0-rc.2-1 vc=201 engine=0.3.0-rc.2）
5. CI `apk.yml` dispatch：mobile-ui 版本闸门 `1.1.0-<数字>` 仍过；`check-apk-assets.py` 20/20

**验收点**：`dsh-system-debug` 产出；真机 `pm install` 后 versionName `0.3.0-rc.2-1` / vc201。

---

## 阶段 3：内置插件与 UI 复核（~0.3 天，改动小）

1. 三个随包插件 `dshReleases` 加 `"0.3.0-rc.2": "compatible"`（`agnes-multimodal`、`android-market`、`third_party/dsh-app-pet`）→ `tools/build-bundled-plugins.sh` 重打 tgz
2. 内置插件真实 import 对 rc.2 **443 个包名**扫描：期望 0 失效（唯一删包 `dsh-cua-bundle` 无引用）
3. `MP_PLUGIN_DESCS` 对 rc.2 包名比对：期望 0 条指向不存在包（`dsh-cua-bundle` 不在表），同 rc.1 保留 4 条历史残留不动
4. **CSS Module 类名审计**：
   - 预期 `wSkVaW`（ui-conversation）与 `hRNjzW`（ui-primitives）**不变**（源码未动）→ ⋯ 菜单四项注入仍工作
   - `ui-plugin-manager` CSS 有删改 → 从 rc.2 产物提取 `hRNjzW`/plugin-manager hash，检查 `mobile-ui` 插件页布局选择器是否仍命中；必要时补 alias/选择器
5. `bundle/android` 复核（session-query-sqlite / plugin-manager 字段）

**验收点**：`check-apk-assets.py` 过；`plugin list` 0 skipping / 0 incompatible；插件页 10 子包 + 3 tgz 显示正常、描述无缺失；⋯ 菜单四项实测仍通过。

---

## 阶段 4：真机回归（~0.5 天）

- 复跑 **rc.1 的 18 项回归**（`docs/plan/upgrade-0.3.0-rc.1-plan.zh.md` 阶段 4 表），逐条留截图/日志
- **rc.2 新增重点**：
  - `#13 内置插件页`：ui-plugin-manager 改版（新 `plugins.item.control`、cardEnd 常渲染、自定义 icon）后的布局/点击
  - `#14 统计药丸` / `#15 浏览器面板`：确认未受 ui-session-panel 折叠逻辑改动影响
  - 会话活动面板折叠（SessionPanel 变更）：折叠预算不再随手动展开变化，观察是否正常
  - CUA：Android 上应无 CUA 入口、引擎不报错；`app.log` 无 cua 激活失败
  - `agent-loop` 旧 `agents` 配置忽略：我们 profile 不应出现相关 warning
- 验收点：18/18 全绿，追加附录 E 记录。

---

## 阶段 5：发版（~0.3 天）

- tag `v0.3.0-rc.2-1`（prerelease，按 I22 走 API 手工建，不 `--clobber` 正式 tag）
- `versionName = 0.3.0-rc.2-1`；资产：release APK + `SHA256SUMS.txt` + rootfs（若切分）+ `manifest.json` + `runtime-chunks.json`
- `CHANGELOG.md` 补 `0.3.0-rc.2-1` 小节；`docs/agents/release-checklist.zh.md` 补「引擎小版本升级」章
- 发布后自检：`tools/check-tag-source.sh`、`gh release view --json isPrerelease,assets`、`sha256sum -c`

---

## 回滚矩阵

| 层 | 回滚动作 | 备注 |
|---|---|---|
| 分支/tag | `pre-0.3.0-rc.2-rollback` → `upgrade/v0.3.0-rc.1`（11ed58f） | rc.1 已 18/18 验收 |
| 引擎 | `tools/engine-version.txt` 回 `0.3.0-rc.1` + 重跑 CI | pins 旧段保留 |
| 补丁 | 回滚 `runtime/patches/*` 与 `pins.json` 到 rc.1 commit | 6 个 diff 可 `git checkout` |
| 壳/插件 | 回滚 `tools/app-version.txt` / `mobile-ui-version` / 插件包 | 无数据格式变更 |

---

## 风险表

| 风险 | 概率 | 表现 | 缓解 |
|---|---|---|---|
| `cua.patch.yml` 的 `!!js` 标签/`cua-runtime` 组在 Linux 仍要激活 → `did not activate` | 中 | 引擎启动失败/救援 | 阶段 1 第 3 条 dump-config+plugin list 硬断言；必要时在 `bundle/android` 或 Kotlin patch 层显式 `disabled` cua 组 |
| `migrateCuaBundle` 误改我们 profile（若残留 `dsh-cua-bundle`） | 低 | `package.json`/`cordis.patch.yml` 被改写 | 先备份哈希、启动后 diff；真改坏从备份恢复 |
| `ui-plugin-manager` CSS hash 变化致 mobile-ui 插件页选择器/样式失配 | 中 | 插件页错位/描述不显示 | 阶段 3.4 类名审计 + #13 真机；必要时补 alias |
| `app-boot` / `llm-deepseek` 源改动致 2 个补丁锚点漂移 | 中 | `make-patches` 需重写 diff、apply 失败 | `make-patches --version 0.3.0-rc.2` 重建；pins 新段 |
| `dsh-cua-windows` 进 rootfs（os:linux）带额外依赖 → 体积/安装 | 低 | 安装慢/体积涨 | 阶段 1 观察 rootfs 大小、npm install 输出 |
| Node/Proot/CA 版本误改 | 低 | 构建失败 | 明确不改 build-runtime 参数 |
| 版本闸门（mobile-ui `1.1.0-<数字>`） | 低 | CI 失败 | 保持 `1.1.0-253`；如改则同源 + 过闸门 |

---

## 工作量

| 阶段 | 预计 | 关键产出 |
|---|---|---|
| 0 前置 | 0.2 天 | 分支/回滚 tag、registry 确认 |
| 1 引擎+补丁 | 0.5 天 | rootfs rc.2、pins 新段、smoke 绿 |
| 2 壳与版本 | 0.3 天 | `0.3.0-rc.2-1 / vc201` |
| 3 插件/UI | 0.3 天 | 兼容表 rc.2、类名审计、资产 20/20 |
| 4 回归 | 0.5 天 | 18/18 |
| 5 发版 | 0.3 天 | prerelease `v0.3.0-rc.2-1` |
| **合计** | **~2.1 天** | 真机为主 |
