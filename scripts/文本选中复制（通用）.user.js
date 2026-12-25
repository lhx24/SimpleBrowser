// ==UserScript==
// @name         文本选中复制（通用）
// @namespace    simpleweb/templates
// @version      1.0
// @description  解除网站不允许复制/右键/键盘的限制，状态自动保存
// @match        http://*/*
// @match        https://*/*
// @grant        GM_notification
// @run-at       document-end
// ==/UserScript==
(function () {
  'use strict';
  var PREFIX = 'copy-currency--';
  var css = '.__copy-currency-container{background-color:#4c98f7;border-radius:3px;bottom:0;display:flex;flex-direction:column;left:-150px;position:fixed;transition:all .3s;width:150px;z-index:2147483647}' +
    '.__copy-currency-container:before{background-color:#4c98f7;border-radius:20px;content:"";cursor:pointer;height:20px;position:absolute;right:-6px;top:calc(50% - 10px);width:20px}' +
    '.__copy-currency-container:hover{left:0}' +
    '.__copy-currency-container>.__copy-currency-button{border:1px solid #fff;border-radius:3px;color:#fff!important;cursor:pointer;font-size:12px!important;margin:5px;padding:5px 3px;text-align:center;user-select:none}';
  if (typeof GM_addStyle === 'function') GM_addStyle(css);
  else {
    var st = document.createElement('style'); st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  function insertCSS(id, text) {
    if (document.getElementById(id)) return;
    var s = document.createElement('style'); s.id = id; s.textContent = text;
    (document.body || document.documentElement).appendChild(s);
  }
  function removeCSS(id) { var s = document.getElementById(id); if (s) s.remove(); }
  function stop(e) { e.stopPropagation(); }
  var controllers = [
    {
      key: 'selectstart-and-copy',
      onName: '✅ 启动解除复制限制', offName: '❌ 关闭解除复制限制',
      open: function () {
        window.addEventListener('selectstart', stop, true);
        window.addEventListener('copy', stop, true);
        insertCSS(PREFIX + 'selectstart-and-copy', '*{user-select:auto !important;-webkit-user-select:auto !important;}');
      },
      close: function () {
        window.removeEventListener('selectstart', stop, true);
        window.removeEventListener('copy', stop, true);
        removeCSS(PREFIX + 'selectstart-and-copy');
      }
    },
    {
      key: 'contextmenu',
      onName: '✅ 启动解除右键限制', offName: '❌ 关闭解除右键限制',
      open: function () { window.addEventListener('contextmenu', stop, true); },
      close: function () { window.removeEventListener('contextmenu', stop, true); }
    },
    {
      key: 'keydown',
      onName: '✅ 启动解除键盘限制', offName: '❌ 关闭解除键盘限制',
      open: function () { window.addEventListener('keydown', stop, true); },
      close: function () { window.removeEventListener('keydown', stop, true); }
    }
  ];
  function mount() {
    if (!document.body || document.querySelector('.__copy-currency-container')) return;
    var box = document.createElement('div');
    box.className = '__copy-currency-container';
    controllers.forEach(function (c) {
      var btn = document.createElement('div');
      btn.className = '__copy-currency-button';
      var active = localStorage.getItem(PREFIX + c.key) === 'true';
      function apply() {
        if (active) { c.open(); btn.textContent = c.offName; }
        else { c.close(); btn.textContent = c.onName; }
      }
      btn.addEventListener('click', function () {
        active = !active;
        try { localStorage.setItem(PREFIX + c.key, String(active)); } catch (e) {}
        apply();
      });
      apply();
      box.appendChild(btn);
    });
    document.body.appendChild(box);
  }
  mount();
  if (!document.body) document.addEventListener('DOMContentLoaded', mount);
})();