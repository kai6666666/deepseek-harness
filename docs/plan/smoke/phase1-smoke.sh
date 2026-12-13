#!/system/bin/sh
# phase1-smoke.sh —— 阶段 1 冒烟（宿主侧）
# 用法（Android shell / Shizuku）：
#   sh "/storage/emulated/0/MT2/apks/deepseek harness/_smoke/phase1-smoke.sh"
# 环境变量：APP（默认 com.dsh.android）、REPO（默认工作区绝对路径）
set -u
APP=${APP:-com.dsh.android}
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
WS=${WS:-/storage/emulated/0/MT2/apks/deepseek harness}
REPO=${REPO:-$WS/deepseek-harness-0.2.2-rc.5}

[ -f "$HERE/phase1-smoke-inner.sh" ] || { echo "缺 phase1-smoke-inner.sh"; exit 9; }
cp "$HERE/phase1-smoke-inner.sh" /data/local/tmp/phase1-smoke-inner.sh || exit 9
chmod 644 /data/local/tmp/phase1-smoke-inner.sh

# 把断言需要的仓库输入暂存到 /data/local/tmp（app 可读；避免 /sdcard 绑定权限问题）
SREPO=/data/local/tmp/smoke-repo
mkdir -p "$SREPO/tools/runtime" "$SREPO/runtime" || exit 9
cp "$REPO/tools/engine-version.txt" "$SREPO/tools/" || exit 9
cp "$REPO/tools/runtime/apply-patches.py" "$SREPO/tools/runtime/" || exit 9
cp "$REPO/tools/check-engine-patch-marks.mjs" "$SREPO/tools/" 2>/dev/null
cp -r "$REPO/runtime/patches" "$SREPO/runtime/" || exit 9
chmod -R a+rX "$SREPO" 2>/dev/null

APK=$(pm path "$APP" 2>/dev/null | head -1 | sed 's/^package://')
[ -n "$APK" ] || { echo "pm path $APP 失败"; exit 9; }
NL=${APK%/base.apk}/lib/arm64
[ -f "$NL/libproot.so" ] || { echo "找不到 $NL/libproot.so"; exit 9; }

cat > /data/local/tmp/phase1-smoke-launch.sh <<'EOL'
#!/system/bin/sh
NL=$1
APP=$2
FILES=/data/user/0/$APP/files
[ -d "$FILES/runtime/rootfs" ] || { echo "找不到 rootfs"; exit 9; }
export LD_LIBRARY_PATH="$NL"
export PROOT_LOADER="$NL/libproot-loader.so"
export PROOT_TMP_DIR="$FILES/cache/proot-tmp"
export PROOT_L2S_DIR="$FILES/runtime/rootfs/root/.l2s"
mkdir -p "$PROOT_TMP_DIR"
mkdir -p "$FILES/runtime/rootfs/data/data/$APP/files" 2>/dev/null
exec "$NL/libproot.so" \
  --kill-on-exit --link2symlink --sysvipc -L -0 \
  --rootfs="$FILES/runtime/rootfs" --cwd=/tmp \
  -b /dev -b /proc -b /sys -b /system -b /apex \
  -b "$FILES/runtime/rootfs/var/lib/dsh-app/empty:/sys/fs/selinux" \
  -b "$FILES/runtime/rootfs/var/lib/dsh-app/shm:/dev/shm" \
  -b "/data/local/tmp:/data/local/tmp" \
  -b "$FILES:/data/data/$APP/files" \
  /usr/bin/env -i HOME=/root USER=root LOGNAME=root SHELL=/bin/bash \
  DSH_HOME=/root/.dsh CI=true APP="$APP" \
  PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
  LANG=C.UTF-8 TERM=dumb TMPDIR=/tmp \
  /bin/sh /data/local/tmp/phase1-smoke-inner.sh
EOL
chmod 644 /data/local/tmp/phase1-smoke-launch.sh

echo "== 阶段1冒烟：启动 PRoot =="
echo "  libdir=$NL"
run-as "$APP" sh /data/local/tmp/phase1-smoke-launch.sh "$NL" "$APP"
rc=$?
run-as "$APP" sh -c 'cat files/runtime/rootfs/tmp/smoke-report.md' > /data/local/tmp/smoke-report.md 2>/dev/null
[ -s /data/local/tmp/smoke-report.md ] && echo "  报告：/data/local/tmp/smoke-report.md"
echo "== 退出码 $rc =="
exit $rc