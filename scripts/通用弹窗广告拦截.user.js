// ==UserScript==
// @name         通用弹窗广告拦截
// @namespace    simpleweb/templates
// @version      1.0
// @description  隐藏常见弹窗/浮层广告；只影响样式，不拦截正常按钮
// @match        *://*/*
// @grant        GM_addStyle
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';
  var css = [
    '[class*="popup-ad"]',
    '[id*="popup-ad"]',
    '[class*="ad-popup"]',
    '[id*="ad-popup"]',
    '[class*="float-ad"]',
    '[id*="float-ad"]',
    '[class*="overlay-ad"]',
    '[id*="ad-overlay"]',
    '[class*="ad-modal"]',
    '[id*="ad-modal"]'
  ].join(',') + '{display:none !important;visibility:hidden !important;pointer-events:none !important;}';
  if (typeof GM_addStyle === 'function') GM_addStyle(css);
  else {
    var s = document.createElement('style'); s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
})();