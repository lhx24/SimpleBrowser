// ==UserScript==
// @name         阿里图标库 CDN 添加 HTTP 按钮
// @namespace    simpleweb/templates
// @version      1.0
// @description  为图标库 CDN 链接补全 https:// 协议
// @match        https://www.iconfont.cn/manage/*manage_type=myprojects*
// @grant        none
// @run-at       document-end
// ==/UserScript==
(function () {
  'use strict';
  function addProtocol() {
    var preTags = document.getElementsByTagName('pre');
    for (var i = 0; i < preTags.length; i++) {
      preTags[i].innerText = preTags[i].innerText.replace(/\/\/at\.alicdn\.com/g, 'https://at.alicdn.com');
    }
  }
  function mount() {
    if (!document.body || document.getElementById('jw-iconfont-http')) return;
    var btn = document.createElement('div');
    btn.id = 'jw-iconfont-http';
    btn.style.cssText = 'position:fixed;top:35%;left:10px;background:#4C98F7;color:#fff;height:50px;width:50px;cursor:pointer;line-height:50px;text-align:center;border-radius:50px;z-index:2147483647;font-size:13px';
    btn.innerText = 'HTTP';
    btn.onclick = addProtocol;
    document.body.appendChild(btn);
  }
  mount();
  if (!document.body) document.addEventListener('DOMContentLoaded', mount);
})();