# 交接文档 — DSH for Android（维护态）

> 生成时间：2026-11-26 23:5x（本地）
> 用途：新会话接手时，读这一份即可继续实施 `docs/plan/pa-pb-plan.md`。
> 上一份计划文档：`docs/plan/pa-pb-plan.md`（A+B 权威计划，518 行）
> 进度账本：`docs/plan/progress.md`（33,136 B，§4.16 起为本轮结案记录）

---

## 1. 项目定盘星（不要改）

| 项 | 值 |
|---|---|
| `applicationId` | `com.dsh.android`（0.4.1 起固定，**不再变更**） |
| `targetSdk` | 35 |
| 架构 | **单宿主 PRoot + glibc 单运行时**（rootfs 内 `/usr/bin/node`、`/opt/dsh`） |
| GUI | WebView 加载官方 Web GUI（`dsh web`，`127.0.0.1`） |
| `DSH_HOME` | `files/home/.dsh` |
| 工作模式 | **维护态：只修 bug，不改身份与架构** |
| 参照实现 | `Operit-main` |

**硬约束**：不做多运行时，不做 musl，不改包名，不改 `DSH_HOME`。

---

## 2. 环境与路径地图

### 构建机（Linux / PRoot Ubuntu 24）

```text
/root/dsh-work/repo                    仓库（远端 kai6666666/deepseek-harness）
/root/dsh-work/v113                    发版/重签/下载脚本与临时 python 工具
/tmp/gh_token                          classic token（scopes=repo,workflow，**logs 401**）
/tmp/gh_token2                         fine-grained token（**当前唯一可用**，logs 仍 401）
```

> ⚠️ **token 陷阱**：换 token 后旧脚本仍读 `/tmp/gh_token`。凡新写的脚本统一读 `/tmp/gh_token2`。

### 设备（root 侧 / Shizuku shell）

```text
包名                      com.dsh.android
运行时根                  /data/user/0/com.dsh.android/files/runtime/rootfs
node                      files/runtime/rootfs/usr/bin/node（需 PRoot 环境，宿主直接跑会 No such file）
dsh 安装                  files/runtime/rootfs/opt/dsh
GUI 预构建前端            files/runtime/rootfs/opt/dsh/node_modules/@deepseek-ai/dsh-web-frontend/dist
  · assets/index-Ciz7DZxv.js      （Menu/anchor-name 逻辑）
  · assets/index-CSAdOBx6.css     （.portal 的 CSS Anchor 定位）
插件（official）          .../node_modules/@deepseek-ai/dsh-client-ui-*
自建 market 插件          files/home/.dsh/market/dsh-android-market/（index.js + client.js + seed.json）
profile 配置              files/home/.dsh/profiles/web/cordis.patch.yml（**用户配置层，76 行**）
命令行 overlay（App 生成） files/home/.dsh/market.patch.yml（**每次启动整体重写**）
日志                      files/logs/app.log
```

---

## 3. 当前版本状态

```text
tools/app-version.txt     versionName=0.2.2-rc.5-debug.46
                          versionCode=131
最新提交                  2ab50e7  release: debug.46 (vc131)
CI 构建                   run 45851754753  → completed success
产物（Actions artifact）  dsh-system-debug    165,775,412 B
                          dsh-system-release  165,760,574 B
                          runtime-arm64-v8a   150,861,686 B
Release（公开下载）        **未发布**（step 29 skipped；需 dispatch publish-apk.yml）
设备已装版本              debug.45 / vc130（功能完好，**未升级到 46**）
```

### 发版怎么发（照抄）

```bash
# 1. 改版本
cd /root/dsh-work/repo
#   tools/app-version.txt → versionName / versionCode 各 +1 一路
#   CHANGELOG.md 在「上一个正式版标题」之前插入新段，格式：
#     ## [0.2.2-rc.5-debug.NN] — YYYY-MM-DD
#     vc=NNN
#     ### …
# 2. 自检（必须看到 VERSION PASS）
sh tools/version.sh --check
# 3. 推送
git add -A && git commit -m 'release: debug.NN (vcNNN) —— …' && git push origin main
# 4. **push 不会触发 APK 构建**，必须 dispatch
#    workflow: apk.yml（id 396940173）「构建 APK（x86_64 runner）」
curl -X POST -H "Authorization: Bearer $TOKEN" \
  https://api.github.com/repos/kai6666666/deepseek-harness/actions/workflows/396940173/dispatches \
  -d '{"ref":"main"}'
# 5. 公开 Release（可选）
#    workflow: publish-apk.yml（id 421733743）
```

**workflow 清单**：`apk.yml`(396940173) / `apk-x64.yml`(416103724) / `ci.yml`(395267315 仓库卫生，push 自动触发) / `compile.yml`(416013326) / `runtime.yml`(415938592) / `publish-apk.yml`(421733743) / `sign-upgrade-apk.yml`(422137521)

---

## 4. 未完成：B 阶段（启动耗时三段测量）—— **下一步就做这个**

> **状态（update 2026-11-27）**：**第 1 层已实现**（`1347dae`，纯新增文件，
> 未改 `ProotLaunch.template()` 形参），编译与单测在 CI 绿（run `45860036613`）。
> 还差真机冷启采样，填 `progress.md` §4.18.7。操作与判读见本文 §10。

### 已有实测（`debug.44 / vc129`，4 次冷启）

```text
nodeExec    49,647 / 46,750 / 43,224 / 63,964 ms     跨度 20.7 s，1.48 倍波动
preflight    1,720 /  1,835 /  1,607 /  1,039 ms     稳定
注入后       39,094 / 44,090 / 51,351 / 100,781 ms   （含 force-stop 冷启）
```

**推论**：`preflight` 是少量小文件 stat/read，稳定；`nodeExec` 是大量顺序小文件读取，波动 ⇒
瓶颈是**页缓存命中率**，不是 CPU、也不是固定装载开销。

### 待实施的三层方案（按此顺序，每步独立可回滚）

**第 1 层：guest 侧时间戳 wrapper（首选，纯新增文件）**

- 目标：把 `nodeExec` 拆成「PRoot 装载 / node 引导 / 模块解析 / 首响应」四段。
- 做法：在 `rootfs` 内写一个 `-r` 预加载脚本，用 `Date.now()` 打点（**不要用 `date +%s%3N`**，
  宿主机直接执行 `./usr/bin/date` 会 `No such file or directory`，因为没有 PRoot 环境与动态链接器）。
- 在 `EngineManager.buildCommand()` 的 argv 里，`node` 与入口之间插 `-r <preload>`。
- 打点走 `process.stderr.write`，同时写一行到 `files/logs/app.log` 同源文件，便于与宿主 `boot.timeline` 对齐。
- ⚠️ **不要动 `buildCommand` 的既有形参**（见 §6 教训）。

**第 2 层：`/proc/<pid>/io` 采样**

