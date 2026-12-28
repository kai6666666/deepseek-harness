#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

const engine = process.argv[2]
if (!engine || !fs.existsSync(engine)) {
  console.error('用法: node tools/check-preset-razor.mjs <engineDir>')
  process.exit(2)
}
const yml = fs.readFileSync('preset-razor-plugin/dsh-preset-razor/cordis.patch.yml', 'utf8')
const names = [...new Set([...yml.matchAll(/name:\s*['"]?(@deepseek-ai\/[\w\-/.]+)/g)].map((m) => m[1]))]
let bad = 0
for (const ref of names.sort()) {
  const parts = ref.split('/')
  const pkg = parts.slice(0, 2).join('/')
  const sub = parts.length > 2 ? './' + parts.slice(2).join('/') : '.'
  const pj = path.join(engine, 'node_modules', pkg, 'package.json')
  if (!fs.existsSync(pj)) {
    console.log('❌ MISSING PKG:', ref)
    bad++
    continue
  }
  const d = JSON.parse(fs.readFileSync(pj, 'utf8'))
  if (sub !== '.') {
    const ex = d.exports || {}
    const keys = typeof ex === 'object' ? Object.keys(ex) : []
    const ok = keys.includes(sub) || keys.some((k) => k.includes('*') && sub.startsWith(k.split('*')[0]))
    if (!ok) {
      console.log('❌ MISSING EXPORT:', ref, 'in', pkg)
      bad++
      continue
    }
  }
  console.log('✅', ref)
}
console.log(`----\n共 ${names.length} 项，失败 ${bad} 项`)
process.exit(bad === 0 ? 0 : 1)
