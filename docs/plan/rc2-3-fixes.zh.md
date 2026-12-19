# vc203 修复方案与执行记录（2026-12-19）

基线：`fix/devenv-remote` @ `081497c`（vc202 主人口径确认的后续改动）。
目标版本：`0.3.0-rc.2-3 / vc203`，mobile-ui `1.1.0-255`。

## 确认口径
1. 开发环境不加每项卸载按钮，沿用「取消勾选 → 开始配置 → 红色确认」；rustup 与 apt 版并存，rustup 优先。
2. 远程连接扩展（网卡选择/自定义 publicUrl/固定端口显示）本轮不做；只把现有「局域网访问」卡移入「关于」。
3. 诊断包只在点击「上传给开发者」时现场打包并上传；启动/崩溃不再自动打包或自动补传。
4. 有 Shizuku / root / ADB（已配对、已导入或无线端口在线）任一可用时，自动固定端口探测与守护静默跳过；动态重查，手动「切到固定端口」保留。

## 实现
### ② 关于页整合
- 删除独立 `settings.section` 注册 `dsh-android-lan`（order 24）与 `mpRegisterLanAccessSection` 调用。
- 新增 `mpLanAccessCard` 组件，复用关于页 `MP_ABOUT_S` + `mpDs` 样式，渲染在「关于」主页项目卡之后；保留 IP、开关、原生桥 `lanAccessState/lanAccessSetEnabled` 与自动重启逻辑。

### ③ rustup
- `dsh-env.mjs`：`rust.rustup` 去掉 `unsupported:true`；安装参数增加 `--profile minimal`，安装后校验 `$HOME/.cargo/bin/rustup`；`ENV.PATH` 前置 `$HOME/.cargo/bin`。
- `ProotHost` 的 `{GUEST_ENV}` PATH 与 `DirectLaunch` 的 PATH 前置 `$HOME/.cargo/bin`，确保 rustup 工具链优先于 apt `/usr/bin/rustc`。
- 卸载沿用现有流程；`removeItem` 对未纳管的 rustup 也按默认 `$HOME/.rustup`/`$HOME/.cargo` 兜底删除。

### ⑤ 诊断包手动化
- `DshApplication` 删除 `uploadPendingBundles()`（不再启动时 `collectCrashScenes`/`retryPending`）。
- `LogViewerActivity.upload()` 点击时 `DiagnosticBundle.build(..., "manual", ...)`（包内已含日志与崩溃现场），直接 `LogUploader.upload(bundle, "manual")`，不再 `enqueue` 到 `pending/`。
- 运行日志页头不再显示「N 份待上传」；`MainActivity.logSummary` 去掉 pending 字段；设置页日志分节移除待上传行与文案中的自动重试。
- 失败包保留在 `logs/export/`，提示改为可手动重新上传；`LogCommandBridge` 对旧遗留 pending 明确「当前版本不会自动重试」。

### ⑥ 特权时静默固定端口
- 新增 `PrivilegeAvailability.active(context)`：Shizuku/root 走 `ShellPrivilege.status`；ADB 检查 `adbkey`（未撤销）+ `origin=imported/paired` 或 `adbkey.trusted`，或 `adb-wireless-port` 存活端口。
- `WirelessDebugging.ensureTcpPort(..., skipIfPrivileged=true)`：自动自愈与周期守护路径在任一特权可用时直接返回成功，不跑 mDNS、不写失败警告；守护每轮重新检查，权限撤销后自动恢复。
- 设置页手动「切到固定端口」不传 `skipIfPrivileged`，行为保持。

## 验收
- `node --check`（client.js/index.js/dsh-env.mjs）与 `sh tools/version.sh --check`。
- CI 构建 system debug，安装 vc203，验证：关于页出现局域网访问卡；开发环境出现 rustup；启动后不产生新的 pending/export 诊断包；有 ADB 配对/Shizuku/root 时不出现固定端口失败警告。

## 验收记录（2026-12-19，真机 vc203）
- CI run `50451497433` success；artifact `dsh-system-debug`（17294987336），APK 215,153,402 B；`check-apk-assets.py` 20/20。
- 安装 `0.3.0-rc.2-3 / vc203`（mobile-ui 1.1.0-255）覆盖成功。
- ② 关于页：设置返回横滑后仅保留「开发环境 / 运行日志与诊断 / 关于」三个插件页签；「关于」主页项目卡下方出现「局域网访问」卡片，显示 IP 与开关，无独立 order 24 分节；测试后开关已恢复关闭。
- ③ rustup：开发环境 Rust 组显示 `rustup 工具链` 可勾选（不再 unsupported）；真机安装成功，`rustup 1.29.4`，状态 `2/2`；首次发现 `/usr/tmp` 不存在（curl 23），修复为 `/tmp/rustup-init.sh` 后重跑成功，`env-state.json` 记录 `.rustup`/`.cargo` 两目录；卸载沿原勾选流程。
- ⑤ 诊断包：启动后 `files/logs/pending/`、`export/` 均为空且无 `Upload/补传` 日志；点击「上传给开发者」现场生成 `diagnostic-...zip` 到 `export/`，设备当前网络连不上上传端点，toast 提示失败并保留本地，`pending/` 仍为空；随后冷启动，export 文件原样保留、无自动重试；运行日志页头不再显示「待上传」。
- ⑥ 固定端口：本机 Shizuku `manager=true binder=true granted=true`；启动日志出现 `特权通道自愈：已有可用特权通道（shizuku），跳过固定端口探测`，启动/重启后无新的 `固定端口未就绪` / `第 N 次未发现` / `守护第 N 次` 记录（旧记录停在修复前 13:41）。