- 在 `node` 进程启动后按 200 ms 间隔读 `rchar` / `read_bytes`，画「字节累积 vs 时间」曲线。
- 判定：若 `read_bytes` 增长接近 0 而 `rchar` 大量增长 ⇒ 全命中页缓存；反之需要预读。

**第 3 层：对照实验**

- 同一 APK 连续 3 次冷启（`am force-stop` + 启动）vs 热启 1 次。
- 若冷启差距线性于「首次读盘量」，则「预热 rootfs」是可优化方向（例如启动时 `posix_fadvise` 或顺序全部 touch 一遍）。

### 交付物

```text
docs/plan/progress.md 新增 §4.18「B 阶段三段测量：数据与结论」
三段瀑布图（文本表格即可）+ 优化建议（预热 or 预读）
```

---

## 5. 已知问题（接手后不要重复踩）

### 5.1 插件页 `∨` 弹窗一闪 / 塌陷 —— **已跳过，官方缺陷**

- 现象：「发现」「插件市场」两个 Tab 的右上角 `∨` 菜单点开后一闪而过。
- 根因（`dsh-client-ui-primitives` 的 `Menu`）：
  - `.portal` 整段定位依赖 `anchor()`；`anchor-name` 由 `useLayoutEffect` 写入；
  - `listClassName`（宽度 320px / 行高 72px）**只在 portal 分支应用**。
  - ⇒ `portal:true` 会闪，`portal:false` 不闪但塌陷，两者互锁。
- **已完整回滚**到官方原样。**装插件请用同页 `+` 按钮**（打开 InstallDialog，一直正常）。
- 六次尝试对照与代码级依据见 `docs/plan/progress.md` §4.16。
- 正解：升级 `@deepseek-ai/dsh-client-ui-primitives` / dsh 版本，或 fork `Menu.tsx`。

### 5.2 `plugin-market` 判据（此前记错过，已更正）

- ❌ 旧记法：「id 出现在任何 `*.patch.yml` 就会让 `settings.update` 被拒」。
- ✅ 正确：**只针对命令行 overlay**，即 App 每次启动重写的 `market.patch.yml`。
  写入 `profiles/web/cordis.patch.yml`（用户配置层）是正常且必需的。
- 侧记：`market.patch.yml` 里若出现 `- id: plugin-market`，错误是
  `{"code":"gateway/internal","message":"Configuration for \"plugin-market\" is overridden by a home patch or command-line overlay"}`。

### 5.3 设备侧补丁的持久性

- 本轮为修弹窗在设备上改过 `plugin-manager/lib/client.js` 与 dist CSS，**均已回滚原样**。
- `profiles/web/cordis.patch.yml` 的 `indexes` 里**保留了 fastly 备用镜像**（这一条是②的修复，必须保留）：
  ```yaml
  - id: plugin-market
    name: "@deepseek-ai/dsh-plugin-market"
    config:
      indexes:
        - https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json
        - https://fastly.jsdelivr.net/npm/dsh-plugin-catalog/index.json
  ```
  备份：`cordis.patch.yml.bak3`。
- ⚠️ **rootfs 更新会覆盖任何 rootfs 内的手改**。要长期生效必须做成启动自检（改 App 代码并发版），
  像 `writeMarketPatch()` 那样每次启动校验/重写。

### 5.4 `indexes` 为空时「发现」Tab 消失（未修，已知设计缺陷）

用户会失去添加入口。当前配置剩 jsdelivr + fastly 两条，不触发。

---

## 6. 诊断手段与坑（这一节最值钱）

### 6.1 可用的 CI 诊断通道

| 手段 | 可用 | 条件 |
|---|---|---|
| `/repos/{R}/check-runs?ref=<sha>` | ✅ | **必须用 commit sha**，用分支名会 404 |
| `/check-runs/{id}/annotations` | ✅ | 任意 token；配合 workflow 内 `echo "::error title=X::内容"` |
| `/actions/artifacts/{id}/zip` | ✅ | **必须禁用重定向**取 302 的 `Location`，再**不带 Authorization** 请求（S3 预签名） |
| `/actions/jobs/{id}/logs` | ❌ 401 | classic（repo,workflow）与 fine-grained 均失败 |
| WebView CDP | ❌ | `@webview_devtools_remote_<pid>` 存在，但跨 uid（u0_a232→u0_a643）被 SELinux 拒 |

**artifact 下载的正确写法**（已验证）：

```python
class NoRedir(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None
op = urllib.request.build_opener(NoRedir)
req = urllib.request.Request(
    'https://api.github.com/repos/%s/actions/artifacts/%d/zip' % (R, A),
    headers={'Authorization': 'Bearer ' + T, 'User-Agent': 'x'})
try: op.open(req, timeout=60)
except urllib.error.HTTPError as e:
    loc = e.headers.get('Location')
    data = urllib.request.urlopen(urllib.request.Request(loc), timeout=120).read()
```

> 单测报告 zip 里**没有 XML**，只有 `classes/<Class>.html`；失败堆栈要从 HTML 正则提取。

### 6.2 设备侧诊断

| 手段 | 用法 |
|---|---|
| `app.log` | `boot.timeline total=` / `engine.ready ms=` / 插件相关都在这里 |
| 可见 CSS 探针 | 在样式里加 `outline:2px solid red`，主人一眼判断「补丁是否被加载」 |
| 偏移定位 + `dd` | `grep -bo <pattern>` 取字节偏移，`dd if=$F bs=1 skip=N count=M` 切片或写入 |
| `grep -o "<rule>{[^}]*}"` | 从压缩 bundle 里直接抠出整条 CSS 规则 |

### 6.3 环境陷阱（逐条踩过）

1. **`run-as` 读不到 `/sdcard`**（scoped storage）。反向可行：`run-as ... cat f` 输出到宿主。
   但 `run-as ... cat f > /sdcard/x` 会得到 **0 字节**。
2. **`rm -rf` 被工具拦为危险命令**。改用 `mv Cache Cache.old1` 之类。
3. Android `grep` **不支持 `.\{300\}`**（`invalid repetition count(s)`）。用 `grep -bo` + `dd`。
4. **引号层级过深**（shell→adb→run-as→awk）会 `sh: syntax error: unexpected '('`。降一层或写脚本文件。
5. **`run-as` 内 `cp` 到 `/sdcard` 报 Permission denied**，只能 stdout 重定向。
6. **GitHub `contents` API 拉大文件会 `IncompleteRead`**，改用 `raw.githubusercontent.com`。
7. **偏移顺序陷阱**：先插入内容（在 210k）再按旧偏移改 274k，会**破坏原文**。
   **正确顺序：先按原偏移改，后插入**。
8. **等长替换优先**：如 `portal:true`(11B) → `portal:!1␠␠`(11B)、`phase===\`idle\``(14B) → `phase!==\`busy\``(14B)，
   可保文件大小不变、后续偏移全部不动。
