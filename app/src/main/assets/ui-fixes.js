/*
 * dsh-android 前端“手术级”样式修复（只注入，不改上游包）。
 *
 * 为什么要有这个文件：
 *   轨迹面板 `dsh-client-ui-trajectory` 的每一步是一个 **固定 38px 高的单行**（
 *   `TrajectoryCell.module.css`: `.root{height:38px}` / `.text{white-space:nowrap;
 *   overflow:hidden;text-overflow:ellipsis}`），右侧指标区还写死了 `width:320px`
 *   （4×71 + 3×12）。在手机上：
 *     · 文本区被压到几乎没有 → 全被省略号吃掉；
 *     · 高 38px 装不下换行内容 → 溢出后与下一条重叠（就是“右侧内容堆叠”）；
 *   改 rootfs 里的 dist 会在 runtime 升级时被覆盖，所以先走**注入 CSS**（方案 a）。
 *
 * 注入时机：
 *   `MainActivity` 在每次 `onPageFinished` 后评估一次；插件（统计/轨迹）是晚挂载的，
 *   所以本脚本自己装了 MutationObserver，`<style>` 被后来的 re-render 掉了会重新插回。
 *
 * 回退：删掉这个文件（或把版本号改回去）重启 App 即回到上游原样式。
 *
 * ⑤⑥（vc148）：
 *   ⑤ 插件页右上角「添加插件」双段按钮跟随浅色/深色，不再走 primary 的黑白反转；
 *   ⑥ 智能体团队提示气泡改为主题自适应、可点外关闭/×关闭、锚定 i 按钮并夹在视口内。
 *   旧 mobile-ui 的硬编码气泡只做 CSS 隐藏，避免与新版重复。
 *   vc149：触发条件收紧为「关于智能体团队协作」的 aria-label，
 *   右侧栏/分栏/更多/诊断等按钮不再触发；切页/滚动/点外部自动关闭。
 */
