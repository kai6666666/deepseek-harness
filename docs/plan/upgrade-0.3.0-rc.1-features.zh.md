# 功能增删清单：0.2.2-rc.5 → 0.3.0-rc.1（已用代码核对）

- 核对方式：npm `@deepseek-ai/dsh@{0.2.2-rc.5,0.3.0-rc.1}` 的 `dependencies` 逐项比对 + 源码树 `package.json` 名称扫描 + 本仓库插件代码 grep
- 结论口径：**「默认依赖」= 装 `dsh` 就带；「可选包」= 在源码树里但不进默认依赖**

## 一、新增进默认依赖（装了就有的能力）

| 功能 | 包 | rc.5 → 0.3.0 |
|---|---|---|
| 朗读（TTS 前端 + 朗读 bundle） | `dsh-read-aloud-bundle` | 无 → **有** |
| 会话时间线视图 | `dsh-timeline` | 无 → **有** |
| 会话自动恢复 | `dsh-session-auto-resume` | 无 → **有** |
| SQLite 会话后端 | `dsh-session-persistence-sqlite` | 无 → **有** |
| 电脑操作（CUA）MCP 桥 | `dsh-cua-mcp` | 无 → **有** |
| 连接器客户端 UI | `dsh-client-ui-connectors` | 无 → **有** |
| 执行主机客户端 UI | `dsh-client-ui-exec-host` | 无 → **有** |
| Office 帧转发 | `dsh-office-frame-forwarding-bundle` | 无 → **有** |
| SDK 预设 | `dsh-sdk-preset` | 无 → **有** |
| 时间上下文提醒 | `dsh-latest-reminder` | 无 → **有** |

## 二、新增但**不进**默认依赖（装了/勾了才有）

| 功能 | 包 | 说明 |
|---|---|---|
| 飞书 / 钉钉 / 企微 / Notion / Linear / 腾讯文档 / 腾讯会议 / upstream-skills | `dsh-feishu`、`dsh-dingtalk`、`dsh-wecom`、`dsh-notion`、`dsh-linear`、`dsh-tencent-docs`、`dsh-tencent-meeting`、`dsh-upstream-skills` | 源码树新增，**默认依赖里没有** ⇒ Android 不装不载 |
| IM 全家桶 | `dsh-im`、`dsh-im-bundle`、`dsh-im-connector`、`-lark`、`-qq`、`dsh-im-session-commands`、`dsh-im-telegram-store`、`cordis-plugin-im-adapter-*` | 同上 |
| 语音转写/合成后端 | `dsh-text-to-speech`、`dsh-text-to-speech-deepseek`、`dsh-speech-to-text-deepseek` | 后端包，默认不装 |
| 侧边私聊 | `dsh-client-ui-sidechat` | 可选 UI |
| 桌面发布 | `apps/desktop-publisher`（非 npm 包） | 桌面链，Android 无关 |

## 三、退出默认依赖 / 下线

| 项 | 真实情况（核对后） |
|---|---|
| `dsh-deepseek-chat-import` | 包**仍在** `packages/account/deepseek-chat-import`，但**从默认依赖移除**，且 bundle retired（`v0.2.3-alpha.4/deepseek-chat-import-bundle-retired`）⇒ 默认不再提供“导入旧聊天记录” |
| `dsh-personalized-recommendations` | **从默认依赖移除**（官方依据：默认依赖 diff） |
| `dsh-client-ui-rewind` / `ctx.rewind` / 撤回按钮 | **真删除**（`v0.3.0-alpha.1/client-ui-rewind-removed`），源码树已无残留 |
| `conversation.session.panel.indicator` 插槽 | **真删除**（`v0.2.3-alpha.3/session-panel-indicator-removed`），替代是 `sessionActivities.registerSource` + `conversation.session.panel.activity.icon` |

**更正**：`creation-recommendations` / `plugin-recommendations` 及其 `client-ui-*` 壳**不是删除，是搬家** —— 从 `packages/experimental/` 移到 `packages/extensions/` 与 `packages/client/`，名字保留、默认依赖里从来没有它们。

## 四、改名 / 拆分（功能没消失）

| 旧 | 新 | 依据 |
|---|---|---|
| `dsh-tool-executor-native/-ptc` | `dsh-tool-registry-native/-ptc` | `v0.2.3-alpha.2/tool-registry-roots` |
| `dsh-tool-office`（`office_*`） | `dsh-tool-document`（`document_*`） | `office-tools-renamed-document` |
| `dsh-environment*` | `dsh-exec-host*`；线协议 `{1,0}` | `exec-host-rename`、`environment-protocol-1` |
| `dsh-credentials/deepseek-account` | 拆 `dsh-deepseek-auth` + `dsh-deepseek-account` | 源码树路径变更 |
| `dsh-session/tool-working-directory` | `dsh-working-directory-context` | `working-directory-context-plugin` |
| `dsh-session`（插件） | 拆 `dsh-session-store`（服务）+ `dsh-session-data`（数据层）+ `dsh-session-data-persisted` | `session-store-package`、`session-data-package` |
| `dsh-client-ui-settings-plugin-inventory` + `ui-settings-plugins` | 并入设置分组 slot 体系 | `general-settings-group-slots` |

## 五、行为变化（升级会撞，但不是“功能”）

`engines.node ^24.22.3`、`apply_patch` 默认跟随 `edit`、bundle 行改加载 bundle 自己声明的包、SQLite schema v1→v3 单向、React 18.3→19.3、会话格式 v0→v4 迁移链。

## 六、对我们 Android 侧的净结论（代码核对）

| 之前的判断 | 核对结果 | 修正 |
|---|---|---|
| 统计药丸依赖 `session.panel.indicator`，升级必坏 | `mobile-ui-plugin/**` 里 **0 处**引用该插槽，也 **0 处** `sessionActivities`；药丸是对官方 `DialogPill` 做 DOM 级接管 | 风险从「必改代码」降为「**运行时回归项**」：官方 DOM 类名若变才需要改 |
| mobile-ui 需要“对 React19 重编” | 10 个子包全是**手写 JS**（14 个 `.js`、0 个 `.tsx`），`require('react')` 只出现在 try/catch 的可选设置分节 | **不需要重编**；`build-plugin-assets.sh` 只是打包 zip |
| 插件页描述表 9 条失效 | 已确认：`dsh-agent-presets` 等 9 个名字在 0.3.0 包名集合里**不存在**，且只出现在描述表 | 保留判断，按计划刷新 |
