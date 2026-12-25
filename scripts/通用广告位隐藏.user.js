// ==UserScript==
// @name         通用广告位隐藏
// @namespace    simpleweb/templates
// @version      1.0
// @description  隐藏常见横幅广告、广告 iframe 与推广位
// @match        *://*/*
// @grant        GM_addStyle
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';
  var css = [
    '[class*="advertisement"]',
    '[id*="advertisement"]',
    '[class*="ad-banner"]',
    '[id*="ad-banner"]',
    '[class*="ads-container"]',
    '[id*="ads-container"]',
    'iframe[src*="doubleclick"]',
    'iframe[src*="googleads"]',
    'iframe[src*="adservice"]'
  ].join(',') + '{display:none !important;visibility:hidden !important;height:0 !important;overflow:hidden !important;}';
  if (typeof GM_addStyle === 'function') GM_addStyle(css);
  else {
    var s = document.createElement('style'); s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
})();