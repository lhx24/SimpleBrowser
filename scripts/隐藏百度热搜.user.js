// ==UserScript==
// @name         隐藏百度热搜
// @namespace    jianwang
// @version      1.0
// @description  隐藏百度首页与搜索结果页的「百度热搜 / 热搜榜」，页面更清爽
// @match        https://www.baidu.com/*
// @match        https://*.baidu.com/*
// @grant        GM_addStyle
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  // 1) 已知热搜容器：直接 CSS 干掉，避免闪现
  var SELECTORS = [
    '#hotsearch-content-wrapper',
    '.hotsearch-content-wrapper',
    '#hotsearch',
    '.s-hotsearch-wrapper',
    '.s-hotsearch-title',
    '.hotsearch-item',
    '.hotsearch-title',
    '.cr-hotsearch',
    '[id^="hotsearch"]',
    '[class*="hotsearch-content"]',
    '[class*="hotsearch-item"]',
    '[class*="hot-search"]',
    '[class*="hotSearch"]'
  ];
  var CSS = SELECTORS.join(',') + '{display:none !important;visibility:hidden !important;height:0 !important;overflow:hidden !important;}';
  if (typeof GM_addStyle === 'function') GM_addStyle(CSS);
  else {
    var st = document.createElement('style');
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  // 2) 文案兜底：热搜模块是异步渲染的，按「百度热搜 / 热搜榜」标题向上找容器
  var TITLE_RE = /^(百度热搜|热搜榜|实时热搜|热点榜|百度热点)$/;
  var TAG = 'data-jw-hide-hot';

  function isCandidate(el) {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.hasAttribute(TAG)) return false;
    var r;
    try { r = el.getBoundingClientRect(); } catch (e) { return false; }
    // 只隐藏侧栏/卡片级别的容器，避免误伤整页主体
    if (!r.width || !r.height) return false;
    if (r.width > window.innerWidth * 0.75) return false;
    if (r.height > window.innerHeight * 0.9) return false;
    return true;
  }

  function hideByTitle(root) {
    var nodes = (root || document).querySelectorAll('*');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.children.length || el.hasAttribute(TAG)) continue;
      var txt = (el.textContent || '').trim();
      if (!TITLE_RE.test(txt)) continue;
      var box = el.parentElement;
      // 向上最多 5 层，找到第一个成块的容器
      for (var k = 0; k < 5 && box; k++, box = box.parentElement) {
        if (!isCandidate(box)) continue;
        box.setAttribute(TAG, '1');
        box.style.setProperty('display', 'none', 'important');
        break;
      }
    }
  }

  function sweep() {
    try { hideByTitle(document); } catch (e) { /* 忽略单次异常 */ }
  }

  // 3) 持续监听 DOM 变化（百度是 SPA，切换关键词不会整页刷新）
  var pending = false;
  var observer = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; sweep(); }, 80);
  });
  observer.observe(document.documentElement || document, { childList: true, subtree: true });

  sweep();
  // 兜底轮询，应付 iframe / 延迟接口返回
  setInterval(sweep, 2000);
})();
