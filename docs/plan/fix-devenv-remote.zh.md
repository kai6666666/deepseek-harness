# 修复方案：开发环境状态/Java 安装/远程连接局域网访问（2026-12-17）

> 状态：最终确认版，开始执行。基线分支 `upgrade/v0.3.0-rc.2`（25bb00b），新分支 `fix/devenv-remote`。

## 1. 开发环境「无法获取状态」

### 根因
- `mobile-ui .../index.js` 的 `devEnvStatus()` 20s 强杀子进程；`client.js` 又只有 10s AbortController。
- `dsh-env.mjs statusData()` 每次 `du -sk /usr`（真机 30s）；超时 → `resolve(null)` → UI 显示未知；
- `BootTimingPreload` 把 `[boot-timing] skip...` 写进 stderr 污染逻辑日志。

### 最终做法
1. `dsh-env.mjs` 增加 `size` 子命令，输出 `{totalMb, freeMb, at}`；缓存 `devenv/size-cache.json`（tmp+rename 原子写，10min TTL）；`statusData()` 的 `totalMb` 只读缓存，`sizeOf()` 的 `dirs` 只读缓存，不再做 `du`。
2. 安装/卸载/reset 的 `runTasks()` 结束时 `clearSizeCache()`；`printStatus()` 重新计算并写缓存。
3. 插件 `lib/index.js`：`/api/dsh-android/devenv` 只返回快速状态；新增 `/api/dsh-android/devenv/size` 路由，独立 spawn `dsh-env.mjs size --json`，超时 90s，失败显式记录；`status` 超时 30s。超时杀进程组（detached + kill(-pid)）。
4. `client.js`：状态请求与 size 请求分离，各自超时（状态 30s，size 90s）；占用显示缓存值或「计算中…」；`catch` 保留 `mpDevSnapshot`，只展示错误条；错误文案同步更新。
5. `BootTimingPreload` 的非引擎 skip 输出静音（CJS/ESM）。
6. 验证：真机首次状态秒开；`size` 后台完成后占用更新；重启复用缓存。

## 2. Java / Gradle 安装失败

### 根因
- `build-runtime.sh` prune 删除 `/usr/share/man`、`/usr/share/doc`、`/usr/share/info`；openjdk postinst 的 `update-alternatives` 要建 `/usr/share/man/man1/java.1.gz` → 失败，4 个 openjdk 包留 unpacked/half-configured。
- `dpkgSnapshot()` 不区分状态，修复后 `added` diff 为空 → 状态里 `pkgs=[]` → 以后卸载不掉。

### 最终做法
1. `build-runtime.sh` prune 后 `mkdir -p` 恢复 `/usr/share/man/man1..8`、`/usr/share/doc`、`/usr/share/info`；`dsh-env.mjs` 的 `ensureManDirs()` 每次运行先补目录。
2. `dpkgSnapshot()` 用 `${db:Status-Status}` 只收集 `installed` 的包；`installApt()` 成功后 `pkgs = unique(item.pkgs + 新增依赖)` 且都存在于 after。
3. `installApt()` 失败且输出含 `dpkg / not fully installed / unmet dependencies / dependency problems` 时，依次 `dpkg --configure -a` → `apt-get -f install -y` → 重试 `apt-get install` 一次。
4. Gradle 保持 apt（先 Java）；`installGradle` 仍为未启用 custom 代码；Rust/Go 用 `adopt` 纳管。
5. 当前设备恢复：`mkdir -p /usr/share/man/man1 /usr/share/man/man8 && dpkg --configure -a && apt-get -f install -y`。

## 3. 远程连接「当前地址无法用于跨设备登录」

### 根因
- App 启动 DSH 固定绑定 `127.0.0.1`（manifest launch template + ProotHost `{PORT}=0`）；
- 上游 `remote-connection` 明确把 loopback 判为 `unreachable-host`，隐藏二维码卡片；
- 旧的 `EngineManager.buildEngineArgs`/`URL_PATTERN` 已不在实际启动链上；token 解析在 `ProotHost.drain()` 使用 `manifest.tokenRegex`（写死 127）；
- 直接把 WebView 绑 LAN IP 会让 `http://192.168.x.x` 变成非安全上下文（clipboard/crypto.subtle 不可用），且破坏本机 127 的所有逻辑。

### 最终做法：本机回环 + 局域网 TCP 转发 + publicUrl/trustedHost
```text
手机 WebView → http://127.0.0.1:P/?token=...（保持安全源）
DSH 引擎 → --host 127.0.0.1 --port P --public-url http://LAN_IP:F/ --trusted-host LAN_IP
LAN 设备 → http://LAN_IP:F → Kotlin LanForwarder → 127.0.0.1:P
```
1. 新增 `LanAccess.kt`：SharedPreferences 保存开关；枚举可用局域网 IPv4（过滤 loopback/link-local/zone）；提供空闲端口 P/F；`RemoteLanConfig(ip, localPort, forwardPort)`；`LanForwarder` 原始 TCP 双向转发（含 WebSocket），随 ProotHost 生命周期启停。
2. `ProotHost` 增加可选 `remoteLan`：仅主 web 实例传入；`probeBoot`/rescue/诊断保持 null（loopback）。主启动 `{PORT}` 填 P；`ProotLaunch.template` 在 `--no-open` 前注入 `--public-url http://LAN_IP:F/ --trusted-host LAN_IP`；remote 时禁用 DirectLaunch。
3. `ProotHost.drain()`：manifest.tokenRegex 匹配失败时用通用 regex `^dsh web: (https?://[^/\s]+/)\?token=([A-Za-z0-9_-]+)`；remote 时把本机 `tokenUrl` 重写为 `http://127.0.0.1:P/?token=...`，health/WebView 保持 127。
4. `BootTimingPreload.kt` TOKEN_RE 放宽；`build-runtime.sh` manifest tokenLine regex 更新为通用。
5. 设置页新增「局域网访问」分节：`PageBridge.lanAccessState()/lanAccessSetEnabled()`（system + gecko 白名单同步）；切换后 `EngineManager.requestRestart()`；无局域网 IP 时拒绝开启。
6. 公网/VPN 场景保持同一 `--public-url`/`--trusted-host` 机制，前置 HTTPS 反代/隧道。

## 4. 改动文件
- `mobile-ui-plugin/dsh-android-mobile/lib/index.js`、`lib/client.js`、`package.json`
- `tools/mobile-ui-version.txt`、`tools/app-version.txt`、`CHANGELOG.md`（新测试版本）
- `app/src/main/assets/dsh-env.mjs`、`tools/runtime/build-runtime.sh`
- `app/src/main/java/com/dsh/android/runtime/LanAccess.kt`（新）
- `app/src/main/java/com/dsh/android/runtime/ProotHost.kt`、`ProotLaunch.kt`、`BootTimingPreload.kt`
- `app/src/main/java/com/dsh/android/EngineManager.kt`、`MainActivity.kt`、`web/PageBridge.kt`
- `app/src/system/java/.../SystemWebHost.kt`、`app/src/gecko/java/.../GeckoWebHost.kt`、`app/src/gecko/assets/dsh-bridge/content.js`
