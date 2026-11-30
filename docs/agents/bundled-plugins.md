# 随包插件（market / Agnes 多模态 / app-pet）

本文对应 0.2.2-rc.5（vc148 基线）。目标只有一个：APK 离线自带三个插件，
首次启动用 **官方插件链** 装进 `profiles/web`，之后完全由「设置 → 插件」管理。

## 1. 资产与打包

```text
app/src/main/assets/bundled-plugins/
  manifest.json
  dsh-android-market-1.0.0.tgz
  dsh-agnes-multimodal-1.0.0.tgz
  dsh-app-pet-1.0.3.tgz
```

生成：`bash tools/build-bundled-plugins.sh`（CI 在 Gradle 前执行）。

硬约束：

- tgz 顶层必须是 `package/`，pnpm 才按 npm tarball 识别；
- 每个 tgz 必须含 `package/package.json` 与 `package/lib/index.js`；
- `manifest.json` 记录 `name/version/file/sha256/default/license`；
- tar entry 与 gzip 头都固定时间（`mtime=0`、`filename=""`），同内容两次打包
  sha256 必须一致；`apk.yml` 有一条两次打包后逐字节 `cmp` 的门禁。

> 注意：`app/src/main/assets/*` 被 `.gitignore` 忽略，tgz/manifest 不入库，
> 必须由 CI 现场打包；只提交源码目录不会把 tgz 带进 APK。

## 2. 启动时序

`EngineManager` 在 `ensureRescueProfile()` 之后、`preflight()` 之前执行：

```text
new ProotHost(...)
  try
    BundledPlugins.provision(context, dshHome, host)
  finally
    host.stop()
    BundledPlugins.cleanupLegacy(dshHome)
```

为什么必须在 preflight 前：全新设备上 `profiles/web` 还不存在，
`dsh plugin --profile web add file:<tgz>` 本身会创建 profile。

`provision()` 的步骤：

1. 读 APK 内 `manifest.json`，校验条目字段；
2. 把 tgz 展开到 `$DSH_HOME/bundled-plugins/`，按 sha256 判断是否需要重写；
3. 读 `$DSH_HOME/bundled-plugins-state.json`；
4. 逐个插件决定 install / upgrade / adopt / tombstone；
5. 有任何状态变化就原子写回状态文件。

安装命令（guest 侧）：

```bash
dsh plugin --profile web add file:/data/data/com.dsh.android/files/home/.dsh/bundled-plugins/<name>.tgz
```

## 3. pnpm store 路径坑（必读）

`context.filesDir.absolutePath` 在真机给 `/data/user/0/<pkg>/files`，
而 profile 的 pnpm store 建在 `/data/data/<pkg>/files/...`。pnpm 按字符串比较
store 路径，不一致直接 `ERR_PNPM_UNEXPECTED_STORE`，三个插件全装不上。

所以 `BundledPlugins.install()` 的所有 guest 环境变量统一用别名：

```text
HOME=/data/data/<pkg>/files/home
DSH_HOME=/data/data/<pkg>/files/home/.dsh
DSH_USER_HOME=/data/data/<pkg>/files/home
DSH_FILES=/data/data/<pkg>/files
TMPDIR=/data/data/<pkg>/files/runtime/rootfs/tmp
```

不要改回 `filesDir`，也不要把 tgz 放到 `files/bundled-plugins`
（install 从 `$DSH_HOME/bundled-plugins` 读）。

## 4. 状态机

状态文件：`$DSH_HOME/bundled-plugins-state.json`

```json
{
  "initialized": true,
  "installed": {
    "dsh-android-market": { "version": "1.0.0", "bundled": true }
  },
  "removed": ["dsh-app-pet"]
}
```

| 现场 | 判定 | 动作 |
| --- | --- | --- |
| 依赖存在、无状态 | 旧设备已有插件 | adopt 为 `bundled:false`，不覆盖版本 |
| 依赖存在、`bundled:true`、版本相同 | 正常 | 不动 |
| 依赖存在、`bundled:true`、随包版本更高 | 随包升级 | install，成功后记 `bundled:true` |
| 依赖存在、版本被改过 | 用户接管 | 记 `bundled:false`，以后不再覆盖 |
| 依赖存在、`bundled:true`、node_modules 缺失 | 文件损坏 | 按随包版本修复 |
| 依赖消失、有状态 | 用户卸载 | 写 `removed` 墓碑，永不再装 |
| 依赖消失、无状态、有墓碑 | 已卸载 | 跳过 |
| 依赖消失、无状态、无墓碑 | 首次 / App 升级新增默认插件 | install |

补充规则：

- 用户手动重装带墓碑的插件后，清除墓碑并转 `user-managed`，本次不再走随包升级；
- 用户关闭插件（官方开关）只写 disabled，依赖还在，本类不干预；
- `initialized` 记录本轮是否全部成功；失败项没有 `installed` 记录，下次启动继续重试；
- 状态文件有任何变化就写盘，某一项失败不会丢掉其他项的成功记录；
- 状态写入用 `.tmp` + rename，避免断电留下半个 JSON。

## 5. 安装成功的判据

`pnpm` / `dsh plugin` 返回 0 不算成功。`install()` 会回读：

```text
profiles/web/package.json 的 dependencies 含该包
profiles/web/node_modules/<name>/package.json 的 name/version 与 manifest 一致
```

任何一项不符都返回 `false`，下个启动重试，不会写成 `bundled:true`。

诊断日志：`$DSH_HOME/bundled-plugins-install.log`

每条包含 `start cmd`、`rc`、输出前 2000 字、`verify dep/name/version` 或 `timeout`。

## 6. 验收命令

真机（app 已安装、root/run-as 可用）：

```bash
# 1) 看状态
run-as com.dsh.android sh -c 'cat files/home/.dsh/bundled-plugins-state.json'

# 2) 看三个依赖
run-as com.dsh.android sh -c 'grep -n "dsh-android-market\|dsh-agnes\|dsh-app-pet" files/home/.dsh/profiles/web/package.json'

# 3) 看官方插件页（手动）
#    设置 → 插件 → 已安装；三项都应有开关与卸载

# 4) 卸载不复活
run-as com.dsh.android sh -c 'dsh plugin --profile web remove dsh-agnes-multimodal'
# 重启 App 后再看状态：removed 应包含它，node_modules 不应出现
```

全新设备/全新 profile 验收：把 `profiles/web` 改名备份，删状态文件，重启；
日志应出现三条 `rc=0`，状态里三个 `bundled:true`，引擎正常就绪。

## 7. 已知边界

- `dsh-app-pet` 的 webm 资产约 11 MB，是 APK 体积的主要增量；
- 三个包的 `dsh.compatibility.dshReleases` 必须包含当前引擎 `0.2.2-rc.5`，
  否则官方插件管理器会判不兼容；
- 旧版市场遗留的依赖可能仍指向 `files/bundled-plugins/...`（`/data/user/0` 别名），
  状态会记为 `bundled:false`；这不影响运行，重新卸载安装即切到新路径；
- `cleanupLegacy()` 只删旧解压目录与两份 overlay，不动 `ag-multimodal.json` 号池。
