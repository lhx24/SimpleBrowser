// ==UserScript==
// @name         移除页面水印
// @namespace    simpleweb/templates
// @version      1.0
// @description  移除常见网页水印
// @match        http://*/*
// @match        https://*/*
// @grant        GM_addStyle
// @grant        unsafeWindow
// @run-at       document-start
// ==/UserScript==
(function () {
  'use strict';
  var FALLBACK_CLASS = '__WATERMARK__';
  function inspect(node) {
    if (!node || !(node instanceof HTMLElement)) return false;
    if (node.classList.contains(FALLBACK_CLASS)) return true;
    if (!node.hasAttribute('style') || node.style.pointerEvents !== 'none') return false;
    if (node instanceof HTMLImageElement && node.src && node.src.indexOf('data:') === 0) {
      node.classList.add(FALLBACK_CLASS);
      return true;
    }
    if (/^url/i.test(node.style.background) || /^url/i.test(node.style.backgroundImage)) {
      node.classList.add(FALLBACK_CLASS);
      return true;
    }
    return false;
  }
  var originalObserve = MutationObserver.prototype.observe;
  MutationObserver.prototype.observe = function (target, options) {
    inspect(target);
    if (target && target.childNodes) {
      for (var i = 0; i < target.childNodes.length; i++) inspect(target.childNodes[i]);
    }
    return originalObserve.call(this, target, options);
  };
  var NativeMO = MutationObserver;
  unsafeWindow.MutationObserver = class extends NativeMO {
    constructor(callback) {
      super(function (records, obs) {
        var matched = false;
        for (var i = 0; i < records.length; i++) if (inspect(records[i].target)) matched = true;
        if (!matched) callback(records, obs);
      });
    }
  };
  var hideCss = '.' + FALLBACK_CLASS + '{opacity:0 !important;visibility:hidden !important;transform:translate(-999999px,-999999px) !important;}';
  var bgCss = [
    'div[id*="watermark"]', 'div[id*="WaterMark"]', 'div[id*="Watermark"]',
    'div[class*="watermark"]', 'div[class*="WaterMark"]', 'div[class*="Watermark"]',
    'div[style*="pointer-events"][style*="background: url"]',
    'div[style*="pointer-events"][style*="background-image: url"]',
    'div[style*="pointer-events"][style*="background:url"]',
    'div[style*="pointer-events"][style*="background-image:url"]'
  ].join(',') + '{background:transparent !important;background-color:transparent !important;background-image:none !important;}';
  if (typeof GM_addStyle === 'function') { GM_addStyle(hideCss); GM_addStyle(bgCss); }
  else {
    var s = document.createElement('style');
    s.textContent = hideCss + bgCss;
    (document.head || document.documentElement).appendChild(s);
  }
})();