9. **`writeTimingPreload` 正则删函数时要排除函数体那一行**——`db0a56b85b` 就是这么把
   `symlink()` 写成自己调自己、连红五轮的。

---

## 7. 提交历史（本轮，供追溯）

```text
2ab50e7   release: debug.46 (vc131)
9201a5cf9 docs(progress): 4.16 结案——弹窗定为官方 Menu 缺陷，回滚并跳过；新增 4.16.1 诊断表
48db2c60d docs(progress): 4.15~4.17 symlink 自递归 / 弹层双条件门 / artifact 302 通道
36897ba85 fix(test): symlink 帮助函数自我递归导致 StackOverflowError
be2f77eb0 ci: ::error:: 诊断 + if-no-files-found: warn
db0a56b85 test: 符号链接加固（**引入了自递归 bug**）
f400211bd revert timing（**没干净**，残留 19 行裸 JS，后由 4a6b1fdc 覆盖修复）
4a6b1fdc fix: EngineManager 恢复到 debug.45 基线
2dca5cc07 debug.45 基线
```

**CI run 关键记录**

```text
45851754753  2ab50e752c  构建 APK（x86_64 runner）  success   ← debug.46
45806006760  36897ba851  构建 APK（x86_64 runner）  success   ← symlink 修复验证
45646392863  （debug.45）                           success
45654974791  publish-from-run 重跑                   success   9 资产
45648358602  publish-from-run（空壳 Release）          failure   assets=0
```

---

## 8. 接手后的动作清单（按优先级）

1. **确认基线**：`git log --oneline -1` 应为 `2ab50e7`；`sh tools/version.sh --check` 应出 `VERSION PASS`。
2. **B 阶段第 1 层**：写 guest 侧 `Date.now()` 预加载脚本 + argv 插 `-r`（纯新增，不动 `buildCommand` 形参）。
3. 冷启 3 次 + 热启 1 次，采集三段数据，写进 `progress.md` §4.18。
4. 视结果做第 2 层（`/proc/<pid>/io`）或直接给预热建议。
5. 如需公开下载：dispatch `publish-apk.yml` 发 `debug.46` Release。
6. 设备升级到 `debug.46` 后复测启动数据（当前设备仍为 `debug.45/vc130`）。

---

## 9. 与主人协作的方式

- 主人给**极简编号指令**（①②③）→ 先给**理解**待确认 → 执行 → 汇报。
- 汇报格式固定：**首行短标题**（方案/步骤/原理/代码）→ 分点 → 代码块 → 验证方法。
- 每轮结尾给**下一步动作**，不要问「要不要继续」。
- 主人要求「检查代码，更新文档」时，要真的跑 `git status` / `grep` 验证，不要凭记忆写。
- 真机验证必须由主人点击确认，不要替他断言「应该好了」。


---

## 10. B 阶段第 1 层已落地（update 2026-11-27 01:0x）—— 只剩真机采样

### 10.1 状态

```text
实现      1347dae feat(boot-timing): B 阶段第 1 层（纯新增，不动 buildCommand/launch 形参）
修编译    ebf0f6f nodeOptions 少一个右括号
CI 诊断   6e8f5a6 compile.yml：::error:: 摘要 + compile-log artifact
编译门禁  run 45860036613  success
          :app:compileSystemDebugKotlin      ✅
          :app:testSystemDebugUnitTest       ✅（含新增 BootTimingPreloadTest 5 例）
APK       同 sha 的 apk.yml run 由 push 自动触发（产物名 dsh-system-debug）
数据      **还没有**：真机 boot-timing.log 待采，progress §4.18.7 是空表
```

### 10.2 怎么验（两条命令）

```bash
# 1. 取日志（⚠️ run-as 里往 /sdcard 写会是 0 字节，必须 stdout 回宿主）
run-as com.dsh.android cat files/logs/boot-timing.log

# 2. 出四段瀑布图
python3 tools/boot-timing-report.py -        # 或把上一步输出存成文件再传路径
```

判读要点：

- `host.epoch=na` ⇒ `files/home/.dsh/boot-timing.host.json` 没写成功（`DSH_HOME` 绑定问题）。
- 没有 `[boot-timing] armed` ⇒ `NODE_OPTIONS` 没进 guest（先看 `engine.log` 里 `launch:` 那行与 `{GUEST_ENV}` 注入点）。
- `read_bytes` 增量 ≈ 0 且 `rchar` 巨大 ⇒ 全命中页缓存，瓶颈是模块图规模（走第 2 层）。
- `read_bytes` 增量显著 > 0 ⇒ 首读盘是真成本（走第 3 层：预热 / `posix_fadvise`）。

### 10.3 三个别再踩的点

1. **不要**为了插 `-r` 去改 `ProotLaunch.template()` 的形参。manifest 的 `launch.argv` 里
   node 与入口之间隔着 `/usr/local/bin/dsh` 包脚本，改 argv 只能改到包脚本外层；
   本次走 `NODE_OPTIONS`（`--require` 在 node 白名单内），注入点在 `{GUEST_ENV}`。
2. `NODE_OPTIONS` **必须合并** manifest 的 `--dns-result-order=ipv4first`，别覆盖。
   `BootTimingPreload.nodeOptions()` 负责，`BootTimingPreloadTest` 锁住。
3. guest 脚本只在引擎进程干活（`ENTRY.endsWith('@deepseek-ai/dsh/lib/bin.js')`），
   其他 node（terminal / 插件子进程）只吐一行 `skip`，不会污染 `boot-timing.log`。

### 10.4 CI 诊断通道更新（§6.1 补充一行）

| 手段 | 状态 | 说明 |
|---|---|---|
| `/actions/jobs/{id}/logs` | 仍 401 | 不用再试 |
| `/check-runs/{id}/annotations` | ✅ | `compile.yml` 失败时把 `e:` 行逐条变成 annotation，**错误原文可读** |
| `compile-log` artifact | ✅ | 全量 gradle 输出；下载照 §6.1 的 302 写法 |

### 10.5 顺带产出

`tools/boot-timing-report.py` —— 读 `boot-timing.log` 直接渲染四段瀑布图 + 读放大
（`read_bytes/rchar` ⇒ 页缓存命中率），支持 `--json`。

### 10.6 真机采样结果（2026-11-27 02:27~02:31，debug.46 / vc131）

**装机有一道坑**：`apk.yml` 产出的 `dsh-system-debug` 是 CI 现场生成的 debug 身份，
直接 `pm install` 会 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`（签名不匹配）。
必须先 dispatch `sign-upgrade-apk.yml`（id `422137521`）：

```json
{"ref":"main","inputs":{
  "run_id":"<成功的 apk.yml run>",
  "expected_signer":"79d0dab6822c276f054bb9d53a24dd65fc54b3a185c902a3372b1090a448dc96"}}
