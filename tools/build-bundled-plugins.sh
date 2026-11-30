#!/usr/bin/env bash
# build-bundled-plugins.sh —— 把三个随包插件打成 npm 风格 tgz + manifest
#
# 产物：
#   app/src/main/assets/bundled-plugins/<name>-<version>.tgz   （package/ 顶层）
#   app/src/main/assets/bundled-plugins/manifest.json
#
# 为什么是 tgz 而不是解压目录：
#   运行时用 `dsh plugin --profile web add file:<tgz>` 安装，
#   之后归 pnpm / 官方插件页管理（启停、卸载、升级）。
#
# 判据：每个 tgz 必须含 package/package.json 与 package/lib/index.js，
#       manifest 的 sha256 与文件逐字节一致。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${BUNDLED_OUT:-$ROOT/app/src/main/assets/bundled-plugins}"

python3 - "$ROOT" "$OUT" <<'PY'
import gzip, hashlib, json, os, sys, tarfile, time
root, out = sys.argv[1], sys.argv[2]
specs = [
    ("dsh-android-market",    os.path.join(root, "market-plugin/dsh-android-market")),
    ("dsh-agnes-multimodal",  os.path.join(root, "agnes-multimodal-plugin/dsh-agnes-multimodal")),
    ("dsh-app-pet",           os.path.join(root, "third_party/dsh-app-pet")),
]
SKIP_DIRS = {"node_modules", ".git", ".github", "test", "tests", "__tests__", ".dsh"}
SKIP_FILES = {".DS_Store"}

os.makedirs(out, exist_ok=True)
entries = []
for name, src in specs:
    pkg_path = os.path.join(src, "package.json")
    if not os.path.isfile(pkg_path):
        sys.exit(f"❌ {name}: 缺少 package.json ({src})")
    pkg = json.load(open(pkg_path, encoding="utf-8"))
    version = str(pkg.get("version") or "").strip()
    if not version:
        sys.exit(f"❌ {name}: package.json 没有 version")
    tgz_name = f"{name}-{version}.tgz"
    tgz_path = os.path.join(out, tgz_name)

    files = []
    for base, dirs, names in os.walk(src):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for fn in sorted(names):
            if fn in SKIP_FILES:
                continue
            full = os.path.join(base, fn)
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            if rel.startswith("."):
                continue
            files.append(rel)
    if "package.json" not in files or "lib/index.js" not in files:
        sys.exit(f"❌ {name}: 包内缺 package.json / lib/index.js")

    # 固定 mtime，保证同内容重复打包 sha256 稳定
    # gzip 头默认写当前时间，会让同内容 tgz 每次 sha256 不同。
    # mtime=0 + filename="" 让压缩头固定；tar 内每个 entry 也固定 mtime。
    with open(tgz_path, "wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=9) as gz:
            with tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tf:
                dirs_done = set()
                for rel in files:
                    parts = rel.split("/")[:-1]
                    acc = ""
                    for part in parts:
                        acc = (acc + "/" + part) if acc else part
                        arc = "package/" + acc
                        if arc in dirs_done:
                            continue
                        ti = tarfile.TarInfo(arc)
                        ti.type = tarfile.DIRTYPE
                        ti.mode = 0o755
                        ti.mtime = 1700000000
                        tf.addfile(ti)
                        dirs_done.add(arc)
                    full = os.path.join(src, rel)
                    ti = tarfile.TarInfo("package/" + rel)
                    ti.size = os.path.getsize(full)
                    ti.mode = 0o755 if rel.startswith("bin/") else 0o644
                    ti.mtime = 1700000000
                    with open(full, "rb") as fh:
                        tf.addfile(ti, fh)

    digest = hashlib.sha256(open(tgz_path, "rb").read()).hexdigest()
    entries.append({
        "name": name,
        "version": version,
        "file": tgz_name,
        "sha256": digest,
        "default": True,
        "license": str(pkg.get("license") or ""),
    })
    print(f"   {tgz_name}  {os.path.getsize(tgz_path)} B  sha256={digest[:16]}…")

manifest = {
    "schema": 1,
    "profile": "web",
    "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    "plugins": entries,
}
with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8") as fh:
    json.dump(manifest, fh, ensure_ascii=False, indent=2)
    fh.write("\n")
print(f"== {len(entries)} 个插件 → {out}")
PY

ls -lh "$OUT"
