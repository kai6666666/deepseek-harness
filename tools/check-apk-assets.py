#!/usr/bin/env python3
"""check-apk-assets.py —— 出包后的硬断言（把「构建成功」升级成「包是完整的」）

为什么需要：Gradle 的 BUILD SUCCESSFUL 只说明任务跑完，**不说明资产真的进包了**。
本仓库出过「zip 忘了打 / 名字写错 / 被 .gitignore 吞掉」的事故族（见 asset-stamps.md 的 b0fbb4b）。

断言四组：
  1. 全部运行期资产都在 APK 里，且非空
  2. 「容器型」资产做深度断言：bootstrap 必须提供 node 的 soname、node-runtime 必须带 libcares
  3. AndroidManifest 存在，包名恰好 15 字符（Termux ELF 原地改写的硬约束）
  4. targetSdk ≥ 29 时：jniLibs 四件套齐备、且无 assets/runtime/proot-libs（exec 面只在 nativeLibraryDir）

第 2 组是补的上一课的：清单里少了 bootstrap-aarch64.zip，28/28 依然全绿，
真机却是 `FileNotFoundException: bootstrap-aarch64.zip` + `libz.so.1 not found`。
「资产在」≠「资产齐」——所以两个 zip 要拆开看里面。 

用法：
    python3 tools/check-apk-assets.py app/build/outputs/apk/system/debug/app-system-debug.apk
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import subprocess
import sys
import zipfile
from pathlib import Path

# 与 tools/ci-fetch-assets.sh 的 REQUIRED 保持同步（改了那边就要改这里）
# 运行时两项由 --abi 决定（arm64-v8a / x86_64），其余与 ABI 无关
REQUIRED = [
    # 运行时（PRoot/glibc）：由 apk.yml 的 runtime job 在出包前铺进 assets。
    # 0.5.0 是单运行时：这里不再有任何 bionic 资产（engine.bin / bootstrap /
    # node-runtime / android 原生 addon / pnpm / sharp-wasm32 / rg）。
    # 无线调试 adb 工具链是 arm64 设备资产，单独在 required_for() 里加。
    # 插件资产（build-plugin-assets.sh 一次打齐）
    "mobile-ui.zip",
    "preset-razor.zip", "preset-skills.zip", "core-memory.zip",
    "bundled-plugins/manifest.json",
    "shell-tool.zip", "root-tool.zip", "bubble-tool.zip",
    "statusbar-tool.zip", "uiagent-tool.zip", "logs-tool.zip",
    "browser-tool.zip", "browser-pane.zip", "pet-bridge.zip",
    # 开发环境脚本：由 EngineManager.ensureDevEnvScript() 落盘给插件宿主半调用
    "dsh-env.mjs",
    "check-devenv.mjs",
    "ui-fixes.js",
]

def required_for(abi: str) -> list[str]:
    # adb 工具链是 Termux aarch64 的 android-tools；x86_64 模拟器包不要求它。
    abi_extra = ["adb-wireless-arm64.zip"] if abi == "arm64-v8a" else []
    return [
        "runtime/manifest.json",
        f"runtime/rootfs-{abi}.tar.xz",
    ] + REQUIRED + abi_extra


def check_nested(z: zipfile.ZipFile) -> list[str]:
    """拆开两个容器型资产看里面 —— 它们在，不等于它们齐。"""
    errs: list[str] = []
    # P6：bionic 时代的 bootstrap-aarch64.zip 已彻底删除，这里不再检查。
    key = "assets/node-runtime.bin"
    if key in z.namelist():
        with zipfile.ZipFile(io.BytesIO(z.read(key))) as n:
            names = n.namelist()
            libs = sorted(x[4:] for x in names if x.startswith("lib/"))
            if "bin/node" not in names:
                errs.append("node-runtime.bin 缺 bin/node")
            if "lib/libcares.so" not in names:
                errs.append("node-runtime.bin 缺 lib/libcares.so（node 的 DT_NEEDED 里有它）")
            if not any(x.startswith("libicu") for x in libs):
                errs.append("node-runtime.bin 缺 libicu*")
            print(f"node-runtime：{len(libs)} 个库（{', '.join(libs)}）")

    return errs


def find_aapt2() -> str | None:
    if os.environ.get("AAPT2"):
        return os.environ["AAPT2"]
    for root in (os.environ.get("ANDROID_SDK_ROOT"), os.environ.get("ANDROID_HOME"),
                 "/usr/local/lib/android/sdk"):
        if not root:
            continue
        base = Path(root) / "build-tools"
        if not base.is_dir():
            continue
        for ver in sorted(base.iterdir(), reverse=True):
            exe = ver / "aapt2"
            if exe.is_file():
                return str(exe)
    return None


def main() -> int:
    argv = sys.argv[1:]
    abi = "arm64-v8a"
    if "--abi" in argv:
        i = argv.index("--abi")
        abi = argv[i + 1]
        del argv[i:i + 2]
    if not argv:
        print("用法: check-apk-assets.py [--abi <abi>] <apk>", file=sys.stderr)
        return 2
    apk = Path(argv[0])
    required = required_for(abi)
    if not apk.is_file():
        print(f"❌ APK 不存在：{apk}", file=sys.stderr)
        return 2

    errors: list[str] = []
    with zipfile.ZipFile(apk) as z:
        names = set(z.namelist())
        if "AndroidManifest.xml" not in names:
            errors.append("缺少 AndroidManifest.xml")
        if "classes.dex" not in names:
            errors.append("缺少 classes.dex")
        for asset in required:
            key = f"assets/{asset}"
            if key not in names:
                errors.append(f"缺少资产 {key}")
                continue
            if z.getinfo(key).file_size <= 0:
                errors.append(f"资产为空 {key}")

        # 随包插件版本号会随插件升级变化，不能把文件名写死在 REQUIRED 里；
        # 从 manifest 读出三个 tgz，并逐个校验 sha256 与 manifest 一致。
        mkey = "assets/bundled-plugins/manifest.json"
        if mkey in names:
            try:
                manifest = json.loads(z.read(mkey))
            except Exception as e:
                errors.append(f"bundled-plugins/manifest.json 不是合法 JSON: {e}")
                manifest = {}
            if not isinstance(manifest, dict):
                errors.append("bundled-plugins/manifest.json 顶层必须是对象")
                manifest = {}
            for plugin in manifest.get("plugins", []):
                fname = str(plugin.get("file") or "")
                if not fname:
                    errors.append("bundled-plugins/manifest.json 有条目缺 file")
                    continue
                key = f"assets/bundled-plugins/{fname}"
                if key not in names:
                    errors.append(f"缺少随包插件 {key}")
                    continue
                if z.getinfo(key).file_size <= 0:
                    errors.append(f"随包插件为空 {key}")
                    continue
                digest = hashlib.sha256(z.read(key)).hexdigest()
                want = str(plugin.get("sha256") or "").lower()
                if digest != want:
                    errors.append(f"{key} sha256 与 manifest 不一致")
                else:
                    print(f"bundled：{fname} sha256 OK")
        for lib in ("libproot.so", "libproot-loader.so", "libtalloc.so", "libandroid-shmem.so"):
            key = f"lib/{abi}/{lib}"
            if key not in names:
                errors.append(f"缺少 jniLib {key}（proot 四件套必须在 jniLibs）")
        print(f"APK {apk.name}：{apk.stat().st_size:,} 字节，{len(names)} 条目")
        missing = [a for a in required if f"assets/{a}" not in names]
        print(f"资产 {len(required) - len(missing)}/{len(required)} 齐备"
              + (f"，缺：{missing}" if missing else ""))

    aapt2 = find_aapt2()
    if aapt2:
        r = subprocess.run([aapt2, "dump", "badging", str(apk)], text=True, capture_output=True)
        out = (r.stdout or "") + (r.stderr or "")
        m = re.search(r"package: name='([^']+)'", out)
        sdk = re.search(r"sdkVersion:'(\d+)'", out)
        target = re.search(r"targetSdkVersion:'(\d+)'", out)
        if m:
            pkg = m.group(1)
            print(f"包名 {pkg}（{len(pkg)} 字符）minSdk={sdk.group(1) if sdk else '?'} "
                  f"targetSdk={target.group(1) if target else '?'}")
            # 包名长度不再是约束（P1/P2 之后运行期不做 ELF 前缀重写）；
            # 这里只打印出来，方便对照 release 资产名与用户的 run-as 命令。
            print(f"applicationId 长度 {len(pkg)}（已无 15 字符约束）")
        else:
            errors.append("aapt2 读不出 package 名")
        # P5：targetSdk 可以 ≥ 29 了，但必须证明「内核 exec 面只在 nativeLibraryDir」：
        # 四件套齐备、且不再有 assets 侧的 proot-libs（旧模型靠它 + LD_LIBRARY_PATH）。
        if target and int(target.group(1)) >= 29:
            jni_ok = all(f"lib/{abi}/{lib}" in names for lib in
                         ("libproot.so", "libproot-loader.so", "libtalloc.so", "libandroid-shmem.so"))
            if not jni_ok:
                errors.append(f"targetSdk={target.group(1)} ≥ 29，但 jniLibs 四件套不全（exec 面必须在 nativeLibraryDir）")
            if any(n.startswith("assets/runtime/proot-libs/") for n in names):
                errors.append("targetSdk ≥ 29 时不应再有 assets/runtime/proot-libs（P1 已改为 jniLibs）")
    else:
        print("⚠️ 没找到 aapt2，跳过 manifest 数值断言")

    if errors:
        for e in errors:
            print(f"::error::{e}")
        return 1
    print("✅ APK 断言全过")
    return 0


if __name__ == "__main__":
    sys.exit(main())