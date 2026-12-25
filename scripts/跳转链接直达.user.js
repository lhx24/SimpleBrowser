// ==UserScript==
// @name         跳转链接直达
// @namespace    simpleweb/templates
// @version      1.0
// @description  跳过搜索与社区跳转确认页，直达目标网址
// @match        *://*.google.com/*
// @match        *://*.google.com.cn/*
// @match        *://*.google.com.hk/*
// @match        *://link.zhihu.com/*
// @match        *://link.csdn.net/*
// @match        *://link.juejin.cn/*
// @match        *://www.jianshu.com/go-wild/*
// @match        *://mail.qq.com/cgi-bin/readtemplate/*
// @grant        unsafeWindow
// @run-at       document-start
// ==/UserScript==
(function () {
  'use strict';
  var href = location.href;
  function go(url) {
    try { url = decodeURIComponent(url || ''); } catch (e) { return; }
    if (/^https?:\/\//i.test(url)) location.href = url;
  }
  if (/google/.test(href)) {
    var scholar = location.host.indexOf('scholar') === 0;
    var selector = scholar ? '#gs_bdy_ccl .gs_rt a' : '#res a';
    function mark() {
      var links = document.querySelectorAll(selector);
      for (var i = 0; i < links.length; i++) links[i].setAttribute('target', '_blank');
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark);
    else mark();
    return;
  }
  var params;
  try { params = new URL(href).searchParams; } catch (e) { return; }
  if (/link\.zhihu|link\.csdn/.test(href)) go(params.get('target'));
  else if (/link\.juejin/.test(href)) go(params.get('target'));
  else if (/jianshu\.com\/go-wild/.test(href)) go(params.get('url'));
  else if (/mail\.qq/.test(href)) go(params.get('gourl'));
})();