import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 给 @deepseek-ai/dsh-client-ui-context-menu 打「菜单兜底」补丁。
 *
 * 上游行为：某个注册者的 resolve 抛出/超时 → 它那几项直接不进菜单，也不通知任何人
 *          → 一张七项菜单可能只剩两项。
 *
 * 补丁后：resolve 的异常/拒绝 → 查 window.__dshMenuFallback[<注册 id>] → 用兜底项补上。
 *          兜底表由 dsh-android-mobile 插件安装（open-in-app.file / file-actions.file）。
 *
 * 用法：node tools/patch-context-menu-fallback.mjs <assets/runtime 目录>
 * 锚点没命中就 exit 1 —— 绝不静默失效。
 */

const MARK = '__dshMenuFallback';
const ANCHOR = 'resolve:(target,signal)=>input.resolve(target.value,signal)';
const FALLBACK =
  'const t=typeof window!=="undefined"?window.' + MARK + ':null;' +
  'const f=t&&t[input.id];' +
  'if(f){try{console.warn("[dsh-menu] "+input.id+" resolve 失败，用兜底项",e)}catch(_){}' +
  'try{return Promise.resolve(f(target.value))}catch(_){return []}}' +
  'return [];';

const PATCHED =
  'resolve:(target,signal)=>{' +
  'try{' +
  'const r=input.resolve(target.value,signal);' +
  'if(!(r&&typeof r.then==="function"))return r;' +
  'return r.catch(e=>{' + FALLBACK + '});' +
  '}catch(e){' + FALLBACK + '}}';

function findTargets(dir, out) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    const full = join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (!st.isDirectory()) continue;
    if (name === 'node_modules') {
      const candidate = join(full, '@deepseek-ai/dsh-client-ui-context-menu/lib/client.js');
      try { if (statSync(candidate).isFile()) out.push(candidate); } catch { /* 没这个包 */ }
    }
    findTargets(full, out);
  }
  return out;
}

export { PATCHED, ANCHOR, MARK };

function main() {
const root = process.argv[2];
if (!root) {
  console.error('用法: node tools/patch-context-menu-fallback.mjs <assets/runtime 目录>');
  process.exit(1);
}

const targets = findTargets(root, []);
if (targets.length === 0) {
  console.error(`[patch] 在 ${root} 下没找到 dsh-client-ui-context-menu/lib/client.js`);
  process.exit(1);
}

let changed = 0;
for (const file of targets) {
  const src = readFileSync(file, 'utf8');
  if (src.includes(MARK)) { console.log(`[patch] 已打过，跳过: ${file}`); continue; }
  if (!src.includes(ANCHOR)) {
    console.error(`[patch] 锚点没命中，runtime 可能换版本了: ${file}`);
    console.error(`[patch] 期望锚点: ${ANCHOR}`);
    process.exit(1);
  }
  writeFileSync(file, src.replace(ANCHOR, PATCHED), 'utf8');
  console.log(`[patch] 已打: ${file}`);
  changed += 1;
}
console.log(`[patch] done, ${changed} file(s) patched`);
}

if (process.argv[2]) main();
