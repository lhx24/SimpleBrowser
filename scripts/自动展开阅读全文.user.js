// ==UserScript==
// @name         自动展开阅读全文
// @namespace    simpleweb/templates
// @version      1.0
// @description  自动展开 CSDN / 知乎的全文与全部回答
// @match        https://blog.csdn.net/*
// @match        https://www.zhihu.com/*
// @grant        none
// @run-at       document-end
// ==/UserScript==
(function () {
  'use strict';
  function clickFirst(cls) {
    var el = document.getElementsByClassName(cls)[0];
    if (el) el.click();
  }
  function run() {
    clickFirst('btn-readmore');
    setTimeout(function () { clickFirst('QuestionMainAction ViewAll-QuestionMainAction'); }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();