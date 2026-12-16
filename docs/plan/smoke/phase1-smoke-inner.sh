#!/bin/sh
# phase1-smoke-inner.sh —— 在 PRoot 内跑全部断言，输出 [OK]/[FAIL]/[SKIP] 与 Markdown 报告
APP=${APP:-com.dsh.android}
REPO=${REPO:-/data/local/tmp/smoke-repo}
ENG=$(tr -d ' \r\n' < "$REPO/tools/engine-version.txt" 2>/dev/null)
NODEBIN=/usr/local/bin/node
DSHBIN=/opt/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js
FAILS=0
OKS=0
SKIPS=0

ok()   { echo "[OK]   $*"; OKS=$((OKS+1)); }
bad()  { echo "[FAIL] $*"; FAILS=$((FAILS+1)); }
skip() { echo "[SKIP] $*"; SKIPS=$((SKIPS+1)); }

echo "== 0. 环境 =="
echo "  repo=$REPO"
echo "  engine-version.txt=$ENG"
NODE_ACT=$("$NODEBIN" -v 2>/dev/null)
echo "  node=$NODE_ACT  arch=$("$NODEBIN" -p 'process.arch' 2>/dev/null)  glibc=$("$NODEBIN" -p 'process.report.getReport().header.glibcVersionRuntime' 2>/dev/null)"
if [ -d /root/.dsh/profiles ]; then BOOTED=1; else BOOTED=0; fi
echo "  booted=$BOOTED（1=这套 rootfs 已被 App 跑过，Kotlin 侧会重写引擎锚点）"
[ -n "$ENG" ] || bad "读不到 tools/engine-version.txt"

echo "== 1. Node 下限（^24.22.3） =="
if "$NODEBIN" -e 'const [a,b]=process.argv.slice(1);const p=s=>s.replace(/^v/,"").split(".").map(Number);const[x,y]=[p(a),p(b)];const ge=x[0]>y[0]||(x[0]===y[0]&&(x[1]>y[1]||(x[1]===y[1]&&x[2]>=y[2])));process.exit(ge?0:1)' "$NODE_ACT" "24.22.3" 2>/dev/null; then
  ok "node $NODE_ACT ≥ 24.22.3"
else
  bad "node $NODE_ACT < 24.22.3（新引擎 engines.node 要求）"
fi

echo "== 2. 引擎版本 =="
if [ -f "$DSHBIN" ]; then
  ACT=$("$NODEBIN" "$DSHBIN" --version 2>&1 | tail -1 | tr -d ' \r')
  if [ "$ACT" = "$ENG" ]; then ok "dsh --version = $ACT"; else bad "dsh --version = $ACT，期望 $ENG"; fi
else
  bad "缺 $DSHBIN"
fi

echo "== 3. --dump-config 契约 =="
if [ -f "$DSHBIN" ]; then
  timeout 180 "$NODEBIN" "$DSHBIN" --profile web --dump-config > /tmp/dump.txt 2>&1
  if grep -qi 'invalid plugin' /tmp/dump.txt; then bad "dump-config 出现 invalid plugin"; else ok "dump-config 无 invalid plugin"; fi
  for n in tool-registry-native tool-registry-ptc session-data-persisted; do
    if grep -q "id: $n" /tmp/dump.txt; then ok "含新行 $n"; else bad "缺新行 $n"; fi
  done
  for o in tool-executor dsh-environment; do
    if grep -q "$o" /tmp/dump.txt; then bad "仍出现旧行 $o"; else ok "无旧行 $o"; fi
  done
  if grep -Fq 'id: ui-cua' /tmp/dump.txt && grep -Fq "process.platform !== 'darwin' && process.platform !== 'win32'" /tmp/dump.txt; then
    ok "cua.patch 在且 ui-cua 带非 darwin/win32 disabled"
  else
    bad "缺 cua.patch / ui-cua 平台禁用表达式"
  fi
  if grep -Fq 'id: cua-runtime' /tmp/dump.txt; then ok "cua-runtime 组在 dump-config"; else bad "缺 cua-runtime 组"; fi
  if [ -f /opt/dsh/node_modules/@deepseek-ai/dsh-cua/package.json ] && [ -f /opt/dsh/node_modules/@deepseek-ai/dsh-cua-windows/package.json ]; then
    ok "cua 包已装（含 linux 可选 dsh-cua-windows）"
  else
    bad "缺 dsh-cua / dsh-cua-windows 包"
  fi
else
  skip "dump-config（引擎未就位）"
fi

