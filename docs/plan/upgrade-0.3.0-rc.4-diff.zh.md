# 0.3.0-rc.2 → 0.3.0-rc.4 对比（Android 升级输入）

- 对比来源：GitHub 上游 tag `dsh-v0.3.0-rc.2` → `dsh-v0.3.0-rc.4` 的 compare diff（702 个文件、40 个新文件、**0 个删除文件**）＋ rc.4 源码树 `deepseek-harness-dsh-v0.3.0-rc.4` ＋ npm 元数据 / 依赖树实测。
- 当前基线：engine `0.3.0-rc.2`，app `0.3.0-rc.2-4 / vc204`，mobile-ui `1.1.0-256`。

## 1. 版本与发布说明

| 版本 | 发布说明（中文） | Android 影响 |
|---|---|---|
| **0.3.0-rc.3** | 默认启用自动电脑操作（CUA）插件，并优化智能体/用户引导提醒；CUA 投屏预览增加虚拟指针（显示移动轨迹/点击位置）；修复聊天模式在启用插件时带入非预期工具；修复 macOS/Windows CUA 若干问题 | CUA 仍被 `packages/bundle/web-app/cua.patch.yml` 的 `process.platform !== 'darwin' && process.platform !== 'win32'` 禁用；**聊天模式工具收窄有 Android 影响** |
| **0.3.0-rc.4** | Bash 工具参数兼容性：执行时支持省略 `description` 直接运行命令 | 有影响（Bash 调用/回放与终端卡片展示） |

## 2. 依赖与包清单

| 项 | rc.2 | rc.4 | 结论 |
|---|---|---|---|
| `@deepseek-ai/dsh` 根依赖数 | 98 | 98 | 不变 |
| Node engines | `^24.22.3 \|\| >=26.13.1` | 同左 | 不变，无需换 Node |
| npm 依赖树中的 `@deepseek-ai/*` 包 | 389（设备 rc.2 实测） | 398（rc.4 lock 实测） | **+9，全部是可选非 Android 平台包**：`dsh-cua-macos`、`libreoffice-kit-darwin-arm64/darwin-x64/linux-x64-glibc/win32-arm64/win32-x64`、`node-addon-system-darwin-arm64/darwin-x64/linux-x64` |
| 被删除的包 | — | **0** | 无删除 |
| 源码树新增的其它包（IM/桌面/浏览器/SSH/LSP/实验插件等） | — | 约 86 个源码包 | 非 `@deepseek-ai/dsh` 默认依赖，不进 Android 核心运行时；按需从插件市场安装 |
| 补丁目标包源码 | — | `dsh-llm-deepseek`、`dsh-llm-pi-ai`、`dsh-llm`、`dsh-attachment-local`、`dsh-app-boot`、`dsh-client-ui-conversation` 均只有 `package.json` 版本号变化 | 6 个 runtime 补丁的 JS 文件内容未变，仍须按 rc.4 重跑预检并写 rc.4 pin |

## 3. 代码层面的更新

### 3.1 核心/Android 相关

1. **聊天模式工具白名单（功能收窄）**
   - `packages/bundle/web-app/presets/chat.patch.yml`、`packages/bundle/sdk-preset/presets/chat.patch.yml` 新增：
     - `tool-registry-native`：`allow: [web_search, web_fetch]`
     - `optional-working-directory-context`：`required: false`
   - `dsh-tool-registry-native` 新增可选 `Config.allow`；省略时行为不变，配置后只暴露/执行允许的工具。
   - `dsh-working-directory-context` 新增 `required` 配置；Chat 预设不再注入 `Current working directory` 上下文，但目录校验仍由 Host 执行。
   - **结果**：Chat 模式只保留 `web_search` / `web_fetch`；启用 CUA、Forge、工作树等插件后，聊天模式不再获得它们的工具；调用被排除工具返回 `UNKNOWN_TOOL`。Standard / PTC 预设不受影响。

