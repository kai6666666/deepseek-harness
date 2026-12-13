# koffi 真机探针报告（2026-12-13）

- 目的：验证 0.3.0 把 `koffi@3.1.1` 扩散到 `fs-local` / `session-persistence-jsonl` 后，Android（PRoot + glibc）上到底能不能加载
- 约束：**不改仓库**；只写 `/data/local/tmp` 与 rootfs 的 `/tmp`
- 探针脚本：`/data/local/tmp/kprobe.sh`、`/data/local/tmp/kprobe2.sh`（内部调 `kprobe-node.sh` / `kprobe2-node.sh`），可原样复跑

## 一、环境

```text
设备      com.dsh.android（arm64-v8a / Android 15）
运行时    PRoot rootfs（Ubuntu 24.04.5）
node      v24.22.1
arch      arm64 / platform linux / ABI modules 137 / NAPI 10
glibc     2.39
网络      registry.npmmirror.com → HTTP 200
```

## 二、结果

| # | 探针 | 命令要点 | 结果 |
|---|---|---|---|
| 1 | koffi 默认安装 | `npm i koffi@3.1.1` | **18s 装完（2 包）**，`require('koffi')` = 3.1.1 |
| 2 | koffi 真调用 | `koffi.load('libc.so.6').func('int getpid()')` | **`getpid() = 9106`**（dlopen 与调用链都通） |
| 3 | koffi + `--ignore-scripts`（对齐我们 rootfs 构建） | `npm i koffi@3.1.1 --ignore-scripts` | **4s 装完（2 包）**，`require` 成功，`pid=9952` |
| 4 | 预构建来源 | `find node_modules -name '*.node'` | `@koromix/koffi-linux-arm64/{linux_arm64,musl_arm64}/koffi.node` — glibc 与 musl 双份，**不编译** |
| 5 | `@deepseek-ai/dsh-fs-local@0.3.0-rc.1` | `import()` | **`FSLOCAL_IMPORT_OK keys=LocalFileSystem,default`**；`EAGER_KOFFI=none` |
| 6 | `@deepseek-ai/dsh-session-persistence-jsonl@0.3.0-rc.1` | `import()` | **`JSONL_IMPORT_OK keys=Config,JsonlCompressionSchema,JsonlSessionPersistence,apply,name`**；`EAGER_KOFFI=none` |
| 7 | fs-local 直接 `new`（无 cordis ctx） | `new C({})` | `Cannot read properties of undefined (reading 'provide')` — **属正常**（服务要靠 ctx 注入），非平台问题 |

## 三、结论

1. **koffi 在 Android/PRoot 上可用**：预构建走 `optionalDependencies`（`@koromix/koffi-linux-arm64`），glibc 分支直接命中，`--ignore-scripts` 也照样装得上——我们 `build-runtime.sh:294` 的 `npm install --ignore-scripts` 不会把它弄坏。
2. **fs-local / jsonl 都是懒加载**：`import` 阶段不 require koffi（`EAGER_KOFFI=none`），即使某些路径真的用到 koffi，也已经验证能跑。
3. **`disable-native.yml` 不需要为 koffi 加裁剪**：`subprocess`（node-pty）与 `attachment-local`（sharp）仍按原计划禁用，koffi 这三个包保持启用。
4. 附带确认：ABI 137 / NAPI 10 / glibc 2.39 —— 抬到 node 24.22.3 时 ABI 不变，预构建无需更换。

## 四、边界（这次没测的）

- `sharp`（attachment）与 `node-pty`（subprocess）—— 仍按原计划禁用，本次不验
- `session-persistence-sqlite`（默认不启用；真要启用时按 `sqlite-event-rows` 指南先备份 `.segments/sessions.sqlite*`）
- 完整 0.3.0 引擎启动（要等阶段 1 重建 rootfs 后跑 `--dump-config`）

## 五、复跑

```bash
run-as com.dsh.android sh -c 'timeout 300 sh /data/local/tmp/kprobe.sh'   # 首次：环境 + koffi + fs-local + jsonl
run-as com.dsh.android sh -c 'timeout 300 sh /data/local/tmp/kprobe2.sh'  # 第二次：--ignore-scripts 复验
# 读日志（探针写在 rootfs 里，因为 $FILES 挂载点没覆盖 /data/data 路径）
run-as com.dsh.android cat files/runtime/rootfs/data/data/com.dsh.android/files/cache/kprobe.log
run-as com.dsh.android cat files/runtime/rootfs/data/data/com.dsh.android/files/cache/kprobe2.log
```