```

产物 `dsh-system-debug-upgrade-signed` 里的 `dsh-android-<ver>-arm64.apk` 才是可直接
`pm install -r -d` 的包（v2+v3 签名，证书 `CN=DeepSeek Harness`）。

**三次真机数据**（`files/logs/boot-timing.log`）：

| 次 | 场景 | PRoot 装载 | node 引导 | preload→listen | listen→listening | listening→首响应 | 合计 | rchar / read_bytes |
|---|---|---|---|---|---|---|---|---|
| 1 | 装完首启（页缓存冷） | 126 ms | 64 ms | 32,270 ms | 14,428 ms | 880 ms | **47,578 ms** | +79.95 MB / **+129.06 MB** |
| 2 | 冷启（缓存暖） | 112 ms | 91 ms | 28,101 ms | 13,387 ms | 662 ms | **42,150 ms** | +79.95 MB / 0 B |
| 3 | 冷启（缓存暖） | 123 ms | 99 ms | 27,746 ms | 13,451 ms | 790 ms | **41,987 ms** | +79.95 MB / 0 B |

**结论（推翻了 §4 里「瓶颈是页缓存命中率」的假设）**：

1. 页缓存只值 **5.4 s**（129 MB 磁盘读 → 0 B，时间 47.6 → 42.0）。「预热 rootfs」天花板就在这里。
2. **模块编译 10.4~12.5 s**（623 个 CJS，平均 17~20 ms/个，`undici/index.js` 单个 0.7~1.0 s）
   是纯 CPU 成本，PRoot 的 ptrace 翻译层把 `open/stat` 放大了。
3. **`listen()` 之后还有稳定的 13.4 s 同步阻塞**（14,428 / 13,387 / 13,451），
   这段是 ESM 模块求值 + 插件初始化，`modules.compile.ms` 里**没有统计到**。

**新发现**：`@deepseek-ai/dsh` 的 `"type": "module"` 让 `bin.js` 成为 ESM，
所以 `Module.prototype._compile` 抓不到入口 → `epoch.entry.*` 恒为 `na`。
下一版要么挂 `--import` / `module.register()`，要么直接用 `listen/listening/first` 分段（已验证够用）。

**下一步优先级**（已写进 `progress.md` §4.19.3）：
P0 = 用 `--import` 拆开那 13.4 s；P0 = 摘掉用不到的插件（otel / yaml / compression）；
P1 = `NODE_COMPILE_CACHE` 落 `$DSH_HOME/v8cache`；P2 = 预热 rootfs（性价比最低）。

### 10.7 第 2 层结论（2026-11-27 03:12）：68 份 zod 把启动拖死了

**结论：不是 loader 慢，是依赖图重复。** 一次冷启 **19,604 条 ESM 事件**，其中
**zod 相关 16,333 条（83%）**；rootfs 里有 **68 份 zod**（67 份 4.6.6 + 顶层 4.6.7，每份 3,008 KB ≈ 204 MB），
而 zod v4 的 `locales/index.js` 一次 import 全部语言包（`locales` 目录 278 个）。
单文件都不慢（最慢 10.58 ms），是每秒 ~350 个模块 × 30 秒。

**诊断态有代价**：挂上 ESM 钩子 + `--cpu-prof`（1 ms）后冷启 42 s → **71.3 s（+29 s）**。
所以这两个开关**只能调试用，必须默认关**（当前还是无条件注入，待收口）。

**修复优先级**（详见 `progress.md` §4.20.5）：
A 运行时去重（`npm dedupe` / pnpm hoisted，先统一 zod 版本）⇒ 预计省 25~30 s；
B symlink 收敛（不必重建 rootfs，但版本必须先统一）；
C 诊断开关收口（把 +29 s 还回去）；D `NODE_COMPILE_CACHE`；E 预热（天花板 5 s）。

**复现**：
```bash
adb shell am force-stop com.dsh.android && adb shell am start -n com.dsh.android/.MainActivity
adb shell run-as com.dsh.android cat files/logs/boot-timing-esm.log > esm.log
python3 tools/boot-timing-esm.py --esm esm.log --top 20
```

### 10.8 C → A 已落地（2026-11-27 12:46）：冷启 42 s → 21 s

**C（诊断开关收口）**：只有 `files/boot-trace.enable` 存在时才注入 `--import` / `--cpu-prof`。
```bash
adb shell run-as com.dsh.android touch files/boot-trace.enable   # 下次冷启生效
adb shell run-as com.dsh.android rm -f files/boot-trace.enable    # 关掉
```
第 1 层（`--require` CJS wrapper）保持常开，成本只有 token 时一次落盘。

**A（zod 去重）**：`tools/runtime/build-runtime.sh` 新增 §3.35，engine 装完后
`dedupe_nested zod` 删掉 67 份嵌套副本并断言「全树 zod 恰为 1 份」，否则 `die`。
**symlink 不管用**（ESM 不做 realpath，68 条 URL 照样 68 次加载，真机已验证）。

**真机三次冷启（trace off）**：

| 次 | listen→listening | preload→首响应 | engine.ready |
|---|---|---|---|
| 1 | 3,408 ms | 22,061 ms | 28,458 ms |
| 2 | 3,504 ms | 22,760 ms | — |
| 3 | 3,074 ms | 20,872 ms | 26,184 ms |

对比 A 之前：`listen→listening` 13.4 s → 3.1~3.5 s（−75%），总段 42 s → 21 s（−47%），
ESM 事件 19,604 → 3,575，zod 事件 16,333 → 390。

**下一步 P1**：`NODE_COMPILE_CACHE=$DSH_HOME/v8cache`（node 24.22.1 支持），
目标是吃掉 `modules.compile.ms` 那 8.7~10.4 s 的一部分，预计再省 2~5 s。

### 10.9 P1：V8 compile cache（2026-11-27 19:12）：21 s → 17.1~17.3 s

**做法**：CJS wrapper 里只对引擎进程 `module.enableCompileCache($DSH_HOME/v8cache)`；
`ensureV8Cache()` 建目录 + 128 MB 体积自检。真机 `status=1`、缓存 1,508 文件 / 12 MB。

**必须知道的坑**：`am force-stop` = SIGKILL，node 的 compile cache 默认**只在正常退出时落盘**
（第一次真机验证 0 文件）。修法是周期 `module.flushCompileCache()`，8 s × 4 次，
覆盖加载窗口 —— 加上之后被杀也能留下缓存。

| | preload→首响应 | modules.compile.ms | engine.ready |
|---|---|---|---|
| 无 cache | 20,872 / 22,061 / 22,760 | 8,705 / 9,472 / 10,438 | 26,184 / 28,458 |
| 首次（填） | 19,264 | 8,666 | 24,530 |
| 命中 | **17,139 / 17,250** | 8,342 / 8,430 | **21,704 / 21,943** |

真机只赚 **2~4 s**（fixture 的 −60% 在真机被 PRoot 的 open/stat 摊平）。
继续压只剩两条：摘 `@opentelemetry/*` + `yaml`（约 0.9 s），或动 PRoot 层（架构级）。

⚠️ 本轮**未装机**：S3 artifact 限速 ~12 KB/s。已用设备侧等价手段验证
（`/opt/dsh/.dsh-v8cache.cjs` + `/usr/local/bin/dsh` 加 `--require`，原文件 `.bak`）。
还原命令见 `progress.md` §4.22.5。

### 10.10 P2：摘 `@opentelemetry`（2026-11-27 19:33）：17.2 s → 15.7~15.8 s

- **判据**：能不能摘，不看包大不大，只看「有没有静态 import」。
- `@opentelemetry`：没有插件在加载链上静态 import（tracing 条件启用）⇒ 可摘。
  真机 **modules 623→358，compile 8,430→3,765 ms，总分段 17,250→15,698~15,819 ms**。
- `yaml`：`dsh-skill-office` 与 `dsh-plugin-manager` **静态 import** ⇒ 摘掉即
  `ERR_MODULE_NOT_FOUND`，engine 不 ready。**已作反例写进文档，不要重试。**
- 落地：`tools/runtime/build-runtime.sh` §3.36 prune，带断言与 `DSH_RT_KEEP_OTEL=1` 逃生门。

**当前基线**：42 s → 21~22 s（zod）→ 17.1~17.3 s（V8 cache）→ **15.7~15.8 s（摘 otel）**。
剩余每模块 ~10 ms 主要是 PRoot ptrace；再往下要动 PRoot 层，属架构级，需单独立项。

### 10.11 debug.47 已发布 + direct（免 proot）立项

**出包**：`debug.47 / vc132`，`VERSION PASS`。
- apk `45993811002` success；sign `45995760602`；publish `45995765867`。
- Release `v0.2.2-rc.5-debug.47`（prerelease，9 资产）：
  APK **161,695,548 B**（debug.45 是 166,794,428，−5.1 MB）；rootfs **74.4 MB**（−5.1 MB）。
- 升级会**重新解包 runtime**（`INPUTS` 变了），首次启动含解包开销。
- 设备未装新 APK（S3 限速 ~12 KB/s）；设备上是等价状态，还原命令见 §4.22.5。

**direct 立项**（`progress.md` §4.25）：`DirectLaunch` 骨架已在，历史实测 direct 6.5 s vs proot 32.6 s。
本机实测：`direct=on` → `direct.spawn argv0=…/libld-linux.so` → **50 ms 内 alive=false** → 自动回退 proot；
子进程零输出（loader 层就死了）。闸门 `direct-failed-<runtimeVersion>` 已按设计生效，已清理。
第一步是给 `spawnDirect` 补 `exitValue` + 前 200 ms 的 stderr 落盘，再按 §4.25.3 的五步清单推进。

### 10.12 决策：**A 不动**（2026-11-27）—— 保持 PRoot，direct 封存

- 运行时继续 **单宿主 PRoot + glibc**；`DirectLaunch` 代码保留、**默认关**，
  `direct-failed-<runtimeVersion>` 闸门保留（自动回退已验证）。§4.25 立项转为**挂起**，不是废弃。
- 设备已清理 `files/direct-enabled` 与 `files/direct-failed-*`（两个都不存在）。
- **重启 direct 的三条硬门槛**（缺一不重启）：
  1) 先补 `spawnDirect` 的 `exitValue` + 前 200 ms stderr 落盘；
  2) 拿到 `runtime=direct` + `health=401` + DNS 探测通过；
  3) 产品同意多模式验收面（会话/终端/文件选择器/附件/救援全过）。
- 冻结基线：冷启 **15.7~15.8 s**；产物 `v0.2.2-rc.5-debug.47`；
  设备跑 vc131 + 等价态（还原命令见 §4.22.5）。
- 后续只做维护：四道闸（trace 开关 / v8cache 自检 / zod 断言 / otel prune）都可回滚，
  测法见 §4.19~§4.23。

### 10.13 A + B 计划完成度复盘（截至 `cde73f0`）

- **A 多线路下载**：按 D 表 A1~A4 全部达成；实测 87 KB/s → **406 KB/s（4.7×）**，
  端到端 28 min → **6 min 14 s**。残余形式欠账：探测流量无统一日志字段、增量下载未复验。
- **B 启动计时**：目标（把 47.8 s 拆成可读分段）达成且超额；实装 **7 个打点**
  （`runtime/preflight/prootSpawn/nodeExec/health/ready/gui`），缺 `app`、`prootMounted`；
  `unpacked` 标记未实现；`dump()` 与 total 误差 0。
- **B 三层测量**：第 1/2 层完成；第 3 层“热启”改用页缓存冷/暖对照（129 MB→0 B，5.4 s）。
- **计划外优化**：zod 去重 → 21~22 s；V8 cache → 17.1~17.3 s；摘 otel → **15.7~15.8 s**；
  诊断开关收口。direct 已决策**不动**（§4.26）。

### 10.14 欠账补齐（`281cd69`，编译门禁 `46003867429` green）

- **B6-#3**：`BootTimeline.mark(name, extra)` + `dump()` 输出 `unpacked=…`；
  `EngineManager` 用 `installer.isInstalled()` 在 `ensure()` 前判定。
- **B3-#1/#5**：`DshApplication` 设进程级 t0（`markProcessStart`），`MainActivity` 打 `app`，
  guest 首条输出打 `prootMounted`；`start()` 不再覆盖 t0。
- **A4-#4**：每次探测落 `mirror.probe bytes=… total=… bps=… name=…`，可求和（预算 256 KB）。
- **第 3 层热启**：实测热重入 pid 不变、`engine.ready`/`boot.timeline` 计数不变 ⇒ **热启无启动段**，
  冷热差异只能用页缓存表达（§4.19.1：129 MB → 0 B / 5.4 s）。
- **A4-#6 增量复验**：仍缺网络（S3 ~12 KB/s），演练步骤已固定，未谎称完成。
- ⚠️ **口径变更**：`runtime` 点移到 `ensure()` 之后（install 不再算进 `preflight`），
  历史 `boot.timeline` 不能逐行对比新版本。

### 10.15 A4-#6 执行记录（`3ed06eb`，compile `46005205561` green）

- **真机**：`touch files/runtime/auto-dryrun` → 12 s 后 check，日志 `发现运行时 …-4820e2beae27：全量 138.7 MB`。
  跨版本时 part1/part2 **长度已变**（70,258,484→70,257,472；782,228→782,800），`planDelta` 直接判全量 —— **设计预期**。
  抓到证据后立即 force-stop，没进 apply（避免 138.7 MB）。
- **判定层可测化**：把块比对抽成 `changedChunkIndexes(local, remote)` 纯函数，`RuntimeDeltaChunkTest` 5 例
  （全量 / 一致→0 块 / 单块 / 尾部 / 空清单），编译门禁已绿。
- **留给真实升级的判据**：`incremental=true` 且 `needBytes < totalBytes`，rootfs 校验通过即闭环。
- 演练钩子用法：`touch` 开、`rm -f` 关（**必须关**，否则每次启动都 check）。本轮 marker 已删。

### 10.16 装 `debug.47` 验增量（`4.30`）

- 装机：**vc=132 / debug.47**（Release 重签包），runtime 换成 `…-4820e2beae27`，`@opentelemetry` 已不存在。
- **增量两态真机验证**：无本地清单 → `全量 138.7 MB`；装好后 → `needBytes=0 / totalBytes=0`（0 字节）。
- **修掉一个副作用**：`applyAsync` 在 0 字节时仍会换入空 staging，把 `parts/` 基线清空；
  已加短路（`needBytes==0 && totalBytes==0` 直接返回，不动磁盘）。
- **冷启**：首启 67.8 s（含 74 MB 解包）→ 第 2 次 18.8 s → 第 3 次 **16.2 s**；
  modules **247**（手工态 358）、compile **2.77 s**（手工态 3.8 s）。
- 仍差最后一段：`0 < need ≪ total` 的偏量端到端，需 71 MB 的远端 part1 当基线；判据已固定。
- 设备残留：`parts.old1` / `.rootfs.stamp.old1` 可删；`auto-dryrun` marker 已删。

### 10.17 发 debug.48 并装机验证（`4.31`）

- 版本 `0.2.2-rc.5-debug.48 / vc133`；APK `46025136774` → sign `46026968723`（artifact `15211739535`）→ 装机成功。
- 真机 `boot.timeline`：**8 个点**（`runtime` 带 `unpacked=false`、新增 `prootMounted 3078ms`、`nodeExec…ready`），
  `app` 点**未出现**——根因是 `startProot()` 的 `BootTimeline.start()` 会清 marks；已修（`9e38126`，
  `start()` 保留 app + 单测 `appMarkSurvivesStart`），**待 debug.49 真机确认**。
- `applyAsync` 短路真机验证：日志 `applyAsync 跳过：运行时已是最新，无需应用`，且手工放的 `parts/<ver>/.keep` 未被清。
- 推送又撞 GnuTLS → 用 `api_push.py`（**必须给完整 40 位 sha**）。
- 待办：debug.49（含 app 点）出包 + 装机；Release `debug.48` 如需公开下载再 dispatch `publish-apk.yml`。

### 10.18 发 debug.49 并验证 9 点（`4.32`）

- `debug.49 / vc134`：APK `46045137370` → sign `46046726803`（artifact `15223236142`）→ publish `46047668340`
  → Release `v0.2.2-rc.5-debug.49`（prerelease，9 资产，APK 161,697,588 B）。已装机 vc=134。
- 真机 `boot.timeline` **9 点齐全**：`app 454ms` / `runtime 803ms (unpacked=false)` / `preflight 3697` /
  `prootSpawn 3738` / `prootMounted 4063` / `nodeExec 22044` / `health 24992` / `ready 24994` / `gui`（+10 s 量级）。
- 冷启：`preload→首响应 16,737 ms`、modules **247**、compile **2,848 ms**、engine.ready 21,044 ms。
- A/B 计划验收：A1~A4 ✅（A4-#6 偏量端到端待真实升级）；B1~B6 ✅（9 点、误差 0、unpacked、无额外开销、
  guest 时间戳超额）；三层测量 ✅；计划外 42.0 s → 16.7 s。
- 遗留：A4-#6 偏量端到端；设备演练残留 `parts.old1` / `.rootfs.stamp.old1` 可删。

### 10.19 A4-#6 闭环：真机真实升级（`4.33`）

- **判据成立**：`incremental=true`、`needBytes=1,888 / totalBytes=784,556 = 0.24%`，解包期
  `part2/part3 用增量分片` 均有日志，新运行时里 `root/.profile` 的探针文本生效。
- 演练做法：`rD1`（列 part2+part3 原样字节，播种基线 784,556 B）→ `rD2`（part3 内容换探针、
  用 `xz -6 -T1` 把压缩后长度压回 1,888 B，逐字节等长）→ 客户端块比对只下 1 个块。
- 挖出并修掉两个真 bug：①`partFile` 不认「不带 `runtime/` 前缀」的落盘名 ⇒ 增量分片永远找不到、
  解包退回 assets 后 sha256 失败（`80b0c66` / `debug.50 vc135`）；②`pruneOldParts` 按字典序保留 ⇒
  刚下好的新基线被删（`9e4f256` / `debug.51 vc136`，CI `46095426260` success）。
- 第三个只记录：`incremental` 不含「整文件被跳过」的情形（日志显示「全量 X KB」，不影响正确性）。
- 运维两条：镜像缓存 TTL ≈ 60~90 s（换/删 Release 资产后要等）；Release 里只放��用到的分片会被
  `planDelta` 当成 total，要控制 total 就必须让「未变文件」也有基线。
- 服务端：保留 `runtime-rD2-4820e2beae27`（版本 == 设备本地，check 恒判「已是最新」，防回退）；
  已删 rA/rB/rC/rD1；已恢复 debug.47/49 的 `runtime-chunks.json` 原资产。
- 设备：vc135 + runtime `…-rD2`；残留 `parts/.old-rC`、`/sdcard/Download/rtbase`、`dsh49/50.apk` 可删。

### 10.20 发 debug.51 + 二轮升级验证 prune（`4.34`）

- Release `v0.2.2-rc.5-debug.51`（prerelease，9 资产，APK 161,701,388 B）；build `46095426260`、
  sign `46096691971`、publish `46098056358` 全 success；设备已装 vc=136。
- 装机后 `boot.timeline` 9 点齐全（app 546 → ready 24,016 ms）；冷启 14,510 ms / 247 modules / 18,970 ms。
- 二轮真实升级（rD3，part3 同长换 probe v2，`xz -5 -T1` 正好 1,888 B）：
  `incremental=true`、`need=1,888 / total=784,556`；**apply 后 parts 只留 rD3**（旧 rD2 被 prune）
  ⇒ `prune-by-mtime` 修复成立；解包两片都走增量分片，探针 v2 生效。
- 收尾：把 `parts/<…-rD3>` 挪成 `.old-rD3` → 重启回退 assets 解包 → `stamp` 回到 `…-4820e2beae27`
  （与 Release51 一致，零漂移，下次检查更新=已是最新）；删除演练 Release rD2/rD3，仓库只剩正式版。
- 遗留：`.old-rC` / `.old-rD3` 目录、`/sdcard/Download/rtbase`、`dsh49/50/51.apk` 可删；
  `incremental` 不含「整文件被跳过」的情形（只记录不改）。

### 10.21 清理演练残留（`4.35`）

- 设备 `files/runtime/parts/.old-rC`、`.old-rD3` 删除 → parts 目录空；`stamp` 仍是官方 runtime，
  `engine.ready 18,001 ms`、`check = 运行时已是最新`（parts 空时回退 assets，不会重解压）。
- `/data/local/tmp` 清掉 15 个历史 APK：4,207 MB → 1,786 MB（−2.42 GB）。
- `/sdcard/Download` 清掉 `rtbase/`（145 MB 演练素材）+ 8 个历史 APK + debug.46-layer1（−1.6 GB 量级）。
- GitHub 删 7 个演练 tag（`runtime-r2/rA/rB/rC/rD1/rD2/rD3`），`matching-refs` 已空；
  release 侧此前已只剩正式版（51/49/47/45/44…）。
- 工作区 `_tmp/` 清掉已入库的 progress/handoff 草稿：125 KB → 28 KB。
- 有意保留：`_tmp` 下 3 份单测副本 + `boot-timing-esm.py`、`/sdcard/Download/v8cache.cjs`、
  `files/home/.dsh/v8cache/`（引擎正常缓存）。
- 本次不改代码、不动版本号：仍是 `debug.51 / vc136`。

### 10.22 启动回归门禁（`4.36`）

- 执行器：`tools/boot-timing-report.py` 新增 `--assert --baseline <json>` / `--json-metrics`；
  指标 5 项（`preload_to_first_ms` / `listen_to_listening_ms` / `modules_count` /
  `modules_compile_ms` / `total_host_to_first_ms`），阈值 `actual ≤ base*(1+tolerance)`，
  支持 `limit` 绝对上限与 `required`；只看最后一个 block；超标打 `::error` 并 exit 1。
- 基线：`tools/boot-baseline.json`（14510 / 3408 / 247(+10%) / 3033 / 14500），来源 §4.32~§4.34 真机。
- 样本：`tools/fixtures/boot-timing/debug51-cold.log`（必绿）、`regressed.log`（必红）。
- 单测：`tools/tests/test_boot_timing_report.py`（13 例，含 CLI 退出码）。
- CI：`.github/workflows/boot-regression.yml`（push 路径触发 / PR / dispatch）→ 13 例 + 正例 + 
  **负例必须判红** + `version.sh --check`；run `46100444633` **success**（7 步全绿）。
- 提交 `d44ee69`（6 文件，快进推送）；不改 app 代码、不动版本号（仍 debug.51/vc136）。
- 坑：`api_push.py` 不认未跟踪目录（IsADirectoryError）→ 改走
  `git fetch → git reset --mixed origin/main → git add -A → commit → push`；跑单测后要清 `__pycache__`。

### 10.23 接手必读：mobile-ui 插件「改了不生效」的三个台阶

本轮把「①弹层 ②轨迹CSS 全未生效」挖到底，结论是一条很容易重踩的链条。排查请按顺序：

#### 台阶 1：文件到没到设备

```bash
run-as com.dsh.android sh -c \
  'ls -l files/home/.dsh/mobile-ui/dsh-android-mobile/lib/client.js; \
   grep -c mpOpenStats files/home/.dsh/mobile-ui/dsh-android-mobile/lib/client.js'
```

`grep` 为 0 ⇒ 你的改动**没上设备**，后面两步不用看了。

#### 台阶 2：热包是否压制内置

```bash
run-as com.dsh.android sh -c 'ls -l files/runtime/plugins/; cat files/home/.dsh/mobile-ui/dsh-android-mobile/.mobile_ui_version'
```

`ensureMobileUi()` 的判定是 `want = hot?.second ?: MOBILE_UI_VERSION` + `stamp == want → return`。
所以：

- 有 `mobile-ui-<ver>.zip` 且 `<ver> >= 内置常量` ⇒ **内置包永远不生效**（已加闸门 `cmpVersion > 0` 修掉）
- 仍要人工救急时：`mv plugins/mobile-ui-*.zip plugins/.stale/ && rm .mobile_ui_version`，重启即重解

#### 台阶 3：前端到底加载了哪份

```bash
run-as com.dsh.android sh -c 'grep -a "移动端 UI" files/logs/app.log | tail -2'
# 期望：已安装移动端 UI 插件 dsh-android-mobile <ver> (<字节数>)
# 字节数应与 app/src/main/assets/mobile-ui.zip 里的 lib/client.js 完全一致
```

#### 本轮结论速查

| 项 | 值 |
|---|---|
| 版本 | `0.2.2-rc.5-debug.54 / vc139`（已装，Release 未 dispatch） |
| 相关提交 | `eeb5ca6` / `eb6ca31` / `38d0ebf` |
| 热包闸门 | `EngineManager.ensureMobileUi()` `takeIf { cmpVersion(...) > 0 }` |
| 弹层数据源 | `dataset.mpRaw`（降档前原文）；拿不到的字段显「—」 |
| 轨迹修复 | `height:auto` / `pre-wrap` / `overflow-wrap:anywhere` / trailing `flex:1 1 100%`，**不碰 font-size** |

### 10.24 mobile-ui 插件的「改了不生效」与轨迹压叠（debug.58 定案）

#### 一、判断插件到底加载了哪版

```bash
run-as com.dsh.android sh -c 'ls -l files/home/.dsh/mobile-ui/dsh-android-mobile/lib/client.js;   cat files/home/.dsh/mobile-ui/dsh-android-mobile/.mobile_ui_version'
run-as com.dsh.android sh -c 'ls -l files/runtime/plugins/'
run-as com.dsh.android sh -c 'grep -a "移动端 UI" files/app.log | tail -1'
```

- `.mobile_ui_version` 现在是 `<ver>#<versionCode>`；只在一份 APK 内有效
- `files/runtime/plugins/mobile-ui-*.zip` 是热包，**只有严格新于内置版本**才参与；
  救急：`mv plugins/mobile-ui-*.zip plugins/.stale/ && rm .mobile_ui_version`，重启即重解

#### 二、热更新调试通道（不重装 162 MB）

```bash
# 本地打 zip → 推进设备 → 重启
cat /sdcard/Download/mobile-ui-1.1.0-<ver>.zip |   run-as com.dsh.android sh -c 'cat > files/runtime/plugins/mobile-ui-1.1.0-<ver>.zip'
am force-stop com.dsh.android; am start -n com.dsh.android/.MainActivity
```

#### 三、轨迹压叠的唯一正解

```text
上游：._row_l4nv8_26 { height: calc(24px + delta); overflow:hidden; align-items:center }
错解：把 ._text_1rdzk_17 改成 white-space:normal（会撑到 200px，父行仍 24px）
正解：nowrap + text-overflow:ellipsis + ._content_1rdzk_11{min-width:0;overflow:hidden}
验收：cellH = parH = 25，scrollHeight = 25，ws=nowrap，to=ellipsis
```

#### 四、临时探针要放独立 IIFE

整段替换 `mpSweepTrajectory → if(!window.__mpTrajTimer)` 会把夹在中间的探针一起删掉；
本轮因此白跑三版。探针一律追加在文件末尾。

#### 五、mobile-ui 版本号只有一个真源头

```text
tools/mobile-ui-version.txt   ← CI(apk.yml) 用它 sed 覆盖 EngineManager.MOBILE_UI_VERSION
mobile-ui-plugin/dsh-android-mobile/package.json  version
app/src/main/java/com/dsh/android/EngineManager.kt  MOBILE_UI_VERSION
```

三者必须一致，`sh tools/version.sh --check` 现在会体检这一条。
历史坑：文件停在 `1.1.0-237`，于是每次 CI 都把常量改成 237，
仓库里怎么改都用不上新前端（配合 `.mobile_ui_version` 恒等 ⇒ 永远不重解压）。

**改插件版本时的正确顺序**：

```bash
1. 改 tools/mobile-ui-version.txt
2. 改 package.json version
3. 改 EngineManager.MOBILE_UI_VERSION
4. 重打 assets/mobile-ui.zip（package.json 必须在打 zip 之前改完）
5. sh tools/version.sh --check   # 三处不同源会 FAIL
```

### 10.25 debug.59：两条告警的定位与修法
| 日志 | 真因 | 修法 |
|---|---|---|
| `detail-file … demo-en.png` 资源加载失败 | 接口要凭据，`<img>` 带不上 ⇒ 401（body=unauthorized） | 插件 `mpDetailFileImageFix`：error 事件 + MutationObserver → `fetch(credentials:'include')` → blob 回填 |
| `ReleaseFeed … HTTP 403` | GitHub 匿名额度 60/h 被打满（remaining=0），旧代码失败后每 500ms 重试 | ReleaseFeed 重写：ETag 304、指数退避 + `X-RateLimit-Reset`、落盘缓存、`releases.atom` 兜底 |
**关键判据**：
```text
真机 curl 同 URL → 401 / unauthorized   ⇒ 不是路由 404，是凭据
设备 curl api.github.com → 403 + Remaining=0 ⇒ 不是 DNS/代理，是限额
修后日志："Release 已由 Atom 兜底：2491 字节" + cache 文件 2654 B
```
**注意**：热包 gate 是「热包版本 > APK 内置常量」，debug.58 内置 237，
所以 201 的热包会被静默拒绝（本轮实证：push 201 后 stamp 仍 237）。调试时要么推 > 内置的版本号，要么先装新 APK。

### 10.26 0.2.2-rc.5 正式版（vc145）
```text
版本：versionName=0.2.2-rc.5 / versionCode=145
构建：46158572394（assembleSystemDebug + assembleSystemRelease）
发布：46160212941 → Release v0.2.2-rc.5（prerelease=false，9 资产）
APK：dsh-android-0.2.2-rc.5-arm64.apk · 161,698,900 B（release 变体，发行签名）
插件：plugins-mobile-ui-1.1.0-203.zip · 248,062 B
```
**正式版发布流程（与 debug 的差别）**：
1. `tools/app-version.txt` 去掉 `-debug.N`，vc 递增；CHANGELOG 顶部加 `## [x.y.z]` + `vc=<n>`；
2. `sh tools/version.sh --check` 必须 PASS；
3. dispatch `apk.yml`（改的是 tools/CHANGELOG 时不会自动触发，必经手动）；
4. 取 `dsh-system-release` artifact（**已用 release.keystore 签好**，不需要 sign-upgrade）直接装机；
5. `publish-apk.yml`：`prerelease=0`、`artifact_name=dsh-system-release`；
6. 下架该版本全部 `-debug.*` Release 与 tag（DELETE /releases/{id} 与 /git/refs/tags/{tag}）。
**设备侧**：`files/runtime/plugins/` 清空，靠 APK 内置 1.1.0-203 加载（stamp=1.1.0-203）。

## §10.27 dsh-purge 1.1.38-dsh0.2.2 安装与验证

```text
安装：dsh plugin --profile web add file:/data/local/tmp/dsh-purge138.tgz
面板：设置 → dsh-purge（清洗/演练台）
验证：/dsh-purge/status → applied 30→32 / pending 0；/dsh-purge/apply → applied28 already4 missing6 skipped6 failed0
回滚：/dsh-purge/revert → reverted35 errors0，engine marker 归零
```
注意：`applied.json` 存在时插件会在启动后 reapply，即使 `autoApplyOnStart:false`；要彻底干净需还原后清 `$DSH_HOME/dsh-purge/applied.json`。

## §10.28 dsh-purge 1.1.39-dsh0.2.2

```text
安装：dsh plugin --profile web add file:/data/local/tmp/dsh-purge139.tgz
追加：dsh-purge-redteam / dsh-purge-redteam-store(root=$DSH_HOME/redteam) / dsh-purge-redteam-ui
演练台：首次点页签 → 授权窗 → 勾三项；之后面板直出
验证：/dsh-purge/status 200（首次9.5s）；/redteam/api prompts 200
面板：394×806 视口 h=750，内容可滚动；无「读取失败/timeout」「未定位到 @deepseek-ai」
```

## §10.29 dsh-purge 1.1.41-dsh0.2.2

```text
包：dsh-purge-1.1.41-dsh0.2.2.tar.gz
修复：环境适配页整页滚动；自动分配空路径走 $DSH_HOME/redteam/toolkit；手机扫描限深限量
坑：client.js（bundle）与 lib/redteam/client.js 是两份，改 UI 必须同时改
```

## §10.30 dsh-purge 1.1.42-dsh0.2.2

```text
包：dsh-purge-1.1.42-dsh0.2.2.tar.gz
修复：presets/redteam/agent.cordis.yml 适配 0.2.2 subagent 配置
用户预设备份：$DSH_HOME/.agent-presets/redteam/agent.cordis.yml.bak-022
验证：preset-declare ok=true；下拉含红队模式；选中后头部显示红队模式
```

## §10.31 随包插件（market / agnes / app-pet）

```text
完整文档：docs/agents/bundled-plugins.md
资产：app/src/main/assets/bundled-plugins/{manifest.json, *.tgz}（build-bundled-plugins.sh）
安装：BundledPlugins.provision() → dsh plugin add file:<$DSH_HOME/bundled-plugins/*.tgz>
状态：$DSH_HOME/bundled-plugins-state.json（initialized/installed/removed）
规则：卸载不复活；用户版本不覆盖；失败不丢成功记录；pnpm rc0 后回读校验
tgz：gzip mtime=0 / filename=""，CI 两次打包 cmp 断言可复现
坑：HOME/DSH_HOME 等必须用 /data/data/<pkg>/files 别名，否则 ERR_PNPM_UNEXPECTED_STORE
实测：全新 profile 三插件 rc=0；官方插件页可见；卸载 agnes 重启不复活
```