2. **阻塞问题/审批超时**
   - `packages/interaction/user-questions` 新增 `question-deadline.ts`：Host 为阻塞请求单独计时，超时后拒绝迟到回答，并提供所有者可见的 `watchTimeout` / `holdTimeout`。
   - `client/ui-user-questions` 增加 `autoReject` 倒计时（指针移动/聚焦/按键可 hold）；`client/ui-approval` 增加拒绝按钮倒计时；`experimental/liveshare` 端点分类补两个 owner-only API。
   - 前台可编辑问题的既有计数/接手机制保留；主要是 CUA 审批等阻塞流程的行为补强。

3. **Bash 工具兼容性**
   - `packages/shell/tool-bash/src/index.ts`：执行参数里 `description` 改为可选（空字符串仍拒绝；模型 schema 仍保留 `description` 为 required）；终端卡片 `ui-tool` 支持无 description 调用。
   - `validateCommandArgs`、`presentBashCall`、`defineTool` 参数与回放链路同步调整。

4. **目录上下文插件**
   - `dsh-working-directory-context` 支持 scoped `required: false`；非 chat 预设默认仍 required=true。
   - `dsh-working-directory` 仅注释/doc 调整。

### 3.2 CUA / 桌面端（Android 继续禁用）

- `ui-cua.enabled` 默认值改为 true（macOS/Windows）；`offerSkill` 默认 true（原生提供方默认注册内置 `computer-use` skill，同层会覆盖同名用户/自定义 skill，项目内同名 skill 仍优先）。
- 新增首用提示、应用授权体验优化、投屏特效/虚拟指针（`cua-animations`、`app-cast`）、macOS `CursorSharing`、Windows 按住输入释放修复、UWP/窗口截图修复等。
- **Android**：`packages/bundle/web-app/cua.patch.yml` 未改，`ui-cua` 仍带平台 disabled 表达式，`cua-runtime` 组保留但不会在 Linux/Android 激活 `dsh-computer-use`；Android 不需要跟进 CUA 默认开启。

## 4. 删除/收窄的功能清单

| 类型 | 内容 | 范围 |
|---|---|---|
| 功能收窄（删除工具暴露） | Chat 模式不再暴露 `web_search`/`web_fetch` 以外的插件工具；不再注入 `Current working directory` 上下文 | Web / SDK Chat 预设；Android 若用聊天模式同样生效；Standard/PTC 不受影响 |
| 行为覆盖（桌面） | 内置 `computer-use` skill 默认开启后，同注册层同名用户 skill 会被内置项覆盖；可设 `offerSkill: false` 关闭 | 仅 macOS/Windows 原生 CUA；Android 禁用，无影响 |
| 明确的包/文件删除 | **无**：上游 compare diff 删除文件 0 个；rc.2→rc.4 实际 npm 依赖树没有删除任何 `@deepseek-ai/*` 包；CUA 的 `dsh-cua-bundle` 早在 rc.2 已删除 | 全平台 |

## 5. 对当前 Android 工程的影响判断

- `mobile-ui` 当前 `1.1.0-256` 可继续沿用；上游改动集中在 `ui-approval` / `ui-user-questions` / `ui-tool` 和 CUA 桌面包，需真机看 CSS Module 桥接与终端卡片显示；如有样式兼容缺口再 bump `1.1.0-257`。
- 三个随包插件（market / agnes / app-pet）需补 `0.3.0-rc.4: compatible`；因 `BundledPlugins.kt` 只在 `entry.version > prev.version` 时重装，必须同时抬版本并重打 tgz：目标建议 `market 1.0.1→1.0.2`、`agnes 1.0.1→1.0.2`、`app-pet 1.0.4→1.0.5`。
- `tools/verify-engine-upgrade.sh` 硬编码引擎断言 `0.3.0-rc.2`，`version.sh --check` 会读它；升级时必须同步改为 `0.3.0-rc.4`。
- 现有 Android 自定义修复（vc203/vc204：关于页网络配置、rustup、诊断包手动上传、特权静默固定端口）在 APK 壳/资产层，不随引擎包版本覆盖；升级后需回归。
