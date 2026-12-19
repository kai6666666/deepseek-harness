# 发布检查单（DSH Android）

> 这条流水线是踩出来的：每一次失败都对应下面某一行。照单走，别凭记忆。

## 0. 前置

```sh
git status --porcelain          # 必须干净
sh tools/version.sh --check     # VERSION PASS（含 mobile-ui 三处同源、CHANGELOG vc 与 versionCode 递增）
```

## 1. 出包

```sh
# A. 推 main（apk.yml 的 paths 命中 app/** 等才触发）
git push origin HEAD:main

# B. 或手动指定分支
gh workflow run apk.yml --ref <branch> -f assets_release= -f strict_assets=0
```

## 2. 发布前自检（关键，防「资产换了、源码还是旧的」）

```sh
sh tools/check-tag-source.sh v<版本>
# 发布前必须是 ✓（tag == main head）；
# 若显示 △（tag 是 main 的祖先）说明 main 已在其后追加提交 —— 先决定要不要重新出包/追平 tag。
```

## 3. 发布

```sh
# ① tag 严格等于 v + versionName（如 v0.2.2-rc.5）→ 走官方 workflow
gh workflow run publish-apk.yml --ref main \
  -f run_id=<apk run id> -f tag=v0.2.2-rc.5 -f src_ref=main \
  -f prerelease=0 -f artifact_name=dsh-system-release

# ② tag 带后缀（如 v0.2.2-rc.5-vc188）→ workflow 的硬断言 [ tag = "v$V_NAME" ] 会失败
#    必须用 API 手动建 Release，再传 apk + SHA256SUMS（切勿 --clobber 打到正式 tag 上）
```

## 4. 发布后校验

```sh
sh tools/check-tag-source.sh v<版本>          # 应 ✓ 或 △
gh release view v<版本> --json tagName,isPrerelease,assets
# 资产里 apk 的 size 与 SHA256SUMS.txt 首行必须对得上
# 直链 HEAD 必须 302 → 200，content-length == apk size
```

## 5. 装机

```sh
cp .dl150/dsh-android-<版本>-release.apk /data/local/tmp/ && pm install -r -d /data/local/tmp/*.apk
dumpsys package com.dsh.android | grep -E 'versionCode|versionName'
```

## 6. 功能回归

```sh
sh _verify_vc186.sh        # AI 浏览器面板 P3 六项：C 全屏 / ①自动展开 / ②复用 / ③后台 / ④截图 / ⑤read
# 统计弹层：截图 OCR 核对「1轮5步 · …tok/s」「…tok · 缓存命中 …」
#   Token 用量无「总量」行、会话统计无「轮 / 步」行；Escape / 外点 / 再点药丸都能关
```

## 7. 文档

- `CHANGELOG.md` 顶部新段（含 `vc=<versionCode>`）
- `README.md` 安装表指向当前 Release
- `docs/plan/progress.md` 追加一节
- 工作区 `method4-*-plan.md` / `report.md` 追加小节（含证据与不变量）

## 8. 引擎小版本升级（0.3.0-rc.2 起）

1. 代码对比：`docs/upgrade-guide/v<新版本>/` 新增条目；确认 Node/PRoot/CA 是否变动；核对改动的 client 包 CSS Module hash（用 npm 实拉 rc1/rc2 `lib/client.js` 对比，别只看源码猜）。
2. 版本：`tools/engine-version.txt`、`tools/app-version.txt`（versionCode 递增）、`tools/verify-engine-upgrade.sh` 里的引擎断言、`CHANGELOG.md` 顶部小节（含 `vc=`）、`docs/changelog/<versionName>.md` 模板。
3. 补丁：`make-patches.py --engine <rc副本> --version <版本> --check` → `make-patches.py` 生成 diff/pins（保留旧段）→ `apply-patches.py --require-version` 6/6；`check-engine-patch-marks` 必检 2/2；`check-engine-anchors.mjs` 全中。
4. 随包插件：改动 `dshReleases` 兼容表时**必须同步抬插件版本**（`BundledPlugins` 只按版本比较重装）；跑 `tools/build-bundled-plugins.sh`。
5. 出包：`apk.yml` dispatch（`strict_assets=1`）；临时网络 429 可用 `rerun-failed-jobs` 重试；`check-apk-assets.py` 20/20。
6. 真机：覆盖装 debug 验 vc；首启解包进度；`smoke`（首次 booted=0 验 apply-patches，重启 booted=1 验 patch marks）；`bundled-plugins-state.json` 版本；`profiles/{web,rescue}` 迁移 no-op（web 的 bundled 依赖路径更新属正常）；`app.log` 无 cua/migrate/`did not activate`；CUA 在 Android 无入口。
7. 回归：rc.1 的 18 项清单 + 本次改动重点（UI hash/插件页/会话折叠等）；全绿后按 I22 用 API 手工建 prerelease tag。
8. 发布资产：APK、`plugins-mobile-ui-<ver>.zip`、`runtime-chunks.json`、`rootfs-*.tar.xz`（全量+分片）、`manifest.json`；等全部上传后重算全量 `SHA256SUMS.txt`（非只 APK 一行）。

## 常见失败对照

| 现象 | 原因 | 处理 |
|---|---|---|
| CI「版本戳」step 失败 | mobile-ui 版本三处不同源 | 同时改 `tools/mobile-ui-version.txt`、插件 `package.json`、`EngineManager.MOBILE_UI_VERSION` |
| publish「校验产物与版本同源」失败 | `tag` ≠ `v` + `versionName` | 见第 3 节 ②：用 API 手动建 Release |
| Release 页 Source code 显示旧提交 | 只换了资产，没移 tag | `git tag -f -a <tag> <sha>` + `git push -f refs/tags/<tag>` |
| artifact 下载 403 / 短传 / 拼出假 zip | 签名 URL 过期、单连接太慢 | 用 `_dl.py`（分片 + 断点续跑 + 签名刷新 + sha 校验） |
| 文档提交也触发了构建 | 改到了 `app/**` 等路径 | 纯 `docs/README/CHANGELOG` 不会触发，检查是否误改代码目录 |

## 9. 0.3.0-rc.4 发布后的补充口径（2026-12-19）
- 版本号四处同源：`tools/app-version.txt`、`CHANGELOG.md` 顶部（`## [<versionName>]` + `vc=<n>`）、`docs/changelog/<versionName>.md`、`app/build.gradle.kts` 模板默认值（CI 虽会 sed 覆盖，本地默认值也别留旧值）+ README。
- 当 `tag == v<versionName>` 时直接走 `publish-apk.yml`（`artifact_name=dsh-system-release`、`prerelease=0`、`src_ref=main`），一次把 APK/插件 zip/runtime 分片/manifest/SHA256SUMS 全挂上。
- 发布后 `sh tools/check-tag-source.sh v<版本>` 必须 ✓；若发布后又追加了 docs 提交，用 `git tag -f -a <tag> <main HEAD> -m …` + `git push -f origin refs/tags/<tag>` 追平（Release 的 Source code 快照就跟着变）。
- 只要 APK 一个资产：`DELETE /repos/<owner>/<repo>/releases/assets/<id>` 逐个删（或 `PATCH /releases/<id>` 改正文去掉 SHA256SUMS 引用）。
- `apk.yml` 的「发布到 Release」step 已不再写死 `REL_TAG`：step 内 `REL_TAG="v${V_NAME}-debug"`（仅 `main` + `vars.PUBLISH_FROM_APK == 'true'` 时跑，`-debug` 后缀不与正式 `v<versionName>` 撞车）。