(function () {
  'use strict';
  var VERSION = 2;
  var STYLE_ID = 'dsh-ui-fixes';
  var css = [
    '/* ① 轨迹行：不再强高 38px，允许换行与增高 */',
    '@media (max-width: 560px) {',
    '  [data-kind] {',
    '    height: auto !important;',
    '    min-height: 38px !important;',
    '    align-items: flex-start !important;',
    '    flex-wrap: wrap !important;',
    '    row-gap: 4px !important;',
    '  }',
    '  /* ② 右侧指标区（4×71+3×12=320px）在窄屏上改为另起一行、左对齐 */',
    '  [data-kind] [class*="trailing" i] {',
    '    width: auto !important;',
    '    flex: 1 1 100% !important;',
    '    justify-content: flex-start !important;',
    '    column-gap: 10px !important;',
    '  }',
    '  /* ③ 正文：允许换行与任意位置断词，不再 ellipsis */',
    '  [data-kind] [class*="text" i] {',
    '    white-space: pre-wrap !important;',
    '    overflow: visible !important;',
    '    text-overflow: clip !important;',
    '    overflow-wrap: anywhere !important;',
    '    word-break: break-word !important;',
    '    line-height: 1.45 !important;',
    '  }',
    '}',
    '/* ④ 统计 tab 的表格同样允许换行（窄屏不横向溢出） */',
    '@media (max-width: 560px) {',
    '  [class*="stats" i] table { table-layout: auto !important; }',
    '  [class*="stats" i] td, [class*="stats" i] th {',
    '    white-space: normal !important;',
    '    overflow-wrap: anywhere !important;',
    '  }',
    '}',
    '/* ⑤ 插件页右上角「添加插件」双段按钮：跟随主题表面色，不再用黑白反转的 primary */',
    '[data-mobile] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] {',
    '  --dsw-alias-button-primary-fill: #eef0f3 !important;',
    '  --dsw-alias-button-primary-hover: #e2e6eb !important;',
    '  --dsw-alias-label-primary-foreground: #1f2329 !important;',
    '  background: #eef0f3 !important;',
    '  border: .5px solid rgba(15,17,21,.16) !important;',
    '  border-radius: 10px !important;',
    '  overflow: hidden !important;',
    '  box-shadow: none !important;',
    '}',
    '[data-mobile] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] button {',
    '  background: transparent !important;',
    '  color: #1f2329 !important;',
    '  box-shadow: none !important;',
    '}',
    '[data-mobile] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] button[aria-label="选择添加插件方式"] {',
    '  border-left: .5px solid rgba(15,17,21,.14) !important;',
    '}',
    '[data-mobile] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] button:hover:not(:disabled) {',
    '  background: rgba(15,17,21,.06) !important;',
    '}',
    '[data-mobile] [data-ds-dark-theme] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] {',
    '  --dsw-alias-button-primary-fill: #2b2b31 !important;',
    '  --dsw-alias-button-primary-hover: #34343a !important;',
    '  --dsw-alias-label-primary-foreground: #f4f4f5 !important;',
    '  background: #2b2b31 !important;',
    '  border-color: rgba(255,255,255,.16) !important;',
    '}',
    '[data-mobile] [data-ds-dark-theme] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] button {',
    '  color: #f4f4f5 !important;',
    '}',
    '[data-mobile] [data-ds-dark-theme] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] button[aria-label="选择添加插件方式"] {',
    '  border-left-color: rgba(255,255,255,.16) !important;',
    '}',
    '[data-mobile] [data-ds-dark-theme] [data-plugin-panel] [data-plugin-header-part="toolbar"] [role="group"][aria-label="添加插件"] button:hover:not(:disabled) {',
    '  background: rgba(255,255,255,.07) !important;',
    '}',
    '/* 旧版移动端自己硬编码的团队提示：隐藏，由 ui-fixes 的新气泡接管 */',
    '#mp-team-info-tip { display: none !important; }',
    '/* ⑥ 智能体团队提示气泡：跟随主题、可手动关闭、锚定 i 按钮 */',
    '#mp-team-info-tip-v2 {',
    '  position: fixed; display: none; box-sizing: border-box;',
    '  width: max-content; max-width: calc(100vw - 32px);',
    '  padding: 11px 38px 11px 14px; border-radius: 12px;',
    '  background: #fff; color: #1f2329;',
    '  border: 1px solid rgba(15,17,21,.12);',
    '  box-shadow: 0 8px 24px rgba(15,17,21,.16);',
    '  font-size: 12.5px; line-height: 18px; text-align: left;',
    '  white-space: pre-wrap; pointer-events: auto; z-index: 2147483000;',
    '}',
    '#mp-team-info-tip-v2[data-open="true"] { display: block; }',
    '#mp-team-info-tip-v2 .mp-tip-close {',
    '  position: absolute; top: 3px; right: 3px; width: 28px; height: 28px;',
    '  display: flex; align-items: center; justify-content: center;',
    '  padding: 0; border: 0; border-radius: 8px; background: transparent;',
    '  color: inherit; font: inherit; font-size: 18px; line-height: 1;',
    '  opacity: .65; cursor: pointer;',
    '}',
    '#mp-team-info-tip-v2 .mp-tip-close:hover { opacity: 1; background: rgba(15,17,21,.06); }',
    '[data-ds-dark-theme] #mp-team-info-tip-v2 {',
    '  background: #2a2a30; color: #f2f2f2;',
    '  border-color: rgba(255,255,255,.16);',
    '  box-shadow: 0 8px 24px rgba(0,0,0,.45);',
    '}',
    '[data-ds-dark-theme] #mp-team-info-tip-v2 .mp-tip-close:hover { background: rgba(255,255,255,.10); }',
  ].join('\n');
  function apply() {
    if (document.getElementById(STYLE_ID)) return;
    var el = document.createElement('style');
    el.id = STYLE_ID;
    el.setAttribute('data-version', String(VERSION));
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }
  apply();
  // 插件晚挂载 / re-render 会把 head 重建，守住它。
  try {
    var obs = new MutationObserver(function () { apply(); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* 老 WebView 无 MutationObserver：只靠一次性注入 */ }

  // ── ⑥ 智能体团队提示气泡：跟随主题 / 可手动关闭 / 锚定 i 按钮 ──
  (function () {
    if (window.__dshTeamTipV2) return;
    window.__dshTeamTipV2 = true;
    // ui-fixes 在 onPageFinished 才注入，旧 mobile-ui 的气泡可能已经跑过；
    // 旧元素由 CSS 强制隐藏，这里再置一次标记，避免热更新后它重新挂载。
    try { window.__mpTeamInfoTip = true; } catch (e) { /* 忽略 */ }
    var TIP_TEXT = '开启后 Agent 会并行派出子智能体协同处理任务，\n并在右侧展开团队面板；关闭则收起。';
    var tip = null, textEl = null, timer = 0, visible = false;
    function ensure() {
      if (tip) return tip;
      tip = document.createElement('div');
      tip.id = 'mp-team-info-tip-v2';
      tip.setAttribute('aria-live', 'polite');
      textEl = document.createElement('span');
      textEl.className = 'mp-tip-text';
      tip.appendChild(textEl);
      var close = document.createElement('button');
      close.type = 'button';
      close.className = 'mp-tip-close';
      close.setAttribute('aria-label', '关闭提示');
      close.textContent = '×';
      close.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        hide();
      });
      tip.appendChild(close);
      (document.body || document.documentElement).appendChild(tip);
      function outside(ev) {
        if (!visible) return;
        if (tip.contains(ev.target)) return;
        hide();
      }
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('touchstart', outside, true);
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' || ev.keyCode === 27) hide();
      });
      window.addEventListener('resize', hide);
      window.addEventListener('popstate', hide);
      window.addEventListener('hashchange', hide);
      document.addEventListener('visibilitychange', function () { if (document.hidden) hide(); });
      document.addEventListener('scroll', hide, true);
      return tip;
    }
    function hide() {
      if (!tip) return;
      if (timer) { clearTimeout(timer); timer = 0; }
      visible = false;
      tip.removeAttribute('data-open');
    }
    function place(anchor) {
      var vw = window.innerWidth || document.documentElement.clientWidth;
      var vh = window.innerHeight || document.documentElement.clientHeight;
      var r = tip.getBoundingClientRect();
      var a = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
      var left, top;
      if (!a || !a.width) {
        left = (vw - r.width) / 2;
        top = vh - r.height - 110;
      } else {
        left = a.left + a.width / 2 - r.width / 2;
        top = a.bottom + 8;
        if (top + r.height > vh - 12 && a.top - r.height - 8 >= 12) {
          top = a.top - r.height - 8;
        }
      }
      left = Math.max(12, Math.min(vw - r.width - 12, left));
      top = Math.max(12, Math.min(vh - r.height - 12, top));
      tip.style.left = Math.round(left) + 'px';
      tip.style.top = Math.round(top) + 'px';
    }
    function show(anchor) {
      ensure();
      textEl.textContent = TIP_TEXT;
      tip.style.visibility = 'hidden';
      tip.setAttribute('data-open', 'true');
      visible = true;
      place(anchor);
      tip.style.visibility = 'visible';
      if (timer) clearTimeout(timer);
      timer = setTimeout(hide, 8000);
    }
    function teamInfoButton(node) {
      var b = node && node.closest ? node.closest('button,[role="button"]') : null;
      if (!b) return null;
      var label = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('title') || '');
      if (!/关于|About|Acerca|À propos|Über|О совместной|Sobre|について/i.test(label)) return null;
      if (!/智能体团队协作|agent teamwork|エージェント連携|colaboración entre agentes|collaboration entre agents|Agentenzusammenarbeit|совместной работе агентов|colaboração entre agentes/i.test(label)) return null;
      return b;
    }
    document.addEventListener('click', function (ev) {
      try {
        var n = ev.target;
        if (!n) return;
        if (tip && (n === tip || tip.contains(n))) return;
        var anchor = teamInfoButton(n);
        if (!anchor) {
          // 点右侧栏 / 分栏 / 更多 / 诊断等任何非团队说明按钮：只关闭，不触发。
          if (visible) hide();
          return;
        }
        var rect = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
        if (!rect || !(rect.width > 0 && rect.width <= 52 && rect.height > 0 && rect.height <= 52)) return;
        show(anchor);
      } catch (e) { /* 旧 WebView 上任何 DOM 差异都不影响页面 */ }
    }, true);
  })();

  window.__DSH_UI_FIXES__ = VERSION;
})();
