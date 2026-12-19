# docs/plan 索引

> 进度表：[progress.md](progress.md)（每版一节，§4.x）· 发布检查单：[../agents/release-checklist.zh.md](../agents/release-checklist.zh.md)
> 当前状态（2026-12-19）：引擎 `0.3.0-rc.4` · app `0.3.0-rc.4` / vc207 · Release `v0.3.0-rc.4`（只留 APK）

## 引擎升级流水
| 文档 | 内容 |
|---|---|
| [upgrade-0.3.0-rc.1-diff.zh.md](upgrade-0.3.0-rc.1-diff.zh.md) · [features](upgrade-0.3.0-rc.1-features.zh.md) · [plan](upgrade-0.3.0-rc.1-plan.zh.md) | 0.2.2-rc.5 → 0.3.0-rc.1 |
| [upgrade-0.3.0-rc.2-plan.zh.md](upgrade-0.3.0-rc.2-plan.zh.md) | rc.1 → rc.2（vc201） |
| [upgrade-0.3.0-rc.4-diff.zh.md](upgrade-0.3.0-rc.4-diff.zh.md) · [plan](upgrade-0.3.0-rc.4-plan.zh.md) | rc.2 → rc.4（vc205 → vc206 → 正式版 v0.3.0-rc.4 / vc207） |

## 版本级修复 / 功能记录
| 文档 | 内容 |
|---|---|
| [fix-devenv-remote.zh.md](fix-devenv-remote.zh.md) | vc202：开发环境状态 / Java 安装 / 局域网远程访问 |
| [rc2-3-fixes.zh.md](rc2-3-fixes.zh.md) | vc203：局域网访问并入关于 / rustup / 诊断包手动上传 / 固定端口静默 |
| [rc2-4-about-network.zh.md](rc2-4-about-network.zh.md) | vc204：关于页「网络配置」二级入口 |
| [probe-koffi-20261213.zh.md](probe-koffi-20261213.zh.md) | koffi 真机探针报告 |

## 架构 / 历史计划
- [c-plan-and-dshgo-borrow.md](c-plan-and-dshgo-borrow.md) — 计划 v2：单运行时（PRoot/glibc）全量切换 + dsh-Go 资产吸收（**当前架构口径**）
- [proot-0.5.0-execution.md](proot-0.5.0-execution.md) · [lessons-proot-0.5.0.md](lessons-proot-0.5.0.md) · [p0-proot-feasibility.md](p0-proot-feasibility.md)
- [refactor-single-host-purge.md](refactor-single-host-purge.md) — 单宿主 + 去 Termux 重构（已完成）
- [perf-incremental.md](perf-incremental.md) — 体积 / 启动 / 增量更新
- [pa-pb-plan.md](pa-pb-plan.md) — 多线路下载 / 启动计时
- [handoff.md](handoff.md) · [handoff-new-device.md](handoff-new-device.md) — 交接手册
- [smoke/README.md](smoke/README.md) — 阶段 1 冒烟脚本说明

> 总索引：[../PLAN.md](../PLAN.md)