echo "== 4. pins.json 段 =="
if [ -n "$ENG" ] && "$NODEBIN" -e 'const fs=require("fs");const [f,v]=process.argv.slice(1);const d=JSON.parse(fs.readFileSync(f,"utf8")).patches;const miss=Object.keys(d).filter(k=>!(v in d[k]));if(miss.length){console.log("缺段: "+miss.join(","));process.exit(1)}console.log("6 个补丁均有 "+v+" 段")' "$REPO/runtime/patches/pins.json" "$ENG" 2>&1; then
  ok "pins.json 含全部补丁的 $ENG 段"
else
  bad "pins.json 缺 $ENG 段（见上）"
fi

echo "== 5. 补丁三态校验（apply-patches --check） =="
if [ "$BOOTED" = "1" ] && [ "${STRICT_BUILD_PATCHES:-0}" != "1" ]; then
  skip "构建期断言：这套 rootfs 已被 App 跑过，Kotlin 侧会重写引擎锚点，pins 哈希只在构建产物上成立（构建机跑时设 STRICT_BUILD_PATCHES=1）"
elif [ -n "$ENG" ]; then
  POUT=$(python3 "$REPO/tools/runtime/apply-patches.py" \
      --prefix /opt/dsh --dsh-version "$ENG" --patches "$REPO/runtime/patches" \
      --check --require-version 2>&1)
  PRC=$?
  echo "$POUT" | tail -12
  [ "$PRC" -eq 0 ] && ok "apply-patches 全部命中" || bad "apply-patches 有未命中项（rc=$PRC）"
else
  skip "apply-patches（读不到引擎版本）"
fi

echo "== 6. 补丁标记（check-engine-patch-marks） =="
if [ "$BOOTED" != "1" ]; then
  skip "补丁标记：脚本头部写明「上机后」核对，这套 rootfs 还没被 App 启动过"
elif [ -f "$REPO/tools/check-engine-patch-marks.mjs" ]; then
  MOUT=$("$NODEBIN" "$REPO/tools/check-engine-patch-marks.mjs" /opt/dsh 2>&1)
  MRC=$?
  echo "$MOUT" | tail -12
  [ "$MRC" -eq 0 ] && ok "补丁标记全命中" || bad "补丁标记有缺失（rc=$MRC；rc.5 阶段预期失败）"
else
  skip "check-engine-patch-marks.mjs 不存在"
fi

echo "== 7. manifest.json 一致性 =="
MAN=/data/data/$APP/files/runtime/manifest.json
if [ -f "$MAN" ]; then
  if "$NODEBIN" -e 'const fs=require("fs");const [f,e,n]=process.argv.slice(1);const s=JSON.parse(fs.readFileSync(f,"utf8")).runtimeVersion||"";const need=["dsh"+e,"node"+n.replace(/^v/,"")];const miss=need.filter(x=>!s.includes(x));if(miss.length){console.log("runtimeVersion="+s);console.log("缺: "+miss.join(","));process.exit(1)}console.log("runtimeVersion="+s)' "$MAN" "$ENG" "$NODE_ACT" 2>&1; then
    ok "manifest.runtimeVersion 与引擎/Node 对齐"
  else
    bad "manifest.runtimeVersion 不匹配（重新出包即可，属预期）"
  fi
else
  skip "manifest.json 不可读（$MAN）"
fi

echo "== 8. 内置插件加载面 =="
if [ -d /root/.dsh/profiles/web ]; then
  OUT=$(timeout 180 "$NODEBIN" "$DSHBIN" plugin --profile web list 2>&1 | tail -40)
  echo "$OUT" | grep -qi 'skipping' && bad "plugin list 出现 skipping" || ok "plugin list 无 skipping"
  echo "$OUT" | grep -qi 'incompatible' && bad "plugin list 出现 incompatible" || ok "plugin list 无 incompatible"
else
  skip "profile web 不存在（清装后首次启动再跑）"
fi

echo "== 9. 汇总 =="
echo "  OK=$OKS FAIL=$FAILS SKIP=$SKIPS"

REPORT=/tmp/smoke-report.md
{
  echo "# 阶段1冒烟报告（$(date '+%F %T')）"
  echo
  echo "- node: \`$NODE_ACT\`（下限 24.22.3）"
  echo "- engine-version.txt: \`$ENG\`"
  echo "- 结果: **OK=$OKS / FAIL=$FAILS / SKIP=$SKIPS**"
  echo "- 退出码: \`$FAILS\`（0=PASS）"
} > "$REPORT" 2>/dev/null
echo "  报告: $REPORT"

[ "$FAILS" -eq 0 ] && echo "SMOKE=PASS" || echo "SMOKE=FAIL"
exit "$FAILS"