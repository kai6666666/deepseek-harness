# vc204：关于页「网络配置」二级入口（2026-12-19）

基线：`c5ea0c7`（vc203）；目标：`0.3.0-rc.2-4 / vc204`，mobile-ui `1.1.0-256`。

## 确认口径
- 关于主页在「允许预发布版」后面新增一行「📡 网络配置 ›」，样式与「更新日志」一致。
- 点击进入二级子页：顶部返回「‹ 网络配置」，内部保留「局域网访问」卡片（IP/状态/开关/说明/自动重启提示）。
- 关于主页不再直接平铺局域网卡片；不改变原生桥接与引擎逻辑。

## 实现
- `MP_ABOUT_ZH/EN` 新增 `network` 文案。
- `mpAboutSection` 第一张卡片在 `pre` 行后插入 `row("net", "📡", …, () => setView("network"), chev, true)`。
- 移除关于主页的 `e(mpLanAccessCard)`；新增 `networkView` 子页并接入 `return view === "logs" ? … : (view === "network" ? … : mainView)`。
- 版本三处同源 bump `1.1.0-256`，app `0.3.0-rc.2-4/vc204`。
