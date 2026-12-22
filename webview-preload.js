'use strict';

/*
 * 网页内注入脚本：登录密码自动保存 + 自动填充
 * 运行在 webview 的隔离世界中，通过 ipcRenderer 与主进程通信。
 */

const { ipcRenderer, contextBridge } = require('electron');

/*
 * 内置用户脚本的 GM_* 兼容层后端。
 * contextBridge 暴露的对象在页面主世界可见，用户脚本由宿主层用
 * executeJavaScript 在主世界执行，因此可以调用 window.__jianwangGM。
 * 每个脚本的 id 由注入包装代码以闭包传入，GM 数据按脚本命名空间隔离。
 */
try {
  contextBridge.exposeInMainWorld('__jianwangGM', {
    getValue: function (id, key, def) { return ipcRenderer.invoke('us-value-get', id, key, def); },
    setValue: function (id, key, value) { return ipcRenderer.invoke('us-value-set', id, key, value); },
    deleteValue: function (id, key) { return ipcRenderer.invoke('us-value-delete', id, key); },
    listValues: function (id) { return ipcRenderer.invoke('us-value-list', id); },
    request: function (opts) { return ipcRenderer.invoke('us-request', opts); },
    openTab: function (url) { return ipcRenderer.invoke('us-open-tab', url); },
    notify: function (text, title) { return ipcRenderer.invoke('us-notify', text, title); },
    setClipboard: function (text) { return ipcRenderer.invoke('us-clipboard', text); }
  });
} catch (e) {
  console.error('[userscript] GM 桥接初始化失败：', e);
}

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch (e) {
    return '';
  }
}

// 用原生 setter 赋值，确保触发框架的 input/change 监听
function setNativeValue(el, value) {
  if (!el) return;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function isVisible(el) {
  if (!el) return false;
  if (el.offsetParent !== null) return true;
  const r = el.getBoundingClientRect && el.getBoundingClientRect();
  return !!(r && r.width > 0 && r.height > 0);
}

// 是否可作为用户名输入框（排除密码、隐藏域、按钮、勾选框等）
function isUserField(el) {
  if (!el || el.tagName !== 'INPUT') return false;
  const t = (el.type || 'text').toLowerCase();
  if (t === 'password' || t === 'hidden' || t === 'submit' || t === 'button' ||
      t === 'checkbox' || t === 'radio' || t === 'file' || t === 'image' || t === 'reset') return false;
  if (el.disabled || el.readOnly) return false;
  return true;
}

// 在表单里找用户名输入框：优先匹配常见 name/id/placeholder/autocomplete，其次取第一个可见文本框
function findUsernameInput(scope) {
  const inputs = (scope && scope.querySelectorAll) ? scope.querySelectorAll('input') : [];
  let fallback = null;
  const strong = [];
  for (const el of inputs) {
    if (!isUserField(el)) continue;
    if (isVisible(el) && !fallback) fallback = el;
    const hint = ((el.name || '') + ' ' + (el.id || '') + ' ' + (el.placeholder || '') + ' ' +
      ((el.getAttribute && el.getAttribute('autocomplete')) || '')).toLowerCase();
    if (/user|email|account|phone|login|username|邮箱|账号|手机|用户名|登录名|工号/.test(hint)) {
      strong.push(el);
    }
  }
  if (strong.length) {
    for (const el of strong) if (isVisible(el)) return el;
    return strong[0];
  }
  return fallback;
}

// 找出当前页面所有可用密码框
function passwordFields() {
  return Array.prototype.slice.call(document.querySelectorAll('input[type="password"]'))
    .filter(function (el) { return !el.disabled && !el.readOnly; });
}

/* ---------------- 自动填充 ---------------- */

// 按当前站点主机名查询凭据，分别填入用户名框与密码框
async function tryFill() {
  const host = hostOf(location.href);
  if (!host) return;
  const pwds = passwordFields();
  if (!pwds.length) return; // 只在有密码框（登录界面）时才动作
  let creds = [];
  try {
    creds = await ipcRenderer.invoke('find-credentials', host) || [];
  } catch (e) {
    return;
  }
  if (!creds.length) return;

  filling = true;
  try {
    const docUser = findUsernameInput(document);
    pwds.forEach(function (pwd) {
      // 密码与账号各自独立判断，互不阻塞
      const scope = pwd.form || pwd.closest('form') || document;
      const userEl = findUsernameInput(scope) || docUser;
      let cred = null;
      if (userEl && userEl.value) {
        cred = creds.find(function (c) { return c.username === userEl.value; });
      }
      if (!cred) cred = creds[0];
      if (!cred) return;
      if (userEl && !userEl.value && cred.username) setNativeValue(userEl, cred.username);
      if (!pwd.value && cred.password) setNativeValue(pwd, cred.password);
    });
  } finally {
    setTimeout(function () { filling = false; }, 100);
  }
}

/* ---------------- 自动保存：实时缓存 + 提交立即上报 ---------------- */

// 缓存最近一次在页面里输入的账号/密码，避免提交跳转后 DOM 值取不到
let cached = { username: '', password: '' };
let lastReportAt = 0;
let filling = false;       // 自动填充期间不缓存/上报，避免把填充值误判为一次登录
let loginAttempted = false; // 只有发生明确的登录动作（提交/点登录/回车）后才询问是否保存

function refreshCache() {
  const pwds = passwordFields();
  let pwdVal = '';
  for (const p of pwds) {
    if (isVisible(p) && p.value) { pwdVal = p.value; break; }
  }
  if (pwdVal) cached.password = pwdVal;
  const userEl = findUsernameInput(document);
  if (userEl && userEl.value) cached.username = userEl.value;
}

function reportCredentials(reason, force) {
  // 时机约束：必须发生过登录动作，且账号与密码都已录入，避免刚打开页面就弹「是否保存」
  if (!loginAttempted) return;
  refreshCache();
  if (!cached.username || !cached.password) return;
  const now = Date.now();
  if (!force && now - lastReportAt < 400) return; // 防抖，避免一次登录多次上报
  lastReportAt = now;
  const payload = {
    site: hostOf(location.href),
    username: cached.username,
    password: cached.password,
    url: location.href,
    reason: reason || ''
  };
  // 优先走有回执的 invoke 通道；失败时回退到 send，确保主进程一定能收到
  try {
    const p = ipcRenderer.invoke('report-credentials', payload);
    if (p && typeof p.catch === 'function') {
      p.catch(function () { ipcRenderer.send('save-credentials', payload); });
    }
  } catch (e) {
    ipcRenderer.send('save-credentials', payload);
  }
}

// 输入时只更新缓存，绝不因为"填完了"就弹保存提示
function onInput() {
  if (filling) return;
  refreshCache();
}

// 表单提交时（捕获阶段，早于页面自身 onsubmit 与跳转）
function onSubmit(e) {
  loginAttempted = true;
  reportCredentials('submit');
}

// AJAX 登录 / 登录按钮点击：立即上报缓存值，不用长延时
function onButtonClick(e) {
  const el = e.target;
  if (!el || !el.closest) return;
  const btn = el.closest('button, input[type="submit"], a, div[role="button"]');
  if (!btn) return;
  const text = ((btn.textContent || '') + ' ' + (btn.value || '') + ' ' +
    ((btn.getAttribute && btn.getAttribute('aria-label')) || '')).toLowerCase();
  if (/登录|登陆|登 录|sign ?in|log ?in|login|submit|下一步|确定/.test(text)) {
    loginAttempted = true;
    reportCredentials('button');
    setTimeout(function () { reportCredentials('button-late'); }, 120);
  }
}

// 回车提交（登录框里按 Enter 常不触发 form submit）
function onKeyDown(e) {
  if (e.key === 'Enter') {
    const el = e.target;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
      loginAttempted = true;
      reportCredentials('enter');
    }
  }
}

function install() {
  document.addEventListener('input', onInput, true);
  document.addEventListener('change', onInput, true);
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('click', onButtonClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  // 表单提交后页面立即跳转时，卸载前用缓存值再保底上报一次
  window.addEventListener('pagehide', function () { reportCredentials('pagehide', true); });
  window.addEventListener('beforeunload', function () { reportCredentials('beforeunload', true); });

  function boot() {
    tryFill();
    setTimeout(tryFill, 800);
    setTimeout(tryFill, 2500);
  }
  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
}

/*
 * 本地文件浏览页（assets/viewer.html）的宿主桥：打开系统程序 / 定位文件夹 / 复制路径。
 * viewer 页面没有 nodeIntegration，只能通过隔离世界的 contextBridge 回调主进程。
 */
try {
  contextBridge.exposeInMainWorld('__jianwangViewer', {
    openExternal: function (src) { ipcRenderer.send('viewer-open-external', src); },
    showInFolder: function (src) { ipcRenderer.send('viewer-show-in-folder', src); },
    copyText: function (text) { ipcRenderer.send('viewer-copy-text', text); }
  });
} catch (e) { /* 忽略 */ }

/*
 * 拖入本地文件到网页区域时，Chromium 默认会导航/弹出新窗口。
 * 这里只拦「Files」类型（不影响网页自身的元素拖拽与上传区交互），
 * 把文件路径交给主进程转成 file:// 并在应用内新建标签打开。
 */
try {
  const { webUtils } = require('electron');
  document.addEventListener('dragover', function (e) {
    const types = e.dataTransfer ? Array.prototype.slice.call(e.dataTransfer.types || []) : [];
    if (types.indexOf('Files') === -1) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  }, true);
  document.addEventListener('drop', function (e) {
    const dt = e.dataTransfer;
    if (!dt || !dt.files || !dt.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    const paths = [];
    for (let i = 0; i < Math.min(10, dt.files.length); i++) {
      try {
        const p = webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(dt.files[i]) : '';
        if (p) paths.push(p);
      } catch (err) { /* 忽略 */ }
    }
    if (paths.length) ipcRenderer.send('drop-files-to-tabs', paths);
  }, true);
} catch (e) {
  console.error('[drop] 拖放拦截初始化失败：', e);
}

install();
