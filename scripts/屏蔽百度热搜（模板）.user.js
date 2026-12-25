// ==UserScript==
// @name         屏蔽百度热搜（模板）
// @namespace    simpleweb/templates
// @version      1.0
// @description  隐藏百度热搜/热搜榜卡片
// @match        https://www.baidu.com/*
// @match        https://*.baidu.com/*
// @grant        GM_addStyle
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';
  var css = [
    '#s-hotsearch-wrapper',
    '.s-hotsearch-wrapper',
    '#hotsearch-content-wrapper',
    '.hotsearch-content-wrapper',
    '.hotsearch-item',
    '[class*="hotsearch-content"]'
  ].join(',') + '{display:none !important;visibility:hidden !important;height:0 !important;overflow:hidden !important;}';
  if (typeof GM_addStyle === 'function') GM_addStyle(css);
  else {
    var s = document.createElement('style'); s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  var titleRe = /^(百度热搜|热搜榜|实时热搜|百度热点)$/;
  function sweep() {
    var nodes = document.querySelectorAll('div,section,aside');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute('data-sw-hide-hot') === '1') continue;
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.width > window.innerWidth * 0.75) continue;
      var kids = el.querySelectorAll('*');
      for (var j = 0; j < kids.length; j++) {
        var k = kids[j];
        if (k.children.length) continue;
        if (titleRe.test((k.textContent || '').trim())) {
          el.setAttribute('data-sw-hide-hot', '1');
          el.style.setProperty('display', 'none', 'important');
          break;
        }
      }
    }
  }
  var pending = false;
  var ob = new MutationObserver(function () {
    if (pending) return; pending = true;
    setTimeout(function () { pending = false; sweep(); }, 100);
  });
  ob.observe(document.documentElement || document, { childList: true, subtree: true });
  sweep();
})();