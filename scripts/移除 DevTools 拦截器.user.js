// ==UserScript==
// @name         移除 DevTools 拦截器
// @namespace    simpleweb/templates
// @version      1.0
// @description  移除调试器拦截器，防止 DevTools 被检测与关闭
// @match        http://*/*
// @match        https://*/*
// @grant        unsafeWindow
// @run-at       document-start
// ==/UserScript==
(function () {
  'use strict';
  var isHooked = false;
  var InitSetInterval = unsafeWindow.setInterval;
  var InitCloseWindow = unsafeWindow.close;
  var InitFunctionConstructor = unsafeWindow.Function.prototype.constructor;
  function hookedFunctionConstructor() {
    var args = Array.prototype.slice.call(arguments);
    if (args[0] === 'debugger') return function () { isHooked = true; };
    return InitFunctionConstructor.apply(null, args);
  }
  unsafeWindow.Function.prototype.constructor = hookedFunctionConstructor;
  unsafeWindow.setInterval = function (callback, ms) {
    var rest = Array.prototype.slice.call(arguments, 2);
    if (callback && callback.toString) {
      var code = callback.toString();
      if (code.indexOf('debugger') !== -1 || code.indexOf('window.close') !== -1 || /\.ondevtool/i.test(code)) {
        isHooked = true;
        return -1;
      }
    }
    return InitSetInterval.apply(null, [callback, ms].concat(rest));
  };
  unsafeWindow.close = function () { if (isHooked) return; return InitCloseWindow.apply(this, arguments); };
})();