'use strict';

const $ = function (id) { return document.getElementById(id); };

const SEARCH_ENGINES = {
  baidu: 'https://www.baidu.com/s?wd=%s',
  bing: 'https://www.bing.com/search?q=%s',
  google: 'https://www.google.com/search?q=%s',
  duckduckgo: 'https://duckduckgo.com/?q=%s'
};

// 项目 Git 地址（设置 → 关于、三点菜单「关于简网」共用）
const PROJECT_GIT_URL = 'https://github.com/lhx24/SimpleBrowser.git';
const PROJECT_GIT_PAGE = 'https://github.com/lhx24/SimpleBrowser';

let data = {
  settings: {},
  bookmarks: [],
  history: [],
  downloads: [],
  passwordMeta: [],
  downloadsDir: ''
};

let tabs = [];
let activeTabId = null;
let tabSeq = 0;
let currentPanel = null;
let draft = null;
let historyQuery = '';
let historyMode = 'all';   // all | month | year | date
let historyDate = '';      // YYYY-MM-DD（日历控件选中日期）
let passwordsFromSettings = false; // 密码管理是否由设置面板入口打开

/* ---------------- 工具函数 ---------------- */

function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

// 外壳文案翻译：中文模式原样返回，中文版行为不变
function tr(text) { return I18N.tr(text); }

function setStatus(text) {
  $('status-text').textContent = tr(text || '就绪');
}

/* ---------------- 网站图标（favicon） ---------------- */

const HOME_ICON_HTML = '<img class="fav-icon tab-favicon" src="assets/icon.svg" alt="">';

// 取域名作为图标缓存的键，只处理 http(s) 网页
function siteHost(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.toLowerCase();
  } catch (err) { return ''; }
}

// 优先使用网页上报并缓存的真实图标，没有则回退到站点根目录 favicon.ico
function iconUrlFor(url) {
  const host = siteHost(url);
  if (!host) return '';
  const cached = (data.favicons || {})[host];
  if (cached && typeof cached === 'string' && /^(https?:|data:image\/)/i.test(cached)) return cached;
  try { return new URL('/favicon.ico', new URL(String(url)).origin).href; }
  catch (err) { return 'https://' + host + '/favicon.ico'; }
}

// 统一图标 HTML：图片加载失败时由全局 error 捕获替换成首字/emoji
function siteIconHtml(url, cls, fallback) {
  const src = iconUrlFor(url);
  const fb = escapeHtml((fallback || '•').toString().charAt(0).toUpperCase());
  if (!src) return '<span class="fav-letter ' + (cls || '') + '">' + fb + '</span>';
  return '<img class="fav-icon ' + (cls || '') + '" src="' + escapeHtml(src) +
    '" alt="" data-fav-fb="' + fb + '">';
}

// 网页图标变化时，刷新所有显示图标的位置
function refreshFaviconViews() {
  renderTabs();
  renderBookmarkBar();
  renderHome();
  const dd = $('tabs-dropdown');
  if (dd && !dd.classList.contains('hidden')) renderTabsDropdown();
  const bd = $('bm-dropdown');
  if (bd && !bd.classList.contains('hidden')) renderBookmarkDropdown();
  const bm = $('bm-more-dropdown');
  if (bm && !bm.classList.contains('hidden')) renderBmMore();
  if (currentPanel === 'bookmarks') renderBookmarksPanel();
  probeMissingFavicons();
}

// 每个域名每次会话只探测一次；并发 3 个，避免启动时网络请求堆积
const faviconProbeTried = {};
let faviconProbing = false;

async function probeMissingFavicons() {
  if (!browserAPI.probeFavicon || faviconProbing) return;
  const targets = [];
  const seen = {};
  function add(url) {
    const host = siteHost(url);
    if (!host || seen[host] || faviconProbeTried[host] || (data.favicons || {})[host]) return;
    seen[host] = true;
    targets.push(url);
  }
  function walk(list) {
    (list || []).forEach(function (n) {
      if (n && n.type === 'folder') walk(n.children);
      else if (n && n.url) add(n.url);
    });
  }
  walk(data.bookmarks);
  ((data.settings || {}).categories || []).forEach(function (cat) {
    (cat.items || []).forEach(function (s) { if (s.url) add(s.url); });
  });
  tabs.forEach(function (t) { if (t.url) add(t.url); });
  if (!targets.length) return;

  faviconProbing = true;
  let cursor = 0;
  async function worker() {
    while (cursor < targets.length) {
      const url = targets[cursor++];
      faviconProbeTried[siteHost(url)] = true;
      try { await browserAPI.probeFavicon(url); } catch (err) { /* 忽略单个站点失败 */ }
    }
  }
  try { await Promise.all([worker(), worker(), worker()]); }
  finally { faviconProbing = false; }
}

// 从网页 DOM 里读取 <link rel="icon">，作为 page-favicon-updated 之外的兜底
const FAVICON_PROBE = "(function(){var o=[];try{var l=document.querySelectorAll('link[rel]');" +
  "for(var i=0;i<l.length;i++){var r=(l[i].getAttribute('rel')||'').toLowerCase();" +
  "if(r.indexOf('icon')!==-1&&l[i].href)o.push(l[i].href);}}catch(e){}return o.slice(0,4);})()";

async function captureFavicon(tab, webview, eventIcons) {
  let pageUrl = '';
  try { pageUrl = (webview.getURL && webview.getURL()) || tab.url || ''; }
  catch (err) { pageUrl = tab.url || ''; }
  if (!siteHost(pageUrl)) return;
  let icons = Array.isArray(eventIcons) ? eventIcons.slice() : [];
  if (!icons.length) {
    try { icons = await webview.executeJavaScript(FAVICON_PROBE); }
    catch (err) { icons = []; }
  }
  let chosen = '';
  for (const raw of (icons || [])) {
    let abs = '';
    try { abs = new URL(String(raw), pageUrl).href; } catch (err) { continue; }
    if (/^(https?:|data:image\/)/i.test(abs) && abs.length < 32768) { chosen = abs; break; }
  }
  if (!chosen) {
    try { chosen = new URL('/favicon.ico', new URL(pageUrl).origin).href; }
    catch (err) { return; }
  }
  try { await browserAPI.setFavicon(pageUrl, chosen); } catch (err) { /* 忽略 */ }
}

/* ---------------- 应用内弹窗（替代原生 prompt/confirm/alert） ---------------- */

let modalResolve = null;

function closeModal(result) {
  $('modal-mask').classList.add('hidden');
  if (modalResolve) {
    const resolve = modalResolve;
    modalResolve = null;
    resolve(result);
  }
}

// 输入弹窗：返回 Promise<string|null>，取消返回 null
function appPrompt(message, defaultValue, options) {
  options = options || {};
  return new Promise(function (resolve) {
    modalResolve = resolve;
    $('modal-title').textContent = tr(options.title || '输入');
    $('modal-msg').textContent = tr(message || '');
    const input = $('modal-input');
    input.classList.remove('hidden');
    input.type = options.password ? 'password' : 'text';
    input.value = defaultValue == null ? '' : defaultValue;
    $('modal-ok').textContent = tr(options.okText || '确定');
    $('modal-cancel').style.display = '';
    $('modal-mask').classList.remove('hidden');
    setTimeout(function () { input.focus(); input.select(); }, 30);
  });
}

// 确认弹窗：返回 Promise<boolean>
function appConfirm(message, options) {
  options = options || {};
  return new Promise(function (resolve) {
    modalResolve = resolve;
    $('modal-title').textContent = tr(options.title || '确认');
    $('modal-msg').textContent = tr(message || '');
    $('modal-input').classList.add('hidden');
    $('modal-ok').textContent = tr(options.okText || '确定');
    $('modal-cancel').style.display = '';
    $('modal-mask').classList.remove('hidden');
    setTimeout(function () { $('modal-ok').focus(); }, 30);
  });
}

// 提示弹窗：只有确定，返回 Promise<void>
function appAlert(message, options) {
  options = options || {};
  return new Promise(function (resolve) {
    modalResolve = resolve;
    $('modal-title').textContent = tr(options.title || '提示');
    $('modal-msg').textContent = tr(message || '');
    $('modal-input').classList.add('hidden');
    $('modal-ok').textContent = tr(options.okText || '确定');
    $('modal-cancel').style.display = 'none';
    $('modal-mask').classList.remove('hidden');
    setTimeout(function () { $('modal-ok').focus(); }, 30);
  });
}

// 录入保险库密钥：首次为设置，之后为解锁；返回 { ok, key, error }
async function promptVaultKey(initialized) {
  const title = initialized ? '解锁密码管理' : '设置密码管理密钥';
  const msg = initialized
    ? '请输入密码管理密钥以使用已保存的密码：'
    : '请设置一个密钥用于加密保存密码（请牢记，清除浏览器数据后将需要重新设置）：';
  let key = null;
  while (key === null || !key.trim()) {
    key = await appPrompt(msg, '', { password: true, title: title, okText: '确定' });
    if (key === null) return { ok: false, cancelled: true };
    if (!key.trim()) await appAlert('密钥不能为空');
  }
  const res = await browserAPI.vaultSetKey(key);
  if (!res || !res.ok) {
    await appAlert('密钥错误，请重试');
    return { ok: false, error: 'wrong-key' };
  }
  try {
    const sealed = await browserAPI.vaultProtectKey(key);
    localStorage.setItem('jw_vault_key', sealed || key);
  } catch (err) { /* 忽略：仍可用本次会话内已解锁的密钥 */ }
  return { ok: true, key: key, first: !!(res && res.first) };
}

function locateAddress(url) {
  const input = $('address');
  input.value = url;
  input.focus();
  input.select();
  setStatus('网址已定位到地址栏');
}

function bindOpenOrLocate(element, getUrl) {
  let timer = null;
  element.addEventListener('click', function (evt) {
    if (evt.detail > 1) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      const url = getUrl();
      if (url) createTab(url);
    }, 220);
  });
  element.addEventListener('dblclick', function (evt) {
    evt.preventDefault();
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const url = getUrl();
    if (url) locateAddress(url);
  });
}

/* ---------------- 地址栏 Enter 快捷操作 / 建议面板 ---------------- */

let addrSuggestItems = [];
let addrSuggestIndex = -1;

function addrSuggestOpen() {
  const box = $('address-suggest');
  return !!(box && !box.classList.contains('hidden') && addrSuggestItems.length);
}

function hideAddrSuggest() {
  const box = $('address-suggest');
  if (box) box.classList.add('hidden');
  addrSuggestItems = [];
  addrSuggestIndex = -1;
}

function addrSuggestKindLabel(kind) {
  if (kind === 'url') return tr('网址');
  if (kind === 'search') return tr('搜索');
  if (kind === 'history') return tr('历史');
  if (kind === 'bookmark') return tr('收藏');
  if (kind === 'tab') return tr('标签页');
  return '';
}

// 按输入内容生成地址栏建议：默认动作（打开/搜索）+ 历史 + 收藏 + 已打开标签
function buildAddrSuggest(raw) {
  const q = String(raw || '').trim();
  const low = q.toLowerCase();
  const items = [];
  if (!q) {
    // 空输入聚焦时给最近访问的历史，回车前也能直接选
    (data.history || []).slice(0, 6).forEach(function (h) {
      if (h && h.url) items.push({ kind: 'history', title: h.title || h.url, sub: h.url, url: h.url });
    });
    return items;
  }
  const isUrlLike = /^(https?:\/\/|file:\/\/|[a-z]:[\\/]|localhost(:\d+)?([\/]|$)|[\w-]+(\.[\w-]+)+(\/.*)?$)/i.test(q) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(q);
  items.push({
    kind: isUrlLike ? 'url' : 'search',
    title: q,
    sub: '',
    action: { type: 'navigate', value: q }
  });
  // 历史 / 收藏 / 标签页：标题或地址包含关键词即命中
  const seen = {};
  function pushHits(source, kind, list) {
    (list || []).forEach(function (it) {
      if (!it || !it.url || seen[it.url]) return;
      const title = String(it.title || '');
      if (title.toLowerCase().indexOf(low) === -1 && it.url.toLowerCase().indexOf(low) === -1) return;
      seen[it.url] = true;
      items.push({ kind: kind, title: title || it.url, sub: it.url, action: { type: 'navigate', value: it.url } });
    });
  }
  pushHits('tab', 'tab', tabs.map(function (t) { return { title: t.title, url: t.url }; }));
  pushHits('bookmark', 'bookmark', flattenBookmarksForSuggest(data.bookmarks));
  pushHits('history', 'history', data.history || []);
  return items.slice(0, 10);
}

// 收藏树（含文件夹）拍平成 {title,url} 列表
function flattenBookmarksForSuggest(nodes) {
  const out = [];
  (function walk(list) {
    (list || []).forEach(function (n) {
      if (!n) return;
      if (n.type === 'folder') walk(n.children);
      else if (n.url) out.push({ title: n.name, url: n.url });
    });
  })(nodes);
  return out;
}

function updateAddrSuggest() {
  const input = $('address');
  const box = $('address-suggest');
  if (!input || !box) return;
  addrSuggestItems = buildAddrSuggest(input.value);
  addrSuggestIndex = addrSuggestItems.length > 1 ? 1 : (addrSuggestItems.length ? 0 : -1);
  renderAddrSuggest();
}

function renderAddrSuggest() {
  const box = $('address-suggest');
  if (!box) return;
  if (!addrSuggestItems.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.innerHTML = addrSuggestItems.map(function (it, i) {
    const isDefault = i === 0;
    const label = isDefault
      ? (it.kind === 'url' ? tr('打开网址') : tr('搜索「') + it.title + tr('」'))
      : it.title;
    const sub = isDefault
      ? (it.kind === 'search' ? tr('默认搜索引擎') : (it.sub || ''))
      : (it.sub || '');
    return '<div class="address-suggest-row' + (i === addrSuggestIndex ? ' on' : '') + '" data-as-idx="' + i + '">' +
      '<span class="as-kind">' + escapeHtml(addrSuggestKindLabel(it.kind)) + '</span>' +
      '<span class="as-main">' + escapeHtml(label) + '</span>' +
      (sub ? '<span class="as-sub">' + escapeHtml(sub) + '</span>' : '') +
      '</div>';
  }).join('');
  box.classList.remove('hidden');
  box.querySelectorAll('[data-as-idx]').forEach(function (row) {
    row.addEventListener('mousedown', function (evt) {
      evt.preventDefault();
      const idx = Number(row.getAttribute('data-as-idx'));
      runAddrSuggest(idx);
    });
  });
}

function moveAddrSuggest(delta) {
  if (!addrSuggestItems.length) return;
  addrSuggestIndex = (addrSuggestIndex + delta + addrSuggestItems.length) % addrSuggestItems.length;
  renderAddrSuggest();
  const box = $('address-suggest');
  const on = box && box.querySelector('.address-suggest-row.on');
  if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
}

function runAddrSuggest(idx) {
  const it = addrSuggestItems[idx];
  if (!it) { submitAddress(true); return; }
  const val = it.action && it.action.type === 'navigate' ? it.action.value : it.url;
  hideAddrSuggest();
  navigateTab(activeTabId, val);
  $('address').blur();
}

// 地址栏提交：空值回到首页；有内容时已由 navigateTab 统一处理「网址直达 / 搜索」
function submitAddress(blur) {
  const input = $('address');
  if (!input) return;
  const raw = input.value.trim();
  hideAddrSuggest();
  if (!raw) {
    if (blur) input.blur();
    return;
  }
  navigateTab(activeTabId, raw);
  if (blur) input.blur();
}

function normalizeUrl(input) {
  let q = String(input || '').trim();
  if (!q) return '';
  if (/^https?:\/\//i.test(q) || /^file:\/\//i.test(q)) return q;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(q)) return q;
  // 地址栏直接输入本地绝对路径时转成 file://，交给内置文件浏览页
  if (/^[a-z]:[\\\/]/i.test(q)) {
    const p = q.replace(/\\/g, '/');
    return 'file:///' + p.split('/').map(function (seg, i) { return i === 0 ? seg : encodeURIComponent(seg); }).join('/');
  }
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/i.test(q)) return 'https://' + q;

  const template = engineTemplate(data.settings.searchEngine || 'baidu');
  return template.replace('%s', encodeURIComponent(q));
}

function currentTab() {
  return tabs.find(function (t) { return t.id === activeTabId; }) || null;
}

function getTab(id) {
  return tabs.find(function (t) { return t.id === id; }) || null;
}

/* ---------------- 页面噪声过滤脚本 ---------------- */

function buildBlockScript() {
  const blockAds = !!data.settings.blockAds;
  return '(function(){\n' +
    '  if(window.__wbNoiseBlocked) return;\n' +
    '  window.__wbNoiseBlocked = true;\n' +
    '  var blockAds = ' + blockAds + ';\n' +
    '  function clean(){\n' +
    '    var host = (location.hostname || "").toLowerCase();\n' +
    '    var sels = [];\n' +
    '    if(blockAds){\n' +
    '      sels = sels.concat(["ins.adsbygoogle",".advertisement","[class*=\\"ad-wrap\\"]","[id*=\\"ad-container\\"]","[class*=\\"advert\\"]","[class*=\\"ec-ad\\"]",".baidu_ad",".c-container[data-log*=\\"ad\\"]","[aria-label=\\"广告\\"]"]);\n' +
    '      if(host.indexOf("bing.com") !== -1){\n' +
    '        sels = sels.concat([".hp_focus_overlay",".dimmer",".shaders"]);\n' +
    '      }\n' +
    '    }\n' +
    '    sels.forEach(function(sel){\n' +
    '      try {\n' +
    '        var nodes = document.querySelectorAll(sel);\n' +
    '        for(var i=0;i<nodes.length;i++){\n' +
    '          var n = nodes[i];\n' +
    '          if(n.querySelector && (n.querySelector("#kw") || n.querySelector("#sb_form_q"))) return;\n' +
    '          if(n.remove) n.remove(); else if(n.parentNode) n.parentNode.removeChild(n);\n' +
    '        }\n' +
    '      } catch(e){}\n' +
    '    });\n' +
    '  }\n' +
    '  clean();\n' +
    '  try { var mo = new MutationObserver(clean); mo.observe(document.documentElement || document.body,{childList:true,subtree:true}); } catch(e){}\n' +
    '})();';
}

function injectBlocker(webview) {
  if (!webview || typeof webview.executeJavaScript !== 'function') return;
  try {
    const result = webview.executeJavaScript(buildBlockScript());
    if (result && typeof result.catch === 'function') result.catch(function () {});
  } catch (err) {
    /* 页面尚未就绪时忽略 */
  }
}

// 内置「选中文本浮动小栏」：强制复制 / 全文解析 / 选中搜索，页面内自带幂等保护
function injectSelectionTools(webview) {
  if (!webview || typeof webview.executeJavaScript !== 'function') return;
  if (typeof buildSelectionToolsScript !== 'function') return;
  try {
    const result = webview.executeJavaScript(buildSelectionToolsScript(I18N.getLang()));
    if (result && typeof result.catch === 'function') result.catch(function () {});
  } catch (err) {
    /* 页面尚未就绪时忽略 */
  }
}

/* ---------------- 标签页与导航 ---------------- */

/* ---------------- 标签会话：变化时上报主进程，启动时恢复 ---------------- */
let sessionSaveTimer = null;

function sessionSnapshot() {
  return {
    tabs: tabs.map(function (t) {
      return {
        id: t.id, title: t.title || '新标签页', url: t.url || '',
        pinned: !!t.pinned, partition: t.partition || '', incognito: !!t.incognito,
        containerId: t.containerId || ''
      };
    }),
    activeId: activeTabId
  };
}

function scheduleSessionSave() {
  if (!browserAPI.saveSession) return;
  clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(function () {
    try { browserAPI.saveSession(sessionSnapshot()); } catch (err) { /* 忽略 */ }
  }, 400);
}

// 恢复上次打开的标签；非活动标签懒加载（切到该标签时才创建 webview）
function restoreSession() {
  const s = data.session;
  const list = (s && Array.isArray(s.tabs) ? s.tabs : [])
    .filter(function (r) { return r && typeof r === 'object'; }).slice(0, 40);
  if (!list.length) return false;
  list.forEach(function (r) {
    tabs.push({
      id: r.id || uid('tab'),
      title: r.title || '新标签页',
      url: r.url || '',
      webview: null,
      isHome: !r.url,
      pinned: !!r.pinned,
      partition: r.partition || 'persist:wbrowser',
      incognito: !!r.incognito,
      containerId: r.containerId || ''
    });
  });
  const active = tabs.find(function (t) { return t.id === s.activeId; }) || tabs[0];
  selectTab(active.id);
  setStatus('已恢复上次打开的 ' + tabs.length + ' 个标签');
  return true;
}

/* ---------------- 网页内文本查找：上一个 / 下一个 / 匹配计数 ---------------- */
let findState = { text: '', requestId: 0, matches: 0, active: 0 };

function findGuest() {
  const t = currentTab();
  return t && t.webview ? t.webview : null;
}

// 当前是首页时，自动切到已打开的网页标签再查找
function ensureFindGuest() {
  const g = findGuest();
  if (g) return g;
  const t = tabs.find(function (x) { return x.webview && x.url; });
  if (!t) return null;
  selectTab(t.id);
  return t.webview;
}

function updateFindCount() {
  const el = $('find-count');
  if (!el) return;
  el.textContent = !findState.text ? '' :
    (!findGuest() ? '无网页' :
      (findState.matches ? findState.active + '/' + findState.matches : '无结果'));
}

function openFindBar(prefill) {
  const bar = $('find-bar');
  if (!bar) return;
  bar.classList.remove('hidden');
  const input = $('find-input');
  if (prefill && input) { input.value = prefill; input.select(); }
  if (input) input.focus();
  if (input && input.value.trim()) runFind(false);
}

function closeFindBar() {
  const bar = $('find-bar');
  if (bar) bar.classList.add('hidden');
  const g = findGuest();
  if (g && g.stopFindInPage) { try { g.stopFindInPage('clearSelection'); } catch (err) { /* 忽略 */ } }
  findState.text = ''; findState.matches = 0; findState.active = 0; findState.requestId = 0;
  updateFindCount();
}

function runFind(forward) {
  const g = ensureFindGuest();
  const input = $('find-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) {
    findState.text = ''; findState.matches = 0; findState.active = 0;
    if (g && g.stopFindInPage) { try { g.stopFindInPage('clearSelection'); } catch (err) { /* 忽略 */ } }
    updateFindCount();
    return;
  }
  if (!g) {
    // 只有首页、还没打开网页时保留关键词，等切到网页标签后自动重新查找
    findState.text = text; findState.matches = 0; findState.active = 0;
    updateFindCount();
    return;
  }
  findState.text = text;
  const id = g.findInPage(text, { forward: forward, findNext: false, matchCase: false });
  if (id) findState.requestId = id;
}

function findStep(forward) {
  const g = findGuest();
  if (!g || !findState.text) { if ($('find-input') && $('find-input').value.trim()) runFind(forward); return; }
  const id = g.findInPage(findState.text, { forward: forward, findNext: true, matchCase: false });
  if (id) findState.requestId = id;
}

/* ---------------- 统一搜索（Ctrl+F）：命令 / 程序 / 网页关键字 ---------------- */
let cmdItems = [];
let cmdIndex = 0;

function collectBookmarkEntries(nodes, out) {
  (nodes || []).forEach(function (n) {
    if (!n) return;
    if (n.url) out.push({ title: n.name || n.url, url: n.url });
    if (Array.isArray(n.children)) collectBookmarkEntries(n.children, out);
  });
}

// 收藏树里的本地程序节点 + 首页配置的程序
function collectAppEntries(nodes, out) {
  (nodes || []).forEach(function (n) {
    if (!n) return;
    if (n.type === 'app' && n.path) out.push({ id: n.id, name: n.name || n.path, path: n.path, args: n.args || '' });
    if (Array.isArray(n.children)) collectAppEntries(n.children, out);
  });
  (data.homeApps || []).forEach(function (a) {
    if (a && a.path) out.push({ id: a.id || '', name: a.name || a.path, path: a.path, args: a.args || '' });
  });
}

function homeSiteEntries() {
  const out = [];
  (data.settings && data.settings.categories ? data.settings.categories : []).forEach(function (c) {
    (c.items || []).forEach(function (it) {
      if (it && it.url) out.push({ title: it.name || it.url, url: it.url, cat: c.name || '' });
    });
  });
  return out;
}

const COMMANDS = [
  { title: '新建标签', sub: 'Ctrl+T', kind: '命令', run: function () { createTab(); } },
  { title: '新建无痕标签', sub: 'Ctrl+N · 独立临时分区，不保存 Cookie', kind: '命令', run: function () { createIncognitoTab(); } },
  { title: '关闭当前标签', sub: 'Ctrl+W', kind: '命令', run: function () { closeTab(activeTabId); } },
  { title: '刷新当前网页', sub: 'Ctrl+R', kind: '命令', run: function () { const t = currentTab(); if (t && t.webview) t.webview.reload(); } },
  { title: '回到首页', sub: '', kind: '命令', run: function () { goHome(); } },
  { title: '统一搜索', sub: 'Ctrl+F', kind: '命令', run: function () { openCmdPalette(); } },
  { title: '在当前网页查找', sub: 'Ctrl+Shift+F · F3 下一个', kind: '命令', run: function () { openFindBar(); } },
  { title: '导出当前网页图片', sub: '滚动长图 / 可见区域', kind: '命令', run: function () { browserAPI.exportPageImage && browserAPI.exportPageImage(true); } },
  { title: '导出当前网页视频', sub: '直链视频可下载', kind: '命令', run: function () { browserAPI.exportPageVideo && browserAPI.exportPageVideo(); } },
  { title: '录制当前网页视频', sub: '无法直接导出时录屏', kind: '命令', run: function () { browserAPI.recordPageVideo && browserAPI.recordPageVideo(); } },
  { title: '场景工作台', sub: '切换场景', kind: '命令', run: function () { openPanel('settings'); renderSettingsCat('scenes'); } },
  { title: '打开设置', sub: '', kind: '命令', run: function () { openPanel('settings'); } },
  { title: '打开下载', sub: '', kind: '命令', run: function () { openPanel('downloads'); } },
  { title: '打开历史', sub: '', kind: '命令', run: function () { openPanel('history'); } },
  { title: '打开收藏管理', sub: '', kind: '命令', run: function () { openPanel('bookmarks'); } },
  { title: '打开用户脚本', sub: '', kind: '命令', run: function () { openPanel('userscripts'); } }
];

function buildCmdItems(query) {
  const raw = String(query || '').trim();
  const q = raw.toLowerCase();
  const items = [];
  tabs.forEach(function (t) {
    items.push({ title: t.title || '新标签页', sub: t.url || '首页', kind: '标签', run: function () { selectTab(t.id); } });
  });
  const bms = [];
  collectBookmarkEntries(data.bookmarks || [], bms);
  bms.forEach(function (b) {
    items.push({ title: b.title, sub: b.url, kind: '收藏', run: function () { createTab(b.url); } });
  });
  homeSiteEntries().forEach(function (s) {
    items.push({ title: s.title, sub: (s.cat ? '分类：' + s.cat + ' · ' : '') + s.url,
      kind: '首页网址', run: function () { createTab(s.url); } });
  });
  // 首页配置的启动程序（收藏树根层的 app 节点）
  const homeApps = (data.bookmarks || []).filter(function (n) { return n && n.type === 'app' && n.path; });
  homeApps.forEach(function (a) {
    items.push({ title: a.name || a.path, sub: a.path + (a.args ? ' ' + a.args : ''),
      kind: '首页程序', run: function () { launchBookmarkApp(a.id); } });
  });
  (data.history || []).slice(0, 60).forEach(function (h) {
    if (!h || !h.url) return;
    items.push({ title: h.title || h.url, sub: h.url, kind: '历史', run: function () { createTab(h.url); } });
  });
  const apps = [];
  collectAppEntries(data.bookmarks || [], apps);
  apps.forEach(function (a) {
    if (a.id && homeApps.some(function (h) { return h.id === a.id; })) return;
    items.push({ title: a.name, sub: a.path, kind: '收藏程序',
      run: function () { if (a.id) launchBookmarkApp(a.id); else browserAPI.launchAppPath({ path: a.path, args: a.args }); } });
  });
  (data.commonApps || []).forEach(function (a) {
    items.push({ title: a.name, sub: a.cmd, kind: '常用程序', run: function () {
      browserAPI.launchCommonApp(a.id).then(function (r) {
        if (r && r.ok === false) setStatus('启动失败：' + (r.error || '未找到该程序'));
      });
    } });
  });
  (data.scenes || []).forEach(function (s) {
    items.push({ title: s.name, sub: '场景 · ' + (s.urls || []).length + ' 个网址', kind: '场景', run: function () { applyScene(s.id); } });
  });
  COMMANDS.forEach(function (c) { items.push(c); });

  if (!q) {
    return items.filter(function (i) { return i.kind === '标签'; }).slice(0, 4)
      .concat(items.filter(function (i) { return i.kind === '首页网址'; }).slice(0, 3))
      .concat(items.filter(function (i) { return i.kind === '首页程序'; }).slice(0, 2))
      .concat(items.filter(function (i) { return i.kind === '常用程序'; }).slice(0, 3))
      .concat(items.filter(function (i) { return i.kind === '命令'; }).slice(0, 6));
  }
  const matched = items.filter(function (i) {
    return (i.title + ' ' + (i.sub || '') + ' ' + i.kind).toLowerCase().indexOf(q) !== -1;
  });
  // 首页配置的程序/网页、命令优先于标签与历史，避免被大量浏览记录挤出结果
  matched.sort(function (a, b) { return (CMD_RANK[a.kind] == null ? 9 : CMD_RANK[a.kind]) - (CMD_RANK[b.kind] == null ? 9 : CMD_RANK[b.kind]); });
  const head = [];
  if (raw) {
    head.push({ title: '在当前网页查找「' + raw + '」', sub: '页内文本搜索 · F3 下一个 / Shift+F3 上一个',
      kind: '页内查找', run: function () { openFindBar(raw); } });
  }
  if (/^(https?:\/\/|file:\/\/)/i.test(raw) || /^[\w-]+(\.[\w-]+)+/.test(raw)) {
    head.push({ title: '打开 ' + raw, sub: normalizeUrl(raw), kind: '网址', run: function () { createTab(raw); } });
  } else {
    head.push({ title: '搜索「' + raw + '」', sub: normalizeUrl(raw), kind: '搜索', run: function () { createTab(raw); } });
  }
  return head.concat(matched).slice(0, 40);
}

const CMD_RANK = {
  '页内查找': 0, '搜索': 0, '网址': 0, '命令': 1,
  '首页网址': 2, '首页程序': 2, '收藏程序': 3, '常用程序': 3, '场景': 3,
  '标签': 4, '收藏': 5, '历史': 6
};

function renderCmdList() {
  const box = $('cmd-list');
  if (!cmdItems.length) { box.innerHTML = '<div class="cmd-empty">没有匹配项，回车可直接打开或搜索输入内容</div>'; return; }
  box.innerHTML = cmdItems.map(function (it, i) {
    return '<div class="cmd-item' + (i === cmdIndex ? ' active' : '') + '" data-cmd-i="' + i + '">' +
      '<span class="cmd-kind">' + escapeHtml(it.kind) + '</span>' +
      '<div class="cmd-text"><div class="cmd-title">' + escapeHtml(it.title) + '</div>' +
      '<div class="cmd-sub">' + escapeHtml(it.sub || '') + '</div></div></div>';
  }).join('');
  box.querySelectorAll('[data-cmd-i]').forEach(function (el) {
    el.addEventListener('click', function () { runCmdItem(Number(el.getAttribute('data-cmd-i'))); });
  });
  const act = box.querySelector('.cmd-item.active');
  if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
}

function openCmdPalette() {
  $('cmd-mask').classList.remove('hidden');
  $('cmd-input').value = '';
  cmdIndex = 0;
  cmdItems = buildCmdItems('');
  renderCmdList();
  $('cmd-input').focus();
}

function closeCmdPalette() { $('cmd-mask').classList.add('hidden'); }

function runCmdItem(i) {
  const it = cmdItems[i];
  if (!it) {
    const raw = $('cmd-input').value.trim();
    closeCmdPalette();
    if (raw) createTab(raw);
    return;
  }
  closeCmdPalette();
  try { it.run(); } catch (err) { setStatus('执行失败：' + err.message); }
}

function createIncognitoTab() {
  const t = createTab();
  t.partition = 'jw-incognito';
  t.incognito = true;
  t.title = '无痕标签页';
  renderTabs();
  setStatus('已打开无痕标签 · 独立临时分区，不写入本地 Cookie');
  return t;
}

// 容器标签：不同容器使用不同 session 分区，可同时登录同一网站的多个账号
function createContainerTab(ctId) {
  const ct = (data.containers || []).find(function (c) { return c.id === ctId; });
  if (!ct) return createTab();
  const t = createTab();
  t.containerId = ctId;
  t.partition = 'persist:jw-ct-' + ctId;
  t.incognito = false;
  t.title = ct.name + '标签页';
  renderTabs();
  setStatus('已新建「' + ct.name + '」容器标签 · 独立登录状态，不影响其它容器');
  return t;
}

// 场景工作台：清理非固定标签后，一次性打开网址、启动程序、启用指定脚本、切到容器
async function applyScene(id) {
  const s = (data.scenes || []).find(function (x) { return x.id === id; });
  if (!s) return;
  const closable = tabs.filter(function (t) { return !t.pinned; }).map(function (t) { return t.id; });
  if (closable.length) closeTabsByIds(closable);
  (s.urls || []).forEach(function (u) {
    if (!u.url) return;
    // 先建空标签、设好容器再导航：webview 分区在创建时确定，之后改 containerId 不会生效
    const t = createTab();
    t.title = u.name || u.url;
    if (s.containerId) {
      t.containerId = s.containerId;
      t.partition = 'persist:jw-ct-' + s.containerId;
    }
    navigateTab(t.id, u.url);
  });
  (s.apps || []).forEach(function (a) {
    if (a.id) browserAPI.launchApp(a.id).catch(function () {});
    else if (a.path) browserAPI.launchAppPath({ path: a.path, args: a.args || '' }).catch(function () {});
  });
  const wanted = s.scripts || [];
  (data.userscripts || []).forEach(function (u) {
    browserAPI.setUserscriptEnabled(u.id, wanted.indexOf(u.id) !== -1).catch(function () {});
  });
  try {
    data.userscripts = await browserAPI.listUserscripts();
    renderUsBar();
  } catch (err) { /* 忽略 */ }
  renderTabs();
  showToast('场景工作台', '已切换到「' + s.name + '」', 'done');
  setStatus('场景「' + s.name + '」已就绪');
}

// 主窗口 UI 与网页内（由主进程 before-input-event 转发）共用的快捷键处理
function handleShortcut(action) {
  if (action === 'new-tab') createTab();
  else if (action === 'incognito-tab') createIncognitoTab();
  else if (action === 'close-tab') closeTab(activeTabId);
  else if (action === 'command-palette') openCmdPalette();
  else if (action === 'find-page') openFindBar();
  else if (action === 'find-next') findStep(true);
  else if (action === 'find-prev') findStep(false);
  else if (action === 'print') printCurrentPage();
  else if (action === 'focus-address') { $('address').focus(); $('address').select(); }
  else if (action === 'reload') { const t = currentTab(); if (t && t.webview) t.webview.reload(); }
  else if (action === 'next-tab' || action === 'prev-tab') {
    if (tabs.length < 2) return;
    const i = tabs.findIndex(function (t) { return t.id === activeTabId; });
    const next = action === 'next-tab' ? (i + 1) % tabs.length : (i - 1 + tabs.length) % tabs.length;
    selectTab(tabs[next].id);
  }
}

function renderTabs() {
  const grouped = {};
  const html = [];
  tabs.forEach(function (tab) {
    // 同一容器的标签收纳为一个文件夹（固定标签保持独立，避免影响固定行为）
    if (tab.containerId && !tab.pinned) {
      if (grouped[tab.containerId]) return;
      grouped[tab.containerId] = true;
      const ct = (data.containers || []).find(function (c) { return c.id === tab.containerId; });
      const members = tabs.filter(function (t) { return t.containerId === tab.containerId && !t.pinned; });
      const active = members.some(function (t) { return t.id === activeTabId; });
      const name = ct ? ct.name : '容器';
      html.push('<div class="ct-folder' + (active ? ' active' : '') + '" data-ct-folder="' + escapeHtml(tab.containerId) +
        '" style="--ct-color:' + escapeHtml(ct && ct.color ? ct.color : '#4c8dff') + '" title="' +
        escapeHtml(name + ' · ' + members.length + ' 个标签（点击展开）') + '">' +
        '<span class="ct-folder-icon">📁</span>' +
        '<span class="ct-folder-name">' + escapeHtml(name) + '</span>' +
        '<span class="ct-folder-count">' + members.length + '</span>' +
        '</div>');
      return;
    }
    const title = tab.title || '新标签页';
    const cls = 'tab' + (tab.id === activeTabId ? ' active' : '') + (tab.pinned ? ' pinned' : '') +
      (tab.incognito ? ' incognito' : '') + (tab.containerId ? ' ct' : '');
    const icon = tab.url ? siteIconHtml(tab.url, 'tab-favicon', (title || '网').trim().charAt(0)) : HOME_ICON_HTML;
    const ct = tab.containerId ? (data.containers || []).find(function (c) { return c.id === tab.containerId; }) : null;
    const ctStyle = ct ? ' style="--ct-color:' + escapeHtml(ct.color) + '"' : '';
    const ctName = ct ? '（' + ct.name + '容器）' : '';
    html.push('<div class="' + cls + '"' + ctStyle + ' draggable="true" data-id="' + tab.id + '" title="' +
      escapeHtml(title + ctName + (tab.incognito ? '（无痕）' : '')) + '（右键打开标签菜单）">' +
      icon +
      (tab.pinned
        ? '<svg class="tab-pin-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 14.5v6"/></svg>'
        : '') +
      '<span class="tab-title">' + escapeHtml(title) + '</span>' +
      (tab.pinned ? '' : '<button class="tab-close" data-close="' + tab.id + '" title="关闭标签页">×</button>') +
      '</div>');
  });
  $('tabs').innerHTML = html.join('');
  hideCtFolderMenu();
  scheduleSessionSave();
}

// 把标签纳入容器：右键菜单和「拖到容器文件夹」共用
async function moveTabToContainer(tabId, ctId) {
  const target = getTab(tabId);
  if (!target || !ctId) return;
  if (target.containerId === ctId) { setStatus('该标签已在这个容器里'); return; }
  const ct = (data.containers || []).find(function (c) { return c.id === ctId; });
  const ctName = ct ? ct.name : ctId;
  target.containerId = ctId;
  target.partition = 'persist:jw-ct-' + ctId;
  target.incognito = false;
  // 迁移到新分区必须重建 webview
  if (target.webview) { target.webview.remove(); target.webview = null; target.webviewReady = false; }
  if (target.url) navigateTab(tabId, target.url);
  else renderTabs();
  // 容器归属只按当前标签手工归纳，不再按域名自动归入
  setStatus('已移到容器「' + ctName + '」，使用独立登录分区');
}

// 批量关闭标签：移除 webview、修正 activeTabId，再刷新显示
function closeTabsByIds(ids) {
  if (!ids.length) return;
  const set = {};
  ids.forEach(function (id) { set[id] = true; });
  const wasActive = !!set[activeTabId];
  ids.forEach(function (id) {
    const t = getTab(id);
    if (t && t.webview) t.webview.remove();
  });
  tabs = tabs.filter(function (t) { return !set[t.id]; });
  if (!tabs.length) { createTab(); return; }
  if (wasActive) activeTabId = tabs[0].id;
  renderTabs();
  selectTab(activeTabId);
}

function togglePinTab(id) {
  const tab = getTab(id);
  if (!tab) return;
  tab.pinned = !tab.pinned;
  // 固定标签统一靠左排列，未固定的保持原有顺序排在后面
  tabs.sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0); });
  renderTabs();
  setStatus(tab.pinned ? '标签已固定' : '已取消固定');
}

/* 标签右键菜单：关闭标签 / 关闭其他标签 / 固定或取消固定 */
let tabMenuTabId = null;

function hideTabMenu() {
  tabMenuTabId = null;
  const box = $('tab-menu');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

function showTabMenu(id, x, y) {
  const tab = getTab(id);
  const box = $('tab-menu');
  if (!tab || !box) return;
  tabMenuTabId = id;
  hideTabsDropdown();
  hideExtPopup();
  hideBmMenu();
  hideBmMore();
  hideUsMenu();
  const title = tab.title || '新标签页';
  const containers = data.containers || [];
  const containerItems = containers.slice(0, 6).map(function (c) {
    return '<div class="tab-menu-item" data-tab-act="ct:' + escapeHtml(c.id) + '">' +
      '<span class="ct-dot" style="background:' + escapeHtml(c.color) + '"></span>移到容器「' + escapeHtml(c.name) + '」</div>';
  }).join('');
  const inCt = !!tab.containerId;
  // 容器归属只做手工归纳：只提供「移出容器」，不做域名记忆
  const ctActions = inCt ? '<div class="tab-menu-item" data-tab-act="ct-exit">↩ 移出容器</div>' : '';
  box.innerHTML =
    '<div class="tab-menu-head" title="' + escapeHtml(title) + '">' + escapeHtml(title) + '</div>' +
    '<div class="tab-menu-item" data-tab-act="incognito">🕶 新建无痕标签</div>' +
    (containerItems || inCt ? '<div class="tab-menu-sep"></div><div class="tab-menu-sep-title">容器分区</div>' + containerItems + ctActions : '') +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-tab-act="export-image">🖼 导出当前网页图片（长图）</div>' +
    '<div class="tab-menu-item" data-tab-act="export-video">🎬 导出当前网页视频</div>' +
    '<div class="tab-menu-item" data-tab-act="record-video">⏺ 录制当前网页视频</div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item danger" data-tab-act="close">✕ 关闭标签</div>' +
    '<div class="tab-menu-item" data-tab-act="close-others">关闭其他标签</div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-tab-act="close-unpinned">关闭非固定标签</div>' +
    '<div class="tab-menu-item" data-tab-act="close-left">关闭左侧标签</div>' +
    '<div class="tab-menu-item" data-tab-act="close-right">关闭右侧标签</div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-tab-act="pin">' + (tab.pinned ? '取消固定标签' : '📌 固定标签') + '</div>';
  box.classList.remove('hidden');
  // 靠近窗口边缘时把菜单收回可视区域
  const w = box.offsetWidth || 186;
  const h = box.offsetHeight || 170;
  box.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 6)) + 'px';
  box.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 6)) + 'px';

  box.querySelectorAll('[data-tab-act]').forEach(function (item) {
    item.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const act = item.getAttribute('data-tab-act');
      const targetId = tabMenuTabId;
      hideTabMenu();
      if (!targetId || !getTab(targetId)) return;
      if (act === 'close') {
        closeTab(targetId);
        setStatus('标签已关闭');
      } else if (act === 'incognito') {
        createIncognitoTab();
      } else if (act === 'export-image') {
        if (browserAPI.exportPageImage) browserAPI.exportPageImage(true);
      } else if (act === 'export-video') {
        if (browserAPI.exportPageVideo) browserAPI.exportPageVideo();
      } else if (act === 'record-video') {
        if (browserAPI.recordPageVideo) browserAPI.recordPageVideo();
      } else if (act.indexOf('ct:') === 0) {
        moveTabToContainer(targetId, act.slice(3));
      } else if (act === 'ct-exit') {
        unassignContainer(targetId);
      } else if (act === 'close-others') {
        closeTabsByIds(tabs.filter(function (t) { return t.id !== targetId; }).map(function (t) { return t.id; }));
        setStatus('已关闭其他标签');
      } else if (act === 'close-unpinned') {
        closeTabsByIds(tabs.filter(function (t) { return !t.pinned; }).map(function (t) { return t.id; }));
        setStatus('已关闭所有非固定标签');
      } else if (act === 'close-left' || act === 'close-right') {
        const idx = tabs.findIndex(function (t) { return t.id === targetId; });
        const list = act === 'close-left' ? tabs.slice(0, idx) : tabs.slice(idx + 1);
        closeTabsByIds(list.map(function (t) { return t.id; }));
        setStatus(act === 'close-left' ? '已关闭左侧标签' : '已关闭右侧标签');
      } else if (act === 'pin') {
        togglePinTab(targetId);
      }
    });
  });
}

// 标签栏空白处右键：全局快捷菜单（统一搜索 / 无痕 / 容器 / 场景 / 导出）
function showChromeMenu(x, y) {
  const box = $('tab-menu');
  if (!box) return;
  hideTabsDropdown(); hideExtPopup(); hideBmMenu(); hideBmMore(); hideUsMenu();
  tabMenuTabId = null;
  const cts = (data.containers || []).slice(0, 6).map(function (c) {
    return '<div class="tab-menu-item" data-global-act="newct:' + escapeHtml(c.id) + '">' +
      '<span class="ct-dot" style="background:' + escapeHtml(c.color) + '"></span>新建「' + escapeHtml(c.name) + '」容器标签</div>';
  }).join('');
  const scenes = (data.scenes || []).slice(0, 8).map(function (s) {
    return '<div class="tab-menu-item" data-global-act="scene:' + escapeHtml(s.id) + '">🎬 场景「' + escapeHtml(s.name) + '」</div>';
  }).join('');
  box.innerHTML =
    '<div class="tab-menu-head">简网快捷菜单</div>' +
    '<div class="tab-menu-item" data-global-act="newtab">＋ 新建标签</div>' +
    '<div class="tab-menu-item" data-global-act="incognito">🕶 新建无痕标签</div>' +
    (cts ? '<div class="tab-menu-sep"></div><div class="tab-menu-sep-title">容器标签</div>' + cts : '') +
    (scenes ? '<div class="tab-menu-sep"></div><div class="tab-menu-sep-title">场景工作台</div>' + scenes : '') +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-global-act="export-image">🖼 导出当前网页图片（长图）</div>' +
    '<div class="tab-menu-item" data-global-act="export-video">🎬 导出当前网页视频</div>' +
    '<div class="tab-menu-item" data-global-act="record-video">⏺ 录制当前网页视频</div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-global-act="workbench">⚙ 场景工作台设置</div>';
  box.classList.remove('hidden');
  const w = box.offsetWidth || 186, h = box.offsetHeight || 170;
  box.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 6)) + 'px';
  box.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 6)) + 'px';
  box.querySelectorAll('[data-global-act]').forEach(function (item) {
    item.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const act = item.getAttribute('data-global-act');
      hideTabMenu();
      if (act === 'newtab') createTab();
      else if (act === 'incognito') createIncognitoTab();
      else if (act === 'export-image') browserAPI.exportPageImage && browserAPI.exportPageImage(true);
      else if (act === 'export-video') browserAPI.exportPageVideo && browserAPI.exportPageVideo();
      else if (act === 'record-video') browserAPI.recordPageVideo && browserAPI.recordPageVideo();
      else if (act === 'workbench') { openPanel('settings'); renderSettingsCat('scenes'); }
      else if (act.indexOf('newct:') === 0) createContainerTab(act.slice(6));
      else if (act.indexOf('scene:') === 0) applyScene(act.slice(6));
    });
  });
}

/* ---------------- 快捷菜单（三点）/ 主题 / 隐私模式 / 打印 / 搜索引擎 ---------------- */

function engineList() {
  const saved = (data.settings && Array.isArray(data.settings.searchEngines)) ? data.settings.searchEngines : [];
  const list = saved.filter(function (e) { return e && e.url && e.url.indexOf('%s') !== -1; })
    .map(function (e) { return { key: e.id, name: e.name, short: e.short || e.name, url: e.url }; });
  if (list.length) return list;
  // 兼容尚未迁移的旧数据
  const legacy = [
    { key: 'baidu', name: '百度搜索', short: '百度', url: SEARCH_ENGINES.baidu },
    { key: 'bing', name: '必应搜索', short: '必应', url: SEARCH_ENGINES.bing }
  ];
  const custom = String((data.settings && data.settings.customSearchUrl) || '').trim();
  if (custom && custom.indexOf('%s') !== -1 && custom !== SEARCH_ENGINES.baidu) {
    legacy.push({ key: 'custom', name: '自定义搜索', short: '自定义', url: custom });
  }
  return legacy;
}

function currentEngine() {
  const key = data.settings.searchEngine || 'baidu';
  return engineList().find(function (e) { return e.key === key; }) || engineList()[0];
}

function engineTemplate(key) {
  const list = engineList();
  const e = list.find(function (x) { return x.key === key; });
  return (e && e.url) || (list[0] && list[0].url) || SEARCH_ENGINES.baidu;
}

function applyHomeEngineLabel() {
  const e = currentEngine();
  const box = $('home-engine-chips');
  if (box) {
    box.innerHTML = engineList().map(function (x) {
      return '<button class="home-eng-chip' + (x.key === e.key ? ' on' : '') + '" data-eng="' +
        escapeHtml(x.key) + '" title="' + escapeHtml(x.name) + '">' + escapeHtml(x.short) + '</button>';
    }).join('') + '<button class="home-eng-chip manage" id="eng-manage" title="配置搜索引擎">＋ 管理</button>';
    box.querySelectorAll('[data-eng]').forEach(function (btn) {
      btn.addEventListener('click', function (evt) { evt.stopPropagation(); selectEngine(btn.getAttribute('data-eng')); });
    });
    const mg = $('eng-manage');
    if (mg) mg.addEventListener('click', function () { openPanel('settings'); renderSettingsCat('engines'); });
  }
  const input = $('home-search-input');
  if (input) input.placeholder = I18N.getLang() === 'en' ? ('Search ' + e.short + ', or enter a URL') : ('搜索' + e.short + '，或输入网址');
}

function hideHomeEngineMenu() {
  const box = $('home-engine-menu');
  if (box) box.classList.add('hidden');
}

function showHomeEngineMenu() {
  const box = $('home-engine-menu');
  if (!box) return;
  hideMoreMenu();
  const cur = currentEngine().key;
  box.innerHTML = engineList().map(function (e) {
    return '<div class="home-engine-item' + (e.key === cur ? ' on' : '') + '" data-eng="' + escapeHtml(e.key) + '">' +
      escapeHtml(e.name) + '<span class="eng-check">' + (e.key === cur ? '✓' : '') + '</span></div>';
  }).join('') + '<div class="home-engine-tip">选择后立即生效，并同步为默认搜索引擎</div>';
  box.classList.remove('hidden');
  box.querySelectorAll('[data-eng]').forEach(function (el) {
    el.addEventListener('click', function (evt) { evt.stopPropagation(); hideHomeEngineMenu(); selectEngine(el.getAttribute('data-eng')); });
  });
}

async function selectEngine(key) {
  data.settings.searchEngine = key;
  if (draft) draft.searchEngine = key;
  applyHomeEngineLabel();
  const se = $('set-engine');
  if (se) se.value = key;
  try {
    const saved = await browserAPI.saveSettings({ searchEngine: key });
    if (saved) data.settings = Object.assign({}, data.settings, saved);
  } catch (err) { setStatus('搜索引擎切换失败'); return; }
  setStatus('已切换为' + currentEngine().name);
}

const THEME_LIST = [
  { key: 'light', name: '浅色', desc: '默认清爽', bg: '#f3f5f8', accent: '#2f6fed' },
  { key: 'midnight', name: '午夜蓝', desc: '深蓝 + 青蓝', bg: '#0d1524', accent: '#5fc8ff' },
  { key: 'violet', name: '暮光紫', desc: '暗紫 + 淡紫', bg: '#171326', accent: '#b48cff' },
  { key: 'sepia', name: '护眼', desc: '纸张米黄', bg: '#f5efe3', accent: '#a9682f' },
  { key: 'forest', name: '森林', desc: '低饱和绿', bg: '#eef3ec', accent: '#3f8b5b' }
];

function currentTheme() {
  const key = data.settings.theme || 'light';
  return THEME_LIST.find(function (t) { return t.key === key; }) || THEME_LIST[0];
}

function applyTheme() {
  const key = currentTheme().key;
  THEME_LIST.forEach(function (t) { document.body.classList.remove('theme-' + t.key); });
  if (key !== 'light') document.body.classList.add('theme-' + key);
}

function applyPrivacyIndicator() {
  const btn = $('btn-more');
  if (btn) btn.classList.toggle('privacy-on', !!data.settings.privacyMode);
}

function hideThemeMenu() {
  const box = $('theme-menu');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

function renderThemeMenu() {
  const box = $('theme-menu');
  if (!box) return;
  const cur = currentTheme().key;
  box.innerHTML = '<div class="tab-menu-head">选择主题</div>' +
    THEME_LIST.map(function (t) {
      return '<div class="theme-item' + (t.key === cur ? ' on' : '') + '" data-theme="' + t.key + '">' +
        '<span class="theme-swatch" style="background:' + t.bg + '"><i style="background:' + t.accent + '"></i></span>' +
        '<span>' + escapeHtml(t.name) + '</span><span class="theme-item-sub">' + escapeHtml(t.desc) + '</span>' +
        '<span class="theme-check">' + (t.key === cur ? '✓' : '') + '</span></div>';
    }).join('') + '<div class="theme-tip">点一下立即预览，可反复切换；只影响浏览器外壳配色</div>';
  box.querySelectorAll('[data-theme]').forEach(function (el) {
    el.addEventListener('click', function (evt) {
      evt.stopPropagation();
      setTheme(el.getAttribute('data-theme'));
      renderThemeMenu();
    });
  });
}

function showThemeMenu() {
  const box = $('theme-menu');
  const btn = $('btn-more');
  if (!box || !btn) return;
  hideTabMenu(); hideMoreMenu(); hideHomeEngineMenu(); hideCtFolderMenu(); hideTabsDropdown();
  renderThemeMenu();
  box.classList.remove('hidden');
  const r = btn.getBoundingClientRect();
  placeFloating(box, r.right - (box.offsetWidth || 228), r.bottom + 4);
}

async function setTheme(key) {
  if (!THEME_LIST.some(function (t) { return t.key === key; })) return;
  data.settings.theme = key;
  if (draft) draft.theme = key;
  applyTheme();
  try {
    const saved = await browserAPI.saveSettings({ theme: key });
    if (saved) data.settings = Object.assign({}, data.settings, saved);
  } catch (err) { /* 主题仍即时生效 */ }
  setStatus('已切换到「' + currentTheme().name + '」主题');
}

/* ---------------- 容器分区 ---------------- */

function hostOfUrl(url) {
  try {
    const h = new URL(String(url || '')).hostname.toLowerCase().replace(/^www\./, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(h) ? h : '';
  } catch (err) { return ''; }
}

function containerName(ctId) {
  const c = (data.containers || []).find(function (x) { return x.id === ctId; });
  return c ? c.name : ctId;
}

async function persistContainerRules(list) {
  try {
    const saved = await browserAPI.saveContainerRules(list);
    data.containerRules = saved || list;
  } catch (err) { setStatus('容器规则保存失败'); }
  return data.containerRules || [];
}

// 移出容器：退回常规分区（仅针对该标签，不影响其它标签）
async function unassignContainer(tabId) {
  const tab = getTab(tabId);
  if (!tab || !tab.containerId) return;
  const url = tab.url || '';
  tab.containerId = '';
  tab.partition = 'persist:wbrowser';
  tab.incognito = false;
  if (tab.webview) { tab.webview.remove(); tab.webview = null; tab.webviewReady = false; }
  if (url) navigateTab(tabId, url);
  else renderTabs();
  setStatus('已移出容器，退回常规分区');
}

/* ---------------- 容器收纳：标签栏里的容器文件夹 ---------------- */

let ctFolderMenuId = null;
let ctFolderAnchorId = null;
let ctFolderCtxId = null;

function hideCtFolderMenu() {
  const box = $('ct-folder-menu');
  if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
  ctFolderMenuId = null;
  ctFolderAnchorId = null;
}

function hideCtFolderCtx() {
  const box = $('ct-folder-ctx');
  if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
  ctFolderCtxId = null;
}

function ctFolderMembers(ctId) {
  return tabs.filter(function (t) { return t.containerId === ctId && !t.pinned; });
}

// 容器级操作：关闭 / 移出 该容器下的全部标签
function closeContainerAllTabs(ctId) {
  const ids = ctFolderMembers(ctId).map(function (t) { return t.id; });
  if (!ids.length) { setStatus('该容器没有可关闭的标签'); return; }
  closeTabsByIds(ids);
  setStatus('已关闭「' + containerName(ctId) + '」容器的 ' + ids.length + ' 个标签');
}

async function unassignContainerAllTabs(ctId) {
  const ids = ctFolderMembers(ctId).map(function (t) { return t.id; });
  if (!ids.length) { setStatus('该容器没有可移出的标签'); return; }
  hideCtFolderMenu();
  for (const id of ids) await unassignContainer(id);
  setStatus('已移出「' + containerName(ctId) + '」容器的 ' + ids.length + ' 个标签');
}

function renderCtFolderMenu(ctId, anchor) {
  const box = $('ct-folder-menu');
  if (!box || !anchor) return;
  const ct = (data.containers || []).find(function (c) { return c.id === ctId; });
  const name = ct ? ct.name : '容器';
  const color = ct && ct.color ? ct.color : '#4c8dff';
  const members = ctFolderMembers(ctId);
  ctFolderMenuId = ctId;
  ctFolderAnchorId = ctId;
  box.innerHTML = '<div class="tabs-dd-head"><span><span class="ct-folder-dot" style="background:' + escapeHtml(color) +
    '"></span><span class="ct-folder-title-name">' + escapeHtml(name) + '</span></span><span>' + members.length + ' 个标签</span></div>' +
    (members.length ? members.map(function (t) {
      return '<div class="tabs-dd-item' + (t.id === activeTabId ? ' active' : '') + '" data-ct-tab="' + escapeHtml(t.id) + '">' +
        (t.url ? siteIconHtml(t.url, 'dd-favicon', (t.title || '网').trim().charAt(0)) : HOME_ICON_HTML) +
        '<span class="tabs-dd-name">' + escapeHtml(t.title || '新标签页') + '</span>' +
        '<button class="ct-folder-x" data-ct-close="' + escapeHtml(t.id) + '" title="关闭该标签">×</button>' +
        '<button class="ct-folder-exit" data-ct-exit="' + escapeHtml(t.id) + '" title="移出容器，退回常规标签">↩</button>' +
        '</div>';
    }).join('') : '<div class="tabs-dd-empty">该容器还没有标签</div>') +
    '<div class="ct-folder-foot">' +
      '<button class="btn btn-small" id="ct-folder-new">＋ 在此容器新建标签</button>' +
      '<button class="btn btn-small" id="ct-folder-manage">管理容器</button>' +
    '</div>';
  const r = anchor.getBoundingClientRect();
  placeFloating(box, r.left, r.bottom + 4);
  box.classList.remove('hidden');

  box.querySelectorAll('[data-ct-tab]').forEach(function (row) {
    row.addEventListener('click', function () {
      const id = row.getAttribute('data-ct-tab');
      hideCtFolderMenu();
      selectTab(id);
    });
  });
  box.querySelectorAll('[data-ct-close]').forEach(function (btn) {
    btn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const id = btn.getAttribute('data-ct-close');
      closeTab(id);
      // 关闭后刷新下拉内容，保持当前容器菜单可用
      const anchorNow = $('tabs').querySelector('.ct-folder[data-ct-folder="' + ctId + '"]');
      if (ctFolderMembers(ctId).length && anchorNow) renderCtFolderMenu(ctId, anchorNow);
      else hideCtFolderMenu();
    });
  });
  box.querySelectorAll('[data-ct-exit]').forEach(function (btn) {
    btn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      unassignContainer(btn.getAttribute('data-ct-exit')).then(function () {
        if (ctFolderMembers(ctId).length) {
          const anchorNow = $('tabs').querySelector('.ct-folder[data-ct-folder="' + ctId + '"]');
          if (anchorNow) renderCtFolderMenu(ctId, anchorNow); else hideCtFolderMenu();
        } else hideCtFolderMenu();
      });
    });
  });
  const nb = $('ct-folder-new');
  if (nb) nb.addEventListener('click', function (evt) {
    evt.stopPropagation();
    hideCtFolderMenu();
    createContainerTab(ctId);
  });
  const mb = $('ct-folder-manage');
  if (mb) mb.addEventListener('click', function (evt) {
    evt.stopPropagation();
    hideCtFolderMenu();
    openPanel('settings');
    renderSettingsCat('containers');
  });
}

function showCtFolderCtx(ctId, x, y) {
  const box = $('ct-folder-ctx');
  if (!box) return;
  hideTabMenu(); hideBookmarkDropdown(); hideTabsDropdown(); hideExtPopup(); hideUsMenu(); hideBmMore();
  const n = ctFolderMembers(ctId).length;
  ctFolderCtxId = ctId;
  box.innerHTML =
    '<div class="tab-menu-head">' + escapeHtml(containerName(ctId)) + ' 容器</div>' +
    '<div class="tab-menu-item" data-ct-ctx="open">📂 展开标签列表</div>' +
    '<div class="tab-menu-item" data-ct-ctx="new">＋ 在此容器新建标签</div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item' + (n ? '' : ' disabled') + '" data-ct-ctx="close-all">✕ 关闭全部标签（' + n + '）</div>' +
    '<div class="tab-menu-item' + (n ? '' : ' disabled') + '" data-ct-ctx="exit-all">↩ 移出全部标签（' + n + '）</div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-ct-ctx="manage">⚙ 管理容器</div>';
  box.classList.remove('hidden');
  placeFloating(box, x, y);
  box.querySelectorAll('[data-ct-ctx]').forEach(function (item) {
    item.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const act = item.getAttribute('data-ct-ctx');
      const id = ctFolderCtxId;
      hideCtFolderCtx();
      if (!id) return;
      if (act === 'open') {
        const folderEl = $('tabs').querySelector('.ct-folder[data-ct-folder="' + id + '"]');
        if (folderEl) { hideCtFolderMenu(); renderCtFolderMenu(id, folderEl); }
      } else if (act === 'new') {
        createContainerTab(id);
      } else if (act === 'close-all') {
        closeContainerAllTabs(id);
        hideCtFolderMenu();
      } else if (act === 'exit-all') {
        unassignContainerAllTabs(id);
      } else if (act === 'manage') {
        openPanel('settings');
        renderSettingsCat('containers');
      }
    });
  });
}

function toggleCtFolderMenu(ctId, anchor) {
  const box = $('ct-folder-menu');
  if (!box || box.classList.contains('hidden') || ctFolderMenuId !== ctId) renderCtFolderMenu(ctId, anchor);
  else hideCtFolderMenu();
}

async function togglePrivacyMode() {
  const next = !data.settings.privacyMode;
  data.settings.privacyMode = next;
  if (draft) draft.privacyMode = next;
  applyPrivacyIndicator();
  try {
    const saved = await browserAPI.saveSettings({ privacyMode: next });
    if (saved) data.settings = Object.assign({}, data.settings, saved);
  } catch (err) { /* 状态仍即时生效 */ }
  showToast('隐私模式', next ? '已开启 · 新建标签默认无痕' : '已关闭', next ? 'done' : '');
}

async function printCurrentPage() {
  const t = currentTab();
  if (!t || !t.webview) { setStatus('当前没有可打印的网页'); return; }
  try {
    const r = await browserAPI.printPage();
    if (r && r.ok === false) setStatus('打印失败：' + (r.error || '未找到网页'));
    else setStatus('已打开打印对话框');
  } catch (err) { setStatus('打印失败：' + err.message); }
}

function hideMoreMenu() {
  const box = $('more-menu');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

function showMoreMenu() {
  const box = $('more-menu');
  const btn = $('btn-more');
  if (!box || !btn) return;
  hideTabMenu(); hideHomeEngineMenu(); hideBmMenu(); hideBmMore(); hideTabsDropdown(); hideUsMenu();
  const privacy = !!data.settings.privacyMode;
  const th = currentTheme();
  box.innerHTML = '<div class="tab-menu-head">快捷菜单</div>' +
    '<div class="tab-menu-item" data-more="theme">🎨 主题<span class="more-menu-state">' + escapeHtml(th.name) + '</span></div>' +
    '<div class="tab-menu-item' + (privacy ? ' checked' : '') + '" data-more="privacy">🛡 隐私模式<span class="more-menu-state">' + (privacy ? '已开启' : '已关闭') + '</span></div>' +
    '<div class="tab-menu-item" data-more="incognito">🕶 新建无痕标签<span class="more-menu-state">Ctrl+N</span></div>' +
    '<div class="tab-menu-sep"></div>' +
    '<div class="tab-menu-item" data-more="find">🔎 在当前网页查找<span class="more-menu-state">Ctrl+Shift+F</span></div>' +
    '<div class="tab-menu-item" data-more="settings">⚙ 设置</div>' +
    '<div class="tab-menu-item" data-more="about">ℹ 关于简网</div>';
  box.classList.remove('hidden');
  const r = btn.getBoundingClientRect();
  placeFloating(box, r.right - (box.offsetWidth || 218), r.bottom + 4);
  box.querySelectorAll('[data-more]').forEach(function (item) {
    item.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const act = item.getAttribute('data-more');
      hideMoreMenu();
      if (act === 'theme') showThemeMenu();
      else if (act === 'privacy') togglePrivacyMode();
      else if (act === 'incognito') createIncognitoTab();
      else if (act === 'find') openFindBar();
      else if (act === 'settings') openPanel('settings');
      else if (act === 'about') openAboutPanel();
    });
  });
}

/* ---------------- 标签栏：扩展快捷入口 + 展开全部标签 ---------------- */

function hideExtPopup() {
  const pop = $('ext-popup');
  if (!pop) return;
  pop.classList.add('hidden');
  const view = $('ext-popup-view');
  if (view) view.removeAttribute('src');
}

async function renderExtBar() {
  const box = $('ext-bar');
  if (!box) return;
  let list = [];
  try { list = await browserAPI.listExtensions(); } catch (err) { list = []; }
  data.extensions = list || [];
  const shown = data.extensions.filter(function (e) { return e.showInBar; });
  box.innerHTML = shown.map(function (e) {
    const label = escapeHtml(e.name) + (e.incompatible ? '（内核不兼容，请用内置用户脚本）' : (e.loaded ? '' : '（未加载）'));
    return '<button class="ext-btn' + (e.loaded && !e.incompatible ? '' : ' unloaded') + '" data-ext-id="' + escapeHtml(e.id) +
      '" title="' + label + '">' + (e.icon ? '<img src="' + e.icon + '" alt="">' : '🧩') + '</button>';
  }).join('');
  box.querySelectorAll('[data-ext-id]').forEach(function (btn) {
    btn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const ext = data.extensions.find(function (e) { return e.id === btn.getAttribute('data-ext-id'); });
      if (!ext) return;
      if (ext.incompatible) {
        showToast(ext.name, 'Electron 内核不支持此扩展，请用「设置 → 用户脚本」', '');
        return;
      }
      openExtPopup(ext);
    });
  });
}

/* ---------------- 标签栏：用户脚本快捷入口 ---------------- */

function hideUsMenu() {
  const box = $('us-bar-menu');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

async function renderUsBar() {
  const btn = $('us-bar-btn');
  if (!btn) return;
  let list = [];
  try { list = await browserAPI.listUserscripts(); } catch (err) { list = []; }
  data.userscripts = list || [];
  if (!data.userscripts.length) {
    btn.classList.add('hidden');
    hideUsMenu();
    return;
  }
  btn.classList.remove('hidden');
  const on = data.userscripts.filter(function (s) { return s.enabled; }).length;
  btn.title = '用户脚本（' + on + '/' + data.userscripts.length + ' 已启用）';
  const menu = $('us-bar-menu');
  if (menu && !menu.classList.contains('hidden')) showUsMenu();
}

async function showUsMenu() {
  const btn = $('us-bar-btn');
  const box = $('us-bar-menu');
  if (!btn || !box) return;
  hideTabMenu(); hideBookmarkDropdown(); hideTabsDropdown(); hideBmMenu(); hideBmMore(); hideExtPopup();
  let items = [];
  try { items = (await browserAPI.listUserscripts()) || []; } catch (err) { items = []; }
  data.userscripts = items;

  let url = '';
  const tab = getTab(activeTabId);
  if (tab && tab.webview && tab.webview.getURL) {
    try { url = tab.webview.getURL(); } catch (err) { /* 忽略 */ }
  }
  if (!/^https?:\/\//i.test(url)) url = (tab && tab.url) || '';
  let hits = [];
  if (/^https?:\/\//i.test(url)) {
    try { hits = (await browserAPI.getUserscriptsFor(url, { includeDisabled: true })) || []; } catch (err) { hits = []; }
  }
  const hitIds = {};
  hits.forEach(function (h) { if (!h.manual && h.enabled !== false) hitIds[h.id] = true; });

  box.innerHTML =
    '<div class="us-menu-head"><span>用户脚本</span><span>' + items.length + ' 个</span></div>' +
    '<div class="us-menu-sub">' + (/^https?:\/\//i.test(url)
      ? '当前网页自动生效：' + Object.keys(hitIds).length + ' 个'
      : '在网页标签中打开可查看生效脚本') + '</div>' +
    (items.length ? items.map(function (s) {
      return '<div class="us-menu-row' + (s.enabled ? '' : ' us-menu-off') + '">' +
        '<span class="us-menu-name" title="' + escapeHtml(s.name) + '">' + escapeHtml(s.name) + '</span>' +
        (s.manual ? '<span class="us-menu-manual">手动</span>'
          : (hitIds[s.id] ? '<span class="us-menu-hit">生效中</span>'
            : (hits.some(function (h) { return h.id === s.id; }) ? '<span class="us-menu-off">已停用</span>' : ''))) +
        '<button class="us-menu-switch" data-us-menu-run="' + escapeHtml(s.id) + '" title="在当前网页立即执行">▶</button>' +
        '<button class="us-menu-switch" data-us-menu-toggle="' + escapeHtml(s.id) + '">' +
        (s.enabled ? '停用' : '启用') + '</button></div>';
    }).join('') : '<div class="tabs-dd-empty">还没有脚本</div>') +
    '<div class="us-menu-foot">' +
    '<button class="btn btn-small btn-primary" id="us-menu-run">立即执行</button>' +
    '<button class="btn btn-small" id="us-menu-manage">管理脚本</button>' +
    '<button class="btn btn-small" id="us-menu-reload">刷新网页</button>' +
    '</div>';

  box.querySelectorAll('[data-us-menu-toggle]').forEach(function (b) {
    b.addEventListener('click', async function (evt) {
      evt.stopPropagation();
      const s = items.find(function (x) { return x.id === b.getAttribute('data-us-menu-toggle'); });
      await browserAPI.setUserscriptEnabled(s.id, !s.enabled);
      setStatus(s.enabled ? '脚本已停用，刷新网页后生效' : '脚本已启用，刷新网页后生效');
      showUsMenu();
      renderUsBar();
    });
  });
  box.querySelectorAll('[data-us-menu-run]').forEach(function (b) {
    b.addEventListener('click', function (evt) {
      evt.stopPropagation();
      hideUsMenu();
      runUserscriptsOnActiveTab(b.getAttribute('data-us-menu-run'));
    });
  });
  const runAll = $('us-menu-run');
  if (runAll) runAll.addEventListener('click', function () { hideUsMenu(); runUserscriptsOnActiveTab(); });
  const manage = $('us-menu-manage');
  if (manage) manage.addEventListener('click', function () { hideUsMenu(); openPanel('userscripts'); });
  const reload = $('us-menu-reload');
  if (reload) reload.addEventListener('click', function () {
    const t = getTab(activeTabId);
    if (t && t.webview && t.webview.reload) t.webview.reload();
    hideUsMenu();
  });

  const rect = btn.getBoundingClientRect();
  box.style.left = Math.max(4, Math.min(rect.left - 40, window.innerWidth - 300)) + 'px';
  box.style.top = (rect.bottom + 4) + 'px';
  box.classList.remove('hidden');
}

function openExtPopup(ext) {
  const pop = $('ext-popup');
  if (!pop) return;
  hideTabsDropdown();
  hideTabMenu();
  hideBookmarkDropdown();
  hideUsMenu();
  if (!ext.popup) {
    showToast(ext.name, ext.loaded ? '该扩展没有弹出界面，功能会在网页中自动生效' : '扩展未加载，请重启浏览器', '');
    return;
  }
  $('ext-popup-title').textContent = ext.name;
  const view = $('ext-popup-view');
  if (view) view.setAttribute('src', ext.popup);
  pop.style.right = '12px';
  pop.style.top = '46px';
  pop.classList.remove('hidden');
}

function hideTabsDropdown() {
  const box = $('tabs-dropdown');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

function renderTabsDropdown() {
  const box = $('tabs-dropdown');
  if (!box) return;
  box.innerHTML = '<div class="tabs-dd-head"><span>全部标签页</span><span>' + tabs.length + ' 个</span></div>' +
    (tabs.length ? tabs.map(function (t) {
      return '<div class="tabs-dd-item' + (t.id === activeTabId ? ' active' : '') + '" data-tab-id="' + escapeHtml(t.id) + '">' +
        (t.url ? siteIconHtml(t.url, 'dd-favicon', (t.title || '网').trim().charAt(0)) : HOME_ICON_HTML) +
        '<span class="tabs-dd-name">' + escapeHtml(t.title || '新标签页') + '</span>' +
        (t.pinned ? '<span class="tabs-dd-pin">固定</span>' : '') +
        '<button class="tabs-dd-close" data-tab-close="' + escapeHtml(t.id) + '" title="关闭标签">×</button>' +
        '</div>';
    }).join('') : '<div class="tabs-dd-empty">暂无标签页</div>');

  const rect = $('tabs-more').getBoundingClientRect();
  box.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - 260)) + 'px';
  box.style.top = (rect.bottom + 4) + 'px';
  box.classList.remove('hidden');

  box.querySelectorAll('.tabs-dd-item').forEach(function (row) {
    row.addEventListener('click', function () {
      selectTab(row.getAttribute('data-tab-id'));
      hideTabsDropdown();
    });
  });
  box.querySelectorAll('[data-tab-close]').forEach(function (btn) {
    btn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      closeTab(btn.getAttribute('data-tab-close'));
      renderTabsDropdown();
    });
  });
}

function updateToolbar() {
  const tab = currentTab();
  const webview = tab && tab.webview;

  let canBack = false;
  let canForward = false;
  if (webview) {
    try {
      canBack = !!webview.canGoBack();
      canForward = !!webview.canGoForward();
    } catch (err) {
      canBack = false;
      canForward = false;
    }
  }
  $('btn-back').disabled = !canBack;
  $('btn-forward').disabled = !canForward;
  $('btn-reload').disabled = !webview;
  $('btn-star').disabled = !tab || !tab.url;

  $('address').value = tab && !tab.isHome ? (tab.url || '') : '';
  const bookmarked = tab && tab.url && findBookmarkByUrl(data.bookmarks || [], tab.url);
  $('btn-star').classList.toggle('on', !!bookmarked);
  $('btn-star').title = bookmarked ? '已收藏 · 点击移除' : '收藏当前网页';
}

function selectTab(id) {
  const tab = getTab(id);
  if (!tab) return;
  activeTabId = id;
  // 会话恢复时非活动标签只存了 URL，切到它时才真正创建 webview 加载
  if (tab.url && !tab.webview) navigateTab(tab.id, tab.url);
  tabs.forEach(function (t) {
    if (!t.webview) return;
    if (t.id === id) t.webview.classList.add('visible');
    else t.webview.classList.remove('visible');
  });
  $('homepage').classList.toggle('hidden', !tab.isHome);
  // 每次进入首页都按当前设置重新渲染，避免使用旧的分类/网址内容
  if (tab.isHome) {
    renderHome();
    // 标签标题必须跟随当前显示内容，不能残留上一个网页的标题
    tab.title = '首页';
  }
  renderTabs();
  updateToolbar();
  setStatus(tab.isHome ? '就绪' : tab.url || '就绪');
  // 让主进程知道当前活动网页，右键 / 命令面板的导出与录制才能定位到正确页面
  if (tab.webview && tab.webview.getWebContentsId && browserAPI.setActiveGuest) {
    try { browserAPI.setActiveGuest(tab.webview.getWebContentsId()); } catch (err) { /* 忽略 */ }
  }
  // 查找条打开时切换标签，重新对当前网页执行查找
  const fb = $('find-bar');
  if (fb && !fb.classList.contains('hidden') && findState.text) {
    setTimeout(function () { runFind(true); }, 350);
  }
}

/* ---------------- 内置用户脚本：注入执行（主世界） ---------------- */

// 生成 GM_* 兼容层包装：每个脚本独立闭包，互不污染，且 GM 值按脚本隔离
function buildUserscriptWrapper(script, values) {
  const meta = {
    script: {
      name: script.name || '', version: script.version || '',
      namespace: script.namespace || '', description: script.description || '',
      runAt: script.runAt || 'document-end', grants: script.grants || []
    },
    scriptMetaStr: script.metaStr || '', scriptHandler: '简网内置用户脚本',
    scriptSource: script.source || '', version: '1.0'
  };
  const head = [
    '(function () {',
    "'use strict';",
    'const __jwId = ' + JSON.stringify(script.id) + ';',
    'const __jwGM = window.__jianwangGM || {};',
    'const __jwValues = ' + JSON.stringify(values || {}) + ';',
    'const GM_info = ' + JSON.stringify(meta) + ';',
    'const unsafeWindow = window;',
    'function GM_addStyle(css) {',
    '  try { const s = document.createElement("style"); s.textContent = String(css);',
    '    (document.head || document.documentElement).appendChild(s); return s; }',
    '  catch (e) { return null; }',
    '}',
    'function GM_getValue(k, d) {',
    '  return Object.prototype.hasOwnProperty.call(__jwValues, k) ? __jwValues[k] : (d === undefined ? undefined : d);',
    '}',
    'function GM_setValue(k, v) {',
    '  __jwValues[k] = v; if (__jwGM.setValue) __jwGM.setValue(__jwId, k, v);',
    '}',
    'function GM_deleteValue(k) {',
    '  delete __jwValues[k]; if (__jwGM.deleteValue) __jwGM.deleteValue(__jwId, k);',
    '}',
    'function GM_listValues() { return Object.keys(__jwValues); }',
    'function GM_setClipboard(t) {',
    '  if (__jwGM.setClipboard) __jwGM.setClipboard(String(t));',
    '  else if (navigator.clipboard) navigator.clipboard.writeText(String(t)).catch(function(){});',
    '}',
    'function GM_openInTab(url, opts) {',
    '  if (__jwGM.openTab) __jwGM.openTab(String(url)); else window.open(String(url), "_blank");',
    '  return { close: function () {} };',
    '}',
    'function GM_notification(a, b) {',
    '  const text = (a && typeof a === "object") ? (a.text || "") : String(a || "");',
    '  const title = (a && typeof a === "object") ? (a.title || "") : String(b || "");',
    '  if (__jwGM.notify) __jwGM.notify(text, title);',
    '}',
    'function GM_xmlhttpRequest(details) {',
    '  const p = __jwGM.request ? __jwGM.request({',
    '    url: details.url, method: details.method, headers: details.headers,',
    '    data: details.data, timeout: details.timeout',
    '  }) : Promise.resolve({ ok: false, error: "GM 桥接不可用" });',
    '  p.then(function (r) {',
    '    const resp = { status: r.status || 0, statusText: r.statusText || "",',
    '      responseText: r.responseText || "", responseHeaders: r.responseHeaders || {},',
    '      finalUrl: details.url, context: details.context };',
    '    if (r.ok) { if (typeof details.onload === "function") details.onload(resp); }',
    '    else if (typeof details.onerror === "function") details.onerror({ error: r.error || "请求失败", response: resp });',
    '    if (typeof details.onloadend === "function") details.onloadend(resp);',
    '  }).catch(function (e) {',
    '    if (typeof details.onerror === "function") details.onerror({ error: String(e) });',
    '  });',
    '  return { abort: function () {} };',
    '}',
    'try {'
  ].join('\n');
  const tail = '\n} catch (e) { console.error("[简网用户脚本] " + GM_info.script.name + " 执行出错：", e); }\n})();';
  return head + '\n' + String(script.source || '') + '\n' + tail;
}

// phase: 'start' / 'ready'
// 注意：webview 的 did-start-loading 时目标文档尚未就绪（可能是空白页或上一页的残留文档），
// 在那里注入 document-start 脚本会被记成「已注入」，等真正页面加载完反而不再注入 —— 脚本看似装上了却不生效。
// 因此统一在 dom-ready 之后注入，必要时由 did-finish-loading / did-stop-loading 补跑。
async function injectUserscripts(webview, phase, fallbackUrl) {
  if (phase === 'start') return;
  if (!webview || !browserAPI.getUserscriptsFor) return;
  let url = '';
  try { url = webview.getURL ? webview.getURL() : ''; } catch (e) { /* 忽略 */ }
  if (!/^https?:\/\//i.test(url)) url = fallbackUrl || '';
  if (!/^https?:\/\//i.test(url)) return;
  if (!webview.__jwInjected || webview.__jwInjected.url !== url) {
    webview.__jwInjected = { url: url, ids: {} };
  }
  // 多个加载事件会并发触发注入，串行化以免去重集合被重复读取
  if (webview.__jwInjecting) return;
  webview.__jwInjecting = true;
  try {
    let scripts;
    try { scripts = await browserAPI.getUserscriptsFor(url); } catch (e) { return; }
    if (!scripts || !scripts.length) return;
    for (const s of scripts) {
      if (webview.__jwInjected.ids[s.id] || s.manual) continue;
      let values = {};
      try { values = await browserAPI.getUserscriptValues(s.id) || {}; } catch (e) { /* 无存储时忽略 */ }
      try {
        await webview.executeJavaScript(buildUserscriptWrapper(s, values), false);
        webview.__jwInjected.ids[s.id] = true;
      } catch (e) {
        console.error('[简网用户脚本] 注入失败：' + s.name, e);
      }
    }
  } finally {
    webview.__jwInjecting = false;
  }
}

// 主动执行：等网页加载完（或登录后）由用户点一下再跑脚本，绕过自动注入的去重
// onlyId 为空时执行当前网页匹配的全部脚本（含「仅手动」脚本）
async function runUserscriptsOnActiveTab(onlyId) {
  const tab = getTab(activeTabId);
  const wv = tab && tab.webview;
  if (!wv) { showToast('用户脚本', '请先打开一个网页标签', ''); return 0; }
  let url = '';
  try { url = wv.getURL ? wv.getURL() : ''; } catch (err) { /* 忽略 */ }
  if (!/^https?:\/\//i.test(url)) url = tab.url || '';
  if (!/^https?:\/\//i.test(url)) { showToast('用户脚本', '当前标签不是网页', ''); return 0; }
  let scripts;
  // 手动点「执行」时把停用的脚本也算进来，避免明明装了脚本却提示「没有匹配的脚本」
  try { scripts = (await browserAPI.getUserscriptsFor(url, { includeDisabled: true })) || []; }
  catch (err) { scripts = []; }
  if (onlyId) scripts = scripts.filter(function (s) { return s.id === onlyId; });
  if (!scripts.length) { showToast('用户脚本', '当前网页没有匹配的脚本', ''); return 0; }
  let n = 0;
  for (const s of scripts) {
    let values = {};
    try { values = (await browserAPI.getUserscriptValues(s.id)) || {}; } catch (err) { /* 忽略 */ }
    try {
      await wv.executeJavaScript(buildUserscriptWrapper(s, values), false);
      n++;
    } catch (err) {
      console.error('[简网用户脚本] 手动执行失败：' + s.name, err);
    }
  }
  showToast('用户脚本', '已在当前网页执行 ' + n + ' 个脚本' + (scripts.some(function (s) { return s.enabled === false; }) ? '（含已停用脚本）' : ''), 'done');
  setStatus('已手动执行 ' + n + ' 个用户脚本');
  return n;
}

// 容器标签用独立 session 分区；无痕用临时分区；其余共用主分区
function partitionFor(tab) {
  if (tab.incognito) return 'jw-incognito';
  if (tab.containerId) return 'persist:jw-ct-' + String(tab.containerId).replace(/[^a-z0-9_-]/gi, '');
  return tab.partition || 'persist:wbrowser';
}

function createWebview(tab, initialUrl) {
  const webview = document.createElement('webview');
  webview.setAttribute('partition', partitionFor(tab));
  webview.setAttribute('nodeintegration', 'false');
  webview.setAttribute('contextisolation', 'true');
  webview.setAttribute('plugins', 'false');
  webview.setAttribute('allowpopups', 'true');
  // 注入登录密码自动保存/填充脚本（隔离世界中运行，仅用 ipcRenderer 通信）
  if (data.webviewPreload) webview.setAttribute('preload', data.webviewPreload);
  $('webviews').appendChild(webview);
  tab.webview = webview;
  tab.webviewReady = false;

  webview.addEventListener('did-start-loading', function () {
    injectSelectionTools(webview);
    if (tab.id === activeTabId) setStatus('正在加载...');
  });

  webview.addEventListener('dom-ready', function () {
    tab.webviewReady = true;
    injectBlocker(webview);
    injectSelectionTools(webview);
    injectUserscripts(webview, 'ready', tab.url);
    captureFavicon(tab, webview);
    if (tab.id === activeTabId && browserAPI.setActiveGuest && webview.getWebContentsId) {
      try { browserAPI.setActiveGuest(webview.getWebContentsId()); } catch (err) { /* 忽略 */ }
    }
  });

  webview.addEventListener('did-finish-loading', function () {
    injectBlocker(webview);
    injectSelectionTools(webview);
    injectUserscripts(webview, 'ready', tab.url);
    if (tab.id === activeTabId) setStatus('就绪');
  });

  webview.addEventListener('did-stop-loading', function () {
    injectBlocker(webview);
    injectSelectionTools(webview);
    injectUserscripts(webview, 'ready', tab.url);
    if (tab.id === activeTabId) setStatus('就绪');
  });

  webview.addEventListener('did-navigate', function (evt) {
    onNavigated(tab, evt.url);
  });

  webview.addEventListener('did-navigate-in-page', function (evt) {
    if (evt.url && evt.url !== tab.url) onNavigated(tab, evt.url, true);
  });

  webview.addEventListener('page-title-updated', function (evt) {
    // 回到首页后 webview 仍在后台，其标题事件不能覆盖「首页」标签名
    if (tab.isHome) return;
    if (evt.title) {
      tab.title = evt.title;
      renderTabs();
    }
  });

  // Chromium 上报网页声明的图标，按域名缓存后用于标签/收藏/首页
  webview.addEventListener('page-favicon-updated', function (evt) {
    captureFavicon(tab, webview, evt && evt.favicons);
  });

  // 网页内文本查找：只处理当前查找请求的计数与高亮序号
  webview.addEventListener('found-in-page', function (evt) {
    const r = evt && evt.result;
    if (!r || !findState.text || webview !== findGuest()) return;
    // Chromium 会用后续请求覆盖前一次查找，这里接受最新结果而不按 requestId 丢弃
    if (r.requestId) findState.requestId = r.requestId;
    findState.matches = r.matches || 0;
    findState.active = r.activeMatchOrdinal || 0;
    updateFindCount();
  });

  webview.addEventListener('did-fail-load', function (evt) {
    if (evt.errorCode !== -3 && tab.id === activeTabId) {
      setStatus('加载失败：' + (evt.errorDescription || evt.errorCode));
    }
  });

  if (initialUrl) webview.setAttribute('src', initialUrl);

  return webview;
}

function onNavigated(tab, url, inPage) {
  if (!url) return;
  // 内置文件浏览页的地址只是实现细节，地址栏必须保持显示文档本身的 file:// 地址
  if (tab.viewer && /viewer\.html/i.test(url)) return;
  if (!/^(https?|file):\/\//i.test(url)) return;
  if (tab.url === url && !inPage) return;
  tab.url = url;
  tab.isHome = false;
  if (tab.id === activeTabId) {
    $('address').value = url;
    updateToolbar();
  }
  if (/^https?:\/\//i.test(url)) {
    browserAPI.addHistory({ url: url, title: tab.title || url }).catch(function () {});
  }
}

function navigateTab(id, input) {
  const tab = getTab(id);
  if (!tab) return;
  const url = normalizeUrl(input);
  if (!url) return;
  tab.url = url;
  tab.isHome = false;
  // 本地文件用内置网页控件（assets/viewer.html）浏览：Chromium 原生 PDF/视频/图片渲染，
  // 直接把 file://xxx.pdf 设为 webview.src 会 ERR_FAILED(-2) 毫无反应。
  const local = /^file:\/\//i.test(url) ? url : '';
  const isHtml = /\.html?$/i.test(local.split('#')[0].split('?')[0]);
  tab.viewer = !!(local && !isHtml && data.viewerUrl);
  tab.localFile = tab.viewer ? local : '';
  const loadUrl = tab.viewer ? data.viewerUrl + '?src=' + encodeURIComponent(local) : url;
  if (!tab.webview) {
    createWebview(tab, loadUrl);
  } else if (tab.webviewReady) {
    try {
      tab.webview.loadURL(loadUrl);
    } catch (err) {
      setStatus('无法打开该地址：' + (err && err.message ? err.message : err));
      return;
    }
  } else {
    tab.webview.setAttribute('src', loadUrl);
  }
  if (tab.id === activeTabId) {
    $('homepage').classList.add('hidden');
    tabs.forEach(function (t) {
      if (!t.webview) return;
      if (t.id === tab.id) t.webview.classList.add('visible');
      else t.webview.classList.remove('visible');
    });
    $('address').value = url;
  }
  renderTabs();
  updateToolbar();
  setStatus('正在加载 ' + url);
}

function createTab(url, title) {
  // 隐私模式开启时，之后新建的标签一律走临时无痕分区（不落盘、不保留 Cookie）
  const privacy = !!data.settings.privacyMode;
  const tab = {
    id: uid('tab'),
    title: title || (privacy ? '无痕标签页' : '新标签页'),
    url: url || '',
    webview: null,
    isHome: !url,
    pinned: false,
    incognito: privacy,
    partition: privacy ? 'jw-incognito' : 'persist:wbrowser'
  };
  tabs.push(tab);
  selectTab(tab.id);
  if (url) navigateTab(tab.id, url);
  else renderTabs();
  return tab;
}

function closeTab(id) {
  const index = tabs.findIndex(function (t) { return t.id === id; });
  if (index === -1) return;
  const tab = tabs[index];
  if (tab.webview) tab.webview.remove();
  tabs.splice(index, 1);
  if (tabs.length === 0) {
    createTab();
    return;
  }
  if (activeTabId === id) {
    const next = tabs[Math.max(0, index - 1)];
    selectTab(next.id);
  } else {
    renderTabs();
  }
}

function goHome() {
  const tab = currentTab();
  if (!tab) return;
  const custom = (data.settings.homepageUrl || '').trim();
  if (custom) {
    navigateTab(tab.id, custom);
    return;
  }
  tab.isHome = true;
  tab.url = '';
  tab.title = '首页';
  if (tab.webview) tab.webview.classList.remove('visible');
  $('homepage').classList.remove('hidden');
  $('address').value = '';
  renderHome();
  renderTabs();
  updateToolbar();
  setStatus('就绪');
}

/* ---------------- 首页 ---------------- */

// 首页「常用程序」：与书签栏主标签共用收藏树根层的 type:'app' 节点
function renderHomeApps() {
  const box = $('home-apps');
  if (!box) return;
  const apps = (data.bookmarks || []).filter(function (n) { return n.type === 'app'; });
  box.innerHTML = '<div class="home-apps-head"><h3>常用程序</h3>' +
    '<button class="btn btn-small" id="home-add-app">＋ 添加程序</button></div>' +
    '<div class="home-apps-list">' +
    (apps.length ? apps.map(function (n) {
      const cmd = n.path + (n.args ? ' ' + n.args : '');
      return '<div class="site-card app-card" data-app-id="' + escapeHtml(n.id) + '" title="启动：' + escapeHtml(cmd) + '">' +
        '<div class="site-icon app-card-icon">▶</div>' +
        '<div class="site-name">' + escapeHtml(n.name) + '</div>' +
        '<button class="app-card-edit" data-edit-app="' + escapeHtml(n.id) + '" title="配置启动参数">⚙</button>' +
        '</div>';
    }).join('') : '<div class="home-apps-empty">暂无程序，点「＋ 添加程序」添加</div>') +
    '</div>';

  // 打开收藏面板的添加/编辑程序表单，根层即书签栏主标签
  function openAppForm(editId) {
    openPanel('bookmarks');
    bmPanelFolderId = null;
    appFormState = editId ? { id: editId } : {};
    renderBookmarksPanel();
    const input = $('app-f-name');
    if (input) input.focus();
  }
  const add = $('home-add-app');
  if (add) add.addEventListener('click', function () { openAppForm(null); });
  box.querySelectorAll('[data-app-id]').forEach(function (card) {
    card.addEventListener('click', function (evt) {
      if (evt.target.closest('[data-edit-app]')) return;
      launchBookmarkApp(card.getAttribute('data-app-id'));
    });
  });
  box.querySelectorAll('[data-edit-app]').forEach(function (btn) {
    btn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      openAppForm(btn.getAttribute('data-edit-app'));
    });
  });
}

function renderHome() {
  const categories = data.settings.categories || [];

  $('home-categories').innerHTML = categories.map(function (cat, ci) {
    const sites = (cat.items || []).map(function (site, si) {
      const initial = (site.name || '网').trim().charAt(0).toUpperCase();
      return '<div class="site-card" data-ci="' + ci + '" data-si="' + si + '" title="' + escapeHtml(site.url) + '">' +
        '<div class="site-icon">' + siteIconHtml(site.url, 'site-favicon', initial) + '</div>' +
        '<div class="site-name">' + escapeHtml(site.name) + '</div>' +
        '</div>';
    }).join('');
    return '<div class="home-category">' +
      '<div class="home-category-head"><h3>' + escapeHtml(cat.name) + '</h3>' +
      '<button class="cat-edit" data-ci="' + ci + '">编辑</button></div>' +
      '<div class="home-sites">' + (sites || '<div class="empty">暂无网址</div>') + '</div>' +
      '</div>';
  }).join('');

  $('home-categories').querySelectorAll('.site-card').forEach(function (card) {
    bindOpenOrLocate(card, function () {
      const cat = data.settings.categories[Number(card.getAttribute('data-ci'))];
      const site = cat && cat.items[Number(card.getAttribute('data-si'))];
      return site ? site.url : '';
    });
  });
  renderHomeApps();
}

/* ---------------- 收藏夹树形工具 ---------------- */

function findBookmarkById(list, id) {
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.id === id) return n;
    if (n.type === 'folder' && Array.isArray(n.children)) {
      const found = findBookmarkById(n.children, id);
      if (found) return found;
    }
  }
  return null;
}

function findBookmarkByUrl(list, url) {
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.url === url) return n;
    if (n.type === 'folder' && Array.isArray(n.children)) {
      const found = findBookmarkByUrl(n.children, url);
      if (found) return found;
    }
  }
  return null;
}

// 找到某节点的父文件夹（根目录返回 null）
function findParentFolder(list, id, parent, depth) {
  parent = parent === undefined ? null : parent;
  depth = depth || 0;
  if (depth > 50) return null;
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.id === id) return parent;
    if (n.type === 'folder' && Array.isArray(n.children) && n.children.length) {
      if (n.children.some(function (c) { return c.id === id; })) return n;
      const r = findParentFolder(n.children, id, n, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

// 汇总一个文件夹下所有网址（用于下拉展示）
function collectUrls(list, out) {
  out = out || [];
  list.forEach(function (n) {
    if (n.url) out.push({ name: n.name, url: n.url, id: n.id });
    if (n.type === 'folder' && Array.isArray(n.children)) collectUrls(n.children, out);
  });
  return out;
}

/* ---------------- 书签栏 ---------------- */

let bmDropdownFolderId = null; // 当前下拉菜单所在文件夹（null 表示根）

// 启动一个「本地程序」收藏，并用气泡反馈结果
async function launchBookmarkApp(id) {
  let res;
  try {
    res = await browserAPI.launchApp(id);
  } catch (err) {
    res = { ok: false, error: err && err.message ? err.message : String(err) };
  }
  const node = findBookmarkById(data.bookmarks || [], id);
  if (res && res.ok) {
    showToast('已启动程序', node ? node.name : '', 'done');
    setStatus('已启动：' + (node ? node.name : ''));
  } else {
    showToast('启动失败', (res && res.error) || '未知错误', 'fail');
  }
}

// 渲染下拉菜单内容：面包屑 + 当前文件夹下的子文件夹/网址
function renderBookmarkDropdown() {
  const box = $('bm-dropdown');
  if (!box) return;
  const folder = bmDropdownFolderId ? findBookmarkById(data.bookmarks || [], bmDropdownFolderId) : null;
  const children = folder && folder.type === 'folder' ? (folder.children || []) : (data.bookmarks || []);
  const folderName = folder ? folder.name : '收藏夹';

  let html = '<div class="bm-dd-head">' +
    (folder
      ? '<button class="bm-dd-back" id="bm-dd-back">‹ 返回</button><span>' + escapeHtml(folderName) + '</span>'
      : '<span>' + escapeHtml(folderName) + '</span>') +
    '<button class="bm-dd-new" id="bm-dd-newfolder" title="在此新建子文件夹">＋</button>' +
    '<button class="bm-dd-new" id="bm-dd-newapp" title="在此添加本地程序">▶＋</button>' +
    '</div>';

  if (!children.length) {
    html += '<div class="bm-dd-empty">空文件夹</div>';
  } else {
    html += children.map(function (n) {
      // 在文件夹内时，每项右侧提供「移出到上一级」
      const out = folder ? '<button class="bm-dd-out" data-move-out="' + escapeHtml(n.id) + '" title="移出到上一级">↥</button>' : '';
      if (n.type === 'folder') {
        return '<div class="bm-dd-item bm-dd-folder" data-folder="' + escapeHtml(n.id) + '">' +
          '<span>📁 ' + escapeHtml(n.name) + '</span><span class="bm-dd-arrow">›</span>' + out + '</div>';
      }
      if (n.type === 'app') {
        const cmd = n.path + (n.args ? ' ' + n.args : '');
        return '<div class="bm-dd-item bm-dd-app" data-app-id="' + escapeHtml(n.id) + '" title="启动：' + escapeHtml(cmd) + '">' +
          '<span class="app-dot">▶</span>' + escapeHtml(n.name) + out + '</div>';
      }
      return '<div class="bm-dd-item" data-url="' + escapeHtml(n.url) + '" data-name="' + escapeHtml(n.name) + '" title="' + escapeHtml(n.url) + '">' +
        siteIconHtml(n.url, 'dd-favicon', (n.name || '网').charAt(0)) +
        '<span class="bm-dd-name">' + escapeHtml(n.name) + '</span>' + out + '</div>';
    }).join('');
  }
  box.innerHTML = html;
  box.classList.remove('hidden');

  const back = $('bm-dd-back');
  if (back) {
    back.addEventListener('click', function () {
      const parent = bmDropdownFolderId ? findParentFolder(data.bookmarks || [], bmDropdownFolderId) : null;
      bmDropdownFolderId = parent ? parent.id : null;
      renderBookmarkDropdown();
    });
  }
  const newBtn = $('bm-dd-newfolder');
  if (newBtn) {
    newBtn.addEventListener('click', async function () {
      const name = await appPrompt('子文件夹名称：', '新文件夹');
      if (name === null || !name.trim()) return;
      const list = await browserAPI.addFolder({ name: name.trim(), parentId: bmDropdownFolderId || '' });
      data.bookmarks = list;
      renderBookmarkBar();
      renderBookmarkDropdown();
      setStatus('已新建子文件夹');
    });
  }
  const newAppBtn = $('bm-dd-newapp');
  if (newAppBtn) {
    newAppBtn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const target = bmDropdownFolderId;
      hideBookmarkDropdown();
      // 复用收藏面板的「添加程序」表单，并定位到当前文件夹
      openPanel('bookmarks');
      bmPanelFolderId = target || null;
      appFormState = {};
      renderBookmarksPanel();
      const input = $('app-f-name');
      if (input) input.focus();
    });
  }
  box.querySelectorAll('[data-move-out]').forEach(function (el) {
    el.addEventListener('click', async function (evt) {
      evt.stopPropagation();
      await applyBookmarkMove(el.getAttribute('data-move-out'), parentOfFolder(bmDropdownFolderId), '');
      renderBookmarkDropdown();
    });
  });
  box.querySelectorAll('[data-folder]').forEach(function (el) {
    el.addEventListener('click', function (evt) {
      evt.stopPropagation();
      bmDropdownFolderId = el.getAttribute('data-folder');
      renderBookmarkDropdown();
    });
  });
  box.querySelectorAll('[data-url]').forEach(function (el) {
    bindOpenOrLocate(el, function () { return el.getAttribute('data-url'); });
    el.addEventListener('click', function () { hideBookmarkDropdown(); });
  });
  box.querySelectorAll('[data-app-id]').forEach(function (el) {
    el.addEventListener('click', function (evt) {
      evt.stopPropagation();
      hideBookmarkDropdown();
      launchBookmarkApp(el.getAttribute('data-app-id'));
    });
  });
}

function showBookmarkDropdown(anchor) {
  const box = $('bm-dropdown');
  if (!box) return;
  bmDropdownFolderId = anchor.getAttribute('data-folder') || null;
  renderBookmarkDropdown();
  const rect = anchor.getBoundingClientRect();
  box.style.left = Math.max(4, rect.left) + 'px';
  box.style.top = (rect.bottom + 2) + 'px';
}

function hideBookmarkDropdown() {
  const box = $('bm-dropdown');
  if (box) box.classList.add('hidden');
}

let bmDraggingId = null; // 当前正在拖拽的收藏节点 id

// 应用一次拖拽结果：主进程移动节点后刷新书签栏、收藏面板与状态
async function applyBookmarkMove(id, parentId, beforeId) {
  if (!id || id === beforeId) return;
  try {
    data.bookmarks = await browserAPI.moveBookmark({
      id: id,
      parentId: parentId || '',
      beforeId: beforeId || ''
    });
    renderBookmarkBar();
    if (currentPanel === 'bookmarks') renderBookmarksPanel();
    hideBookmarkDropdown();
    updateToolbar();
    setStatus('收藏位置已调整');
  } catch (err) {
    setStatus('移动收藏失败');
  }
}

// 某文件夹的父文件夹 id（在根层时返回 ''，即书签栏根层）
function parentOfFolder(folderId) {
  const parent = folderId ? findParentFolder(data.bookmarks || [], folderId) : null;
  return parent ? parent.id : '';
}

// 判断鼠标落在目标元素的前半还是后半，用于决定插入位置
function isBeforeHalf(el, clientX) {
  const r = el.getBoundingClientRect();
  return clientX < r.left + r.width / 2;
}

function clearDragMarks(container) {
  container.querySelectorAll('.drag-before, .drag-after, .drag-into, .dragging')
    .forEach(function (el) { el.classList.remove('drag-before', 'drag-after', 'drag-into', 'dragging'); });
  container.classList.remove('drag-end');
}

function renderBookmarkBar() {
  const items = (data.bookmarks || []).slice(0, 30);
  const container = $('bm-items');
  container.innerHTML = items.map(function (n) {
    if (n.type === 'folder') {
      return '<button class="bm-item bm-folder-btn bm-drag" draggable="true" data-id="' + escapeHtml(n.id) + '" data-folder="' + escapeHtml(n.id) + '" title="打开文件夹：' + escapeHtml(n.name) + '（可拖动排序 / 拖入其它项）">' +
        '<span>📁</span>' + escapeHtml(n.name) + '</button>';
    }
    if (n.type === 'app') {
      const cmd = n.path + (n.args ? ' ' + n.args : '');
      return '<button class="bm-item bm-app-btn bm-drag" draggable="true" data-id="' + escapeHtml(n.id) + '" data-app-id="' + escapeHtml(n.id) + '" title="启动：' + escapeHtml(cmd) + '（可拖动排序 / 拖入文件夹）">' +
        '<span class="app-dot">▶</span>' + escapeHtml(n.name) + '</button>';
    }
    return '<button class="bm-item bm-drag" draggable="true" data-id="' + escapeHtml(n.id) + '" data-url="' + escapeHtml(n.url) + '" title="' + escapeHtml(n.url) + '（右键更多操作）">' +
      siteIconHtml(n.url, 'bm-favicon', (n.name || '网').charAt(0)) + escapeHtml(n.name) + '</button>';
  }).join('');
  container.querySelectorAll('.bm-folder-btn').forEach(function (btn) {
    btn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      const box = $('bm-dropdown');
      if (box && !box.classList.contains('hidden') && bmDropdownFolderId === btn.getAttribute('data-folder')) {
        hideBookmarkDropdown();
      } else {
        showBookmarkDropdown(btn);
      }
    });
  });
  container.querySelectorAll('.bm-item[data-url]').forEach(function (item) {
    bindOpenOrLocate(item, function () { return item.getAttribute('data-url'); });
  });
  container.querySelectorAll('.bm-item[data-app-id]').forEach(function (item) {
    item.addEventListener('click', function (evt) {
      evt.stopPropagation();
      hideBookmarkDropdown();
      launchBookmarkApp(item.getAttribute('data-app-id'));
    });
  });
  // 程序收藏变动后同步首页「常用程序」区（保存/删除/重命名/拖拽都会走这里）
  renderHomeApps();
}

/* ---------------- 收藏栏：右键菜单 + ⋯ 展开全部 ---------------- */

let bmMenuId = null;
let bmMoreFolderId = null;

function hideBmMenu() {
  bmMenuId = null;
  const box = $('bm-menu');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

function hideBmMore() {
  const box = $('bm-more-dropdown');
  if (box) box.classList.add('hidden');
}

function placeFloating(box, x, y) {
  const w = box.offsetWidth || 200;
  const h = box.offsetHeight || 160;
  box.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 6)) + 'px';
  box.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 6)) + 'px';
}

function showBmMenu(id, x, y) {
  const node = findBookmarkById(data.bookmarks || [], id);
  const box = $('bm-menu');
  if (!node || !box) return;
  bmMenuId = id;
  hideBookmarkDropdown(); hideTabMenu(); hideTabsDropdown(); hideBmMore(); hideExtPopup(); hideUsMenu();
  let items;
  if (node.type === 'folder') {
    items = '<div class="tab-menu-item" data-bm-act="open">📁 打开文件夹</div>' +
      '<div class="tab-menu-item" data-bm-act="rename">重命名</div>' +
      '<div class="tab-menu-sep"></div>' +
      '<div class="tab-menu-item danger" data-bm-act="remove">✕ 删除文件夹</div>';
  } else if (node.type === 'app') {
    items = '<div class="tab-menu-item" data-bm-act="open">▶ 启动程序</div>' +
      '<div class="tab-menu-item" data-bm-act="edit">编辑启动参数</div>' +
      '<div class="tab-menu-sep"></div>' +
      '<div class="tab-menu-item danger" data-bm-act="remove">✕ 删除</div>';
  } else {
    items = '<div class="tab-menu-item" data-bm-act="open">打开网页（新标签）</div>' +
      '<div class="tab-menu-item" data-bm-act="newtab">在当前标签打开</div>' +
      '<div class="tab-menu-item" data-bm-act="rename">重命名</div>' +
      '<div class="tab-menu-sep"></div>' +
      '<div class="tab-menu-item danger" data-bm-act="remove">✕ 移除收藏（关闭）</div>';
  }
  const label = node.name || node.url || '收藏项';
  box.innerHTML = '<div class="tab-menu-head" title="' + escapeHtml(label) + '">' + escapeHtml(label) + '</div>' + items;
  box.classList.remove('hidden');
  placeFloating(box, x, y);

  box.querySelectorAll('[data-bm-act]').forEach(function (item) {
    item.addEventListener('click', async function (evt) {
      evt.stopPropagation();
      const act = item.getAttribute('data-bm-act');
      const target = bmMenuId;
      hideBmMenu();
      const n = findBookmarkById(data.bookmarks || [], target);
      if (!n) return;
      if (act === 'open') {
        if (n.type === 'folder') {
          const anchor = document.querySelector('.bm-folder-btn[data-folder="' + n.id + '"]');
          if (anchor) {
            showBookmarkDropdown(anchor);
          } else {
            // 子文件夹没有书签栏按钮，用 ⋯ 作锚点定位
            bmDropdownFolderId = n.id;
            renderBookmarkDropdown();
            const box = $('bm-dropdown');
            const rect = $('bm-more').getBoundingClientRect();
            box.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - 230)) + 'px';
            box.style.top = (rect.bottom + 2) + 'px';
          }
        } else if (n.type === 'app') {
          launchBookmarkApp(n.id);
        } else if (n.url) {
          createTab(n.url);
        }
      } else if (act === 'newtab' && n.url) {
        navigateTab(activeTabId, n.url);
      } else if (act === 'edit') {
        openPanel('bookmarks');
        bmPanelFolderId = null;
        appFormState = { id: n.id };
        renderBookmarksPanel();
        const input = $('app-f-name');
        if (input) input.focus();
      } else if (act === 'rename') {
        const name = await appPrompt('新名称：', n.name || '');
        if (name === null || !name.trim()) return;
        data.bookmarks = await browserAPI.renameBookmark(n.id, name.trim());
        renderBookmarkBar();
        if (currentPanel === 'bookmarks') renderBookmarksPanel();
        setStatus('已重命名为「' + name.trim() + '」');
      } else if (act === 'remove') {
        if (!await appConfirm('移除「' + (n.name || n.url) + '」？' + (n.type === 'folder' ? '文件夹里的内容也会一起删除。' : ''))) return;
        data.bookmarks = await browserAPI.removeBookmark(n.id);
        renderBookmarkBar();
        if (currentPanel === 'bookmarks') renderBookmarksPanel();
        setStatus('已从收藏栏移除（关闭）');
      }
    });
  });
}

function renderBmMore() {
  const box = $('bm-more-dropdown');
  if (!box) return;
  const folder = bmMoreFolderId ? findBookmarkById(data.bookmarks || [], bmMoreFolderId) : null;
  const list = folder && folder.type === 'folder' ? (folder.children || []) : (data.bookmarks || []);
  const head = folder
    ? '<button class="bm-dd-back" id="bm-more-back">‹ 返回</button><span>' + escapeHtml(folder.name) + '</span>'
    : '<span>全部收藏</span>';
  box.innerHTML = '<div class="tabs-dd-head">' + head + '<span>' + list.length + ' 项</span></div>' +
    (list.length ? list.map(function (n) {
      const iconHtml = n.type === 'folder' ? '<span class="fav-text">📁</span>'
        : (n.type === 'app' ? '<span class="fav-text">▶</span>'
          : siteIconHtml(n.url, 'dd-favicon', (n.name || '网').charAt(0)));
      return '<div class="tabs-dd-item" data-bm-more-id="' + escapeHtml(n.id) + '" title="' +
        escapeHtml(n.url || n.path || n.name || '') + '">' +
        iconHtml + '<span class="tabs-dd-name">' + escapeHtml(n.name) + '</span>' +
        '<button class="tabs-dd-close" data-bm-more-remove="' + escapeHtml(n.id) + '" title="移除">×</button>' +
        '</div>';
    }).join('') : '<div class="tabs-dd-empty">暂无收藏</div>');

  const rect = $('bm-more').getBoundingClientRect();
  box.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - 260)) + 'px';
  box.style.top = (rect.bottom + 4) + 'px';
  box.classList.remove('hidden');

  const back = $('bm-more-back');
  if (back) {
    back.addEventListener('click', function (evt) {
      evt.stopPropagation();
      bmMoreFolderId = null;
      renderBmMore();
    });
  }
  box.querySelectorAll('[data-bm-more-id]').forEach(function (row) {
    row.addEventListener('click', function () {
      const n = findBookmarkById(data.bookmarks || [], row.getAttribute('data-bm-more-id'));
      if (!n) return;
      if (n.type === 'folder') { bmMoreFolderId = n.id; renderBmMore(); return; }
      hideBmMore();
      if (n.type === 'app') launchBookmarkApp(n.id);
      else if (n.url) createTab(n.url);
    });
  });
  box.querySelectorAll('[data-bm-more-remove]').forEach(function (btn) {
    btn.addEventListener('click', async function (evt) {
      evt.stopPropagation();
      const id = btn.getAttribute('data-bm-more-remove');
      data.bookmarks = await browserAPI.removeBookmark(id);
      renderBookmarkBar();
      if (currentPanel === 'bookmarks') renderBookmarksPanel();
      renderBmMore();
      setStatus('已从收藏移除');
    });
  });
}

async function toggleBookmark() {
  const tab = currentTab();
  if (!tab || !tab.url) return;
  const exists = findBookmarkByUrl(data.bookmarks || [], tab.url);
  if (exists) {
    data.bookmarks = await browserAPI.removeBookmark(exists.id);
    setStatus('已取消收藏');
  } else {
    const name = await appPrompt('收藏名称：', tab.title || tab.url);
    if (name === null) return;
    data.bookmarks = await browserAPI.addBookmark({ name: (name || '').trim() || (tab.title || tab.url), url: tab.url });
    setStatus('已收藏到书签栏');
  }
  renderBookmarkBar();
  updateToolbar();
  probeMissingFavicons();
}

/* ---------------- 面板 ---------------- */

function openPanel(type) {
  currentPanel = type;
  const titles = {
    bookmarks: '收藏网页',
    downloads: '下载管理',
    history: '历史记录',
    passwords: '密码管理',
    settings: '设置',
    homeedit: '首页分类与网址',
    extensions: '扩展管理',
    userscripts: '用户脚本'
  };
  $('panel-title').textContent = titles[type] || '面板';
  const saveBtn = $('panel-save');
  if (saveBtn) saveBtn.classList.toggle('hidden', type !== 'settings');
  $('panel').classList.remove('hidden');

  if (type === 'bookmarks') { appFormState = null; webFormState = null; renderBookmarksPanel(); }
  else if (type === 'downloads') renderDownloadsPanel();
  else if (type === 'history') renderHistoryPanel();
  else if (type === 'passwords') renderPasswordsPanel();
  else if (type === 'settings') renderSettingsPanel();
  else if (type === 'homeedit') renderHomeEditPanel();
  else if (type === 'extensions') renderExtensionsPanel();
  else if (type === 'userscripts') { usFormState = null; renderUserscriptsPanel(); }
}

function closePanel() {
  currentPanel = null;
  bmPanelFolderId = null;
  $('panel').classList.add('hidden');
}

// 收藏管理面板的树形渲染（递归）
function renderBookmarkTree(list, depth) {
  depth = depth || 0;
  if (!list.length) return '<div class="empty">这里是空的</div>';
  return list.map(function (n) {
    const indent = 'style="padding-left:' + (depth * 16) + 'px"';
    // 在某个文件夹内时，提供「移出」把该项移到上一级
    const outBtn = bmPanelFolderId
      ? '<button class="btn btn-small" data-act="move-out" data-id="' + escapeHtml(n.id) + '">移出</button>'
      : '';
    if (n.type === 'folder') {
      const count = (n.children || []).length;
      return '<div class="list-row bm-node bm-tree-drag folder-node" draggable="true" ' + indent + ' data-id="' + escapeHtml(n.id) + '">' +
        '<div class="row-title">📁 ' + escapeHtml(n.name) + ' <span class="row-meta">（' + count + ' 项）</span></div>' +
        '<div class="row-actions">' +
        '<button class="btn btn-small" data-act="enter" data-id="' + escapeHtml(n.id) + '">进入</button>' +
        '<button class="btn btn-small" data-act="rename" data-id="' + escapeHtml(n.id) + '">重命名</button>' +
        '<button class="btn btn-small btn-danger" data-act="remove" data-id="' + escapeHtml(n.id) + '">删除</button>' +
        outBtn +
        '</div></div>';
    }
    if (n.type === 'app') {
      const cmd = n.path + (n.args ? ' ' + n.args : '');
      return '<div class="list-row bm-node bm-tree-drag app-node" draggable="true" ' + indent + ' data-id="' + escapeHtml(n.id) + '">' +
        '<div class="row-title">▶ ' + escapeHtml(n.name) + ' <span class="state-tag">本地程序</span></div>' +
        '<div class="row-meta">' + escapeHtml(cmd) + (n.cwd ? '　·　工作目录：' + escapeHtml(n.cwd) : '') + '</div>' +
        '<div class="row-actions">' +
        '<button class="btn btn-small btn-primary" data-act="launch" data-id="' + escapeHtml(n.id) + '">启动</button>' +
        '<button class="btn btn-small" data-act="edit-app" data-id="' + escapeHtml(n.id) + '">编辑</button>' +
        '<button class="btn btn-small" data-act="rename" data-id="' + escapeHtml(n.id) + '">重命名</button>' +
        '<button class="btn btn-small btn-danger" data-act="remove" data-id="' + escapeHtml(n.id) + '">删除</button>' +
        outBtn +
        '</div></div>';
    }
    return '<div class="list-row bm-node bm-tree-drag" draggable="true" ' + indent + ' data-id="' + escapeHtml(n.id) + '" data-bm-url="' + escapeHtml(n.url) + '">' +
      '<div class="row-title">' + siteIconHtml(n.url, 'tree-favicon', (n.name || '网').charAt(0)) + escapeHtml(n.name) + '</div>' +
      '<div class="row-meta">' + escapeHtml(n.url) + '</div>' +
      '<div class="row-actions">' +
      '<button class="btn btn-small btn-primary" data-act="open" data-url="' + escapeHtml(n.url) + '">打开</button>' +
      '<button class="btn btn-small" data-act="edit-web" data-id="' + escapeHtml(n.id) + '">编辑</button>' +
      '<button class="btn btn-small" data-act="rename" data-id="' + escapeHtml(n.id) + '">重命名</button>' +
      '<button class="btn btn-small btn-danger" data-act="remove" data-id="' + escapeHtml(n.id) + '">删除</button>' +
      outBtn +
      '</div></div>';
  }).join('');
}

let bmPanelFolderId = null; // 收藏管理面板当前所在文件夹
let appFormState = null;    // 程序收藏表单：null=隐藏，{}=新增，{id}=编辑
let webFormState = null;    // 网址收藏表单：null=隐藏，{}=新增，{id}=编辑

// 网址收藏表单：名称 / 网址，归入当前所在文件夹
function webFormHtml(folderLabel) {
  if (!webFormState) return '';
  const node = webFormState.id ? findBookmarkById(data.bookmarks || [], webFormState.id) : null;
  return '<div class="app-form" id="web-form">' +
    '<h3>' + (node ? '编辑网页' : '添加网页') +
    '<span class="app-form-scope">归入：' + escapeHtml(folderLabel) + '</span></h3>' +
    '<label>名称</label>' +
    '<input id="web-f-name" type="text" placeholder="显示在书签栏的名称" value="' + escapeHtml(node ? node.name : '') + '">' +
    '<label>网址</label>' +
    '<input id="web-f-url" type="text" placeholder="https://example.com" value="' + escapeHtml(node ? node.url : '') + '">' +
    '<div class="form-row app-form-actions">' +
    '<button class="btn btn-small btn-primary" id="web-f-save">保存</button>' +
    '<button class="btn btn-small" id="web-f-cancel">取消</button>' +
    '</div></div>';
}

// 把用户输入的地址规范化成可导航的 http(s) 网址
function normalizeWebUrl(text) {
  let u = String(text || '').trim();
  if (!u) return '';
  if (/^(https?|file|about):\/\//i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';
  return 'https://' + u.replace(/^\/+/, '');
}

// 程序收藏表单：名称 / 程序路径 / 启动参数 / 工作目录，归入当前所在文件夹
function appFormHtml(folderLabel) {
  if (!appFormState) return '';
  const node = appFormState.id ? findBookmarkById(data.bookmarks || [], appFormState.id) : null;
  return '<div class="app-form" id="app-form">' +
    '<h3>' + (node ? '编辑程序' : '添加程序') +
    '<span class="app-form-scope">归入：' + escapeHtml(folderLabel) + '</span></h3>' +
    '<label>名称</label>' +
    '<input id="app-f-name" type="text" placeholder="显示在书签栏的名称" value="' + escapeHtml(node ? node.name : '') + '">' +
    '<label>程序路径</label>' +
    '<div class="form-row"><input id="app-f-path" type="text" placeholder="选择或粘贴 exe / 快捷方式路径" value="' + escapeHtml(node ? node.path : '') + '">' +
    '<button class="btn btn-small" id="app-f-browse">浏览…</button></div>' +
    '<label>启动参数</label>' +
    '<input id="app-f-args" type="text" placeholder="例如 -p 8080，含空格的参数用引号包起来" value="' + escapeHtml(node ? node.args : '') + '">' +
    '<label>工作目录（可选）</label>' +
    '<input id="app-f-cwd" type="text" placeholder="留空则使用程序所在目录" value="' + escapeHtml(node ? node.cwd : '') + '">' +
    '<div class="form-row app-form-actions">' +
    '<button class="btn btn-small btn-primary" id="app-f-save">保存</button>' +
    '<button class="btn btn-small" id="app-f-cancel">取消</button>' +
    '</div></div>';
}

function renderBookmarksPanel() {
  const folder = bmPanelFolderId ? findBookmarkById(data.bookmarks || [], bmPanelFolderId) : null;
  const list = folder && folder.type === 'folder' ? (folder.children || []) : (data.bookmarks || []);
  const title = folder ? folder.name : '全部收藏';

  $('panel-body').innerHTML = '<div class="panel-section">' +
    '<div class="form-row">' +
    (folder ? '<button class="btn btn-small" id="bm-panel-back">‹ 返回上级</button>' : '') +
    '<button class="btn btn-small btn-primary" id="bm-new-folder">＋ 新建文件夹</button>' +
    '<button class="btn btn-small btn-primary" id="bm-new-web">＋ 添加网页</button>' +
    '<button class="btn btn-small btn-primary" id="bm-new-app">＋ 添加程序</button>' +
    '</div>' +
    webFormHtml(title) +
    appFormHtml(title) +
    '<h3 style="margin-top:10px">' + escapeHtml(title) + '</h3>' +
    '<div id="bm-tree">' + renderBookmarkTree(list, 0) + '</div>' +
    '</div>';

  const backBtn = $('bm-panel-back');
  if (backBtn) {
    backBtn.addEventListener('click', function () {
      const parent = findParentFolder(data.bookmarks || [], bmPanelFolderId);
      bmPanelFolderId = parent ? parent.id : null;
      appFormState = null;
      webFormState = null;
      renderBookmarksPanel();
    });
  }
  $('bm-new-folder').addEventListener('click', async function () {
    const name = await appPrompt('文件夹名称：', '新文件夹');
    if (name === null || !name.trim()) return;
    const result = await browserAPI.addFolder({ name: name.trim(), parentId: bmPanelFolderId || '' });
    data.bookmarks = result;
    renderBookmarkBar();
    renderBookmarksPanel();
    setStatus('文件夹已创建');
  });

  $('bm-new-app').addEventListener('click', function () {
    appFormState = {};
    webFormState = null;
    renderBookmarksPanel();
    const input = $('app-f-name');
    if (input) input.focus();
  });

  $('bm-new-web').addEventListener('click', function () {
    webFormState = {};
    appFormState = null;
    renderBookmarksPanel();
    const input = $('web-f-name');
    if (input) input.focus();
  });

  // 网址收藏表单：保存、取消
  const webCancel = $('web-f-cancel');
  if (webCancel) {
    webCancel.addEventListener('click', function () {
      webFormState = null;
      renderBookmarksPanel();
    });
  }
  const webSave = $('web-f-save');
  if (webSave) {
    webSave.addEventListener('click', async function () {
      const url = normalizeWebUrl($('web-f-url').value);
      if (!url) { setStatus('请填写有效的网址'); return; }
      const spec = {
        name: $('web-f-name').value.trim() || url,
        url: url,
        folderId: bmPanelFolderId || ''
      };
      if (webFormState && webFormState.id) {
        const old = findBookmarkById(data.bookmarks || [], webFormState.id);
        if (old && old.url !== url) {
          // 地址变化时先删旧节点，再插入新节点（保持在当前文件夹）
          data.bookmarks = await browserAPI.removeBookmark(webFormState.id);
        } else {
          data.bookmarks = await browserAPI.renameBookmark(webFormState.id, spec.name);
        }
        if (!old || old.url !== url) data.bookmarks = await browserAPI.addBookmark(spec);
      } else {
        data.bookmarks = await browserAPI.addBookmark(spec);
      }
      webFormState = null;
      renderBookmarkBar();
      renderBookmarksPanel();
      updateToolbar();
      setStatus('网页收藏已保存');
    });
  }

  // 程序收藏表单：选择文件、保存、取消
  const browseBtn = $('app-f-browse');
  if (browseBtn) {
    browseBtn.addEventListener('click', async function () {
      const picked = await browserAPI.chooseAppFile();
      if (!picked) return;
      $('app-f-path').value = picked;
      if (!$('app-f-name').value.trim()) {
        $('app-f-name').value = picked.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
      }
    });
  }
  const cancelBtn = $('app-f-cancel');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', function () {
      appFormState = null;
      renderBookmarksPanel();
    });
  }
  const saveBtn = $('app-f-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', async function () {
      const spec = {
        name: $('app-f-name').value.trim(),
        path: $('app-f-path').value.trim(),
        args: $('app-f-args').value.trim(),
        cwd: $('app-f-cwd').value.trim(),
        folderId: bmPanelFolderId || ''
      };
      if (!spec.path) { setStatus('请先选择程序文件'); return; }
      if (appFormState && appFormState.id) {
        spec.id = appFormState.id;
        data.bookmarks = await browserAPI.updateApp(spec);
      } else {
        data.bookmarks = await browserAPI.addApp(spec);
      }
      appFormState = null;
      renderBookmarkBar();
      renderBookmarksPanel();
      setStatus('程序收藏已保存');
    });
  }

  $('panel-body').querySelectorAll('[data-bm-url]').forEach(function (row) {
    bindOpenOrLocate(row, function () { return row.getAttribute('data-bm-url'); });
  });
  $('panel-body').querySelectorAll('button[data-act]').forEach(function (btn) {
    btn.addEventListener('click', async function (evt) {
      evt.stopPropagation();
      const act = btn.getAttribute('data-act');
      const id = btn.getAttribute('data-id');
      if (act === 'open') {
        createTab(btn.getAttribute('data-url'));
      } else if (act === 'launch') {
        launchBookmarkApp(id);
      } else if (act === 'edit-web') {
        const node = id ? findBookmarkById(data.bookmarks || [], id) : null;
        if (node) { webFormState = { id: node.id }; appFormState = null; renderBookmarksPanel(); }
      } else if (act === 'edit-app') {
        const node = id ? findBookmarkById(data.bookmarks || [], id) : null;
        if (node) { appFormState = { id: node.id }; renderBookmarksPanel(); }
      } else if (act === 'move-out') {
        await applyBookmarkMove(id, parentOfFolder(bmPanelFolderId), '');
      } else if (act === 'enter') {
        bmPanelFolderId = id;
        appFormState = null;
        webFormState = null;
        renderBookmarksPanel();
      } else if (act === 'rename') {
        const node = id ? findBookmarkById(data.bookmarks || [], id) : null;
        if (!node) return;
        const name = await appPrompt('新名称：', node.name);
        if (name === null || !name.trim()) return;
        data.bookmarks = await browserAPI.renameBookmark(id, name.trim());
        renderBookmarkBar();
        renderBookmarksPanel();
        updateToolbar();
        setStatus('已重命名');
      } else if (act === 'remove') {
        if (!await appConfirm('确定删除这一项？（文件夹会连同其中的网址一起删除）')) return;
        data.bookmarks = await browserAPI.removeBookmark(id);
        renderBookmarkBar();
        renderBookmarksPanel();
        updateToolbar();
        setStatus('已删除');
      }
    });
  });
}

// 轻量气泡提示：不阻塞操作，4 秒自动消失，可手动关闭
function showToast(title, msg, kind, opts) {
  const box = $('toast-container');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  const t = document.createElement('div');
  t.className = 'toast-title';
  t.textContent = tr(title);
  const m = document.createElement('div');
  m.className = 'toast-msg';
  m.textContent = tr(msg || '');
  const c = document.createElement('button');
  c.className = 'toast-close';
  c.textContent = '×';
  c.title = '关闭';
  el.appendChild(t);
  el.appendChild(m);
  el.appendChild(c);
  if (opts && opts.filePath) {
    const b = document.createElement('button');
    b.className = 'toast-open';
    b.textContent = '打开文件夹';
    b.title = '在文件资源管理器中定位该文件';
    b.addEventListener('click', function () {
      browserAPI.showItemInFolder(opts.filePath);
      remove();
    });
    el.appendChild(b);
  }
  box.appendChild(el);
  // 带「打开文件夹」的提示停留更久，留出点击时间
  const timer = setTimeout(remove, (opts && opts.filePath) ? 12000 : 4000);
  function remove() {
    clearTimeout(timer);
    if (el.parentNode) el.parentNode.removeChild(el);
  }
  c.addEventListener('click', remove);
  // 最多同时保留 4 条，避免刷屏
  while (box.children.length > 4) box.removeChild(box.firstChild);
}

// 右键「保存网页 / 保存为图片」的结果提示：显示完整路径并可直接打开所在文件夹
function showSaveToast(p) {
  if (!p) return;
  const lines = [];
  if (p.filePath) lines.push(p.filePath);
  if (p.extra) lines.push(p.extra);
  showToast(p.title || (p.ok ? '已保存' : '保存失败'), lines.join('\n'), p.ok ? 'done' : 'fail',
    p.ok && p.filePath ? { filePath: p.filePath } : null);
}

function renderDownloadsPanel() {
  const list = data.downloads || [];
  $('panel-body').innerHTML = '<div class="panel-section">' +
    '<div class="form-row">' +
    '<button class="btn btn-small" id="dl-dir">打开下载目录</button>' +
    '<button class="btn btn-small btn-danger" id="dl-clear">清空记录</button>' +
    '</div>' +
    '<div class="row-meta" style="margin-bottom:12px">' + escapeHtml(data.downloadsDir || '') + '</div>' +
    (list.length ? list.map(function (d) {
      const pct = d.total ? Math.min(100, Math.round(d.received / d.total * 100)) : 0;
      let cls = '';
      let label = '下载中 ' + pct + '%';
      if (d.state === 'completed') { cls = 'done'; label = '已完成'; }
      else if (d.state === 'cancelled') { cls = 'bad'; label = '已取消'; }
      else if (d.state === 'interrupted') { cls = 'bad'; label = '已中断'; }
      return '<div class="list-row">' +
        '<div class="row-title">' + escapeHtml(d.filename) + '<span class="state-tag ' + cls + '">' + label + '</span></div>' +
        '<div class="row-meta">' + formatSize(d.received) + ' / ' + formatSize(d.total) + ' · ' + formatTime(d.date) + '</div>' +
        '<div class="progress"><div style="width:' + (d.state === 'completed' ? 100 : pct) + '%"></div></div>' +
        '<div class="row-actions">' +
        '<button class="btn btn-small" data-folder="' + escapeHtml(d.path) + '">打开文件所在位置</button>' +
        (d.cancelable && (d.state === 'progress' || d.state === 'interrupted') ?
          '<button class="btn btn-small btn-danger" data-cancel="' + escapeHtml(d.id) + '">取消下载</button>' : '') +
        '</div></div>';
    }).join('') : '<div class="empty">暂无下载记录</div>') +
    '</div>';

  $('dl-dir').addEventListener('click', function () {
    browserAPI.showItemInFolder(data.downloadsDir);
  });
  $('dl-clear').addEventListener('click', async function () {
    await browserAPI.clearDownloads();
    data.downloads = [];
    renderDownloadsPanel();
  });
  $('panel-body').querySelectorAll('[data-folder]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      browserAPI.showItemInFolder(btn.getAttribute('data-folder'));
    });
  });
  $('panel-body').querySelectorAll('[data-cancel]').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      btn.disabled = true;
      const ok = await browserAPI.cancelDownload(btn.getAttribute('data-cancel'));
      if (!ok) {
        btn.disabled = false;
        setStatus('该下载已结束，无法取消');
      }
    });
  });
}

function localDayKey(ts) {
  const d = new Date(ts);
  const pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function historyModeLabel() {
  if (historyMode === 'month') return '本月全部';
  if (historyMode === 'year') return '本年全部';
  if (historyMode === 'date') return historyDate || '指定日期';
  return '全部';
}

function renderHistoryPanel() {
  historyQuery = '';
  historyMode = 'all';
  historyDate = '';
  $('panel-body').innerHTML = '<div class="panel-section">' +
    '<div class="form-row">' +
    '<input id="history-search" type="text" placeholder="搜索标题或网址">' +
    '<button class="btn btn-small btn-danger" id="history-clear">清空</button>' +
    '</div>' +
    '<div class="history-toolbar">' +
    '<div class="history-filters">' +
    '<button class="btn btn-small hist-mode active" data-mode="all">全部</button>' +
    '<button class="btn btn-small hist-mode" data-mode="month">本月全部</button>' +
    '<button class="btn btn-small hist-mode" data-mode="year">本年全部</button>' +
    '</div>' +
    '<div class="history-date-wrap">' +
    '<input id="history-date" type="date" title="按日历选择日期查看">' +
    '<button class="btn btn-small" id="history-date-clear">清除日期</button>' +
    '</div>' +
    '</div>' +
    '<div class="row-meta" id="history-summary" style="margin-bottom:8px"></div>' +
    '<div id="history-list"></div>' +
    '</div>';

  $('history-search').addEventListener('input', function (evt) {
    historyQuery = evt.target.value.trim().toLowerCase();
    renderHistoryList();
  });
  $('history-clear').addEventListener('click', async function () {
    if (!await appConfirm('确定清空全部历史记录吗？')) return;
    await browserAPI.clearHistory();
    data.history = [];
    renderHistoryList();
  });
  $('panel-body').querySelectorAll('.hist-mode').forEach(function (btn) {
    btn.addEventListener('click', function () {
      historyMode = btn.getAttribute('data-mode');
      historyDate = '';
      $('history-date').value = '';
      $('panel-body').querySelectorAll('.hist-mode').forEach(function (b) { b.classList.toggle('active', b === btn); });
      renderHistoryList();
    });
  });
  $('history-date').addEventListener('change', function (evt) {
    historyDate = evt.target.value || '';
    historyMode = historyDate ? 'date' : 'all';
    $('panel-body').querySelectorAll('.hist-mode').forEach(function (b) {
      b.classList.toggle('active', historyMode === 'all' && b.getAttribute('data-mode') === 'all');
    });
    renderHistoryList();
  });
  $('history-date-clear').addEventListener('click', function () {
    $('history-date').value = '';
    historyDate = '';
    historyMode = 'all';
    $('panel-body').querySelectorAll('.hist-mode').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-mode') === 'all');
    });
    renderHistoryList();
  });
  renderHistoryList();
}

function renderHistoryList() {
  const container = $('history-list');
  if (!container) return;
  const now = new Date();
  const todayKey = localDayKey(now.getTime());
  const monthPrefix = now.getFullYear() + '-' + (now.getMonth() + 1 < 10 ? '0' : '') + (now.getMonth() + 1) + '-';
  const yearPrefix = now.getFullYear() + '-';

  const list = (data.history || []).filter(function (h) {
    const key = localDayKey(h.date);
    if (historyMode === 'month' && key.indexOf(monthPrefix) !== 0) return false;
    if (historyMode === 'year' && key.indexOf(yearPrefix) !== 0) return false;
    if (historyMode === 'date' && key !== historyDate) return false;
    if (!historyQuery) return true;
    return (h.title || '').toLowerCase().indexOf(historyQuery) !== -1 ||
      (h.url || '').toLowerCase().indexOf(historyQuery) !== -1;
  });

  const summary = $('history-summary');
  if (summary) summary.textContent = '当前查看：' + historyModeLabel() + ' · 共 ' + list.length + ' 条记录';

  // 按本地日期分组（倒序），组内按时间倒序
  const groups = {};
  list.forEach(function (h) {
    const key = localDayKey(h.date);
    if (!groups[key]) groups[key] = [];
    groups[key].push(h);
  });
  const keys = Object.keys(groups).sort().reverse();
  if (!keys.length) {
    container.innerHTML = '<div class="empty">' + (historyQuery ? '没有匹配的记录' : '该范围内暂无历史记录') + '</div>';
    return;
  }
  const pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  container.innerHTML = keys.map(function (key) {
    const label = key === todayKey ? '今天' : (key === localDayKey(now.getTime() - 86400000) ? '昨天' : key);
    const rows = groups[key].map(function (h) {
      const d = new Date(h.date);
      const time = pad(d.getHours()) + ':' + pad(d.getMinutes());
      return '<div class="list-row hist-row" data-url="' + escapeHtml(h.url) + '">' +
        '<span class="hist-time">' + time + '</span>' +
        '<div class="hist-info"><div class="row-title">' + escapeHtml(h.title || h.url) + '</div>' +
        '<div class="row-meta">' + escapeHtml(h.url) + '</div></div>' +
        '</div>';
    }).join('');
    return '<div class="history-day"><span>' + escapeHtml(label) + '</span><span class="history-day-count">' + groups[key].length + ' 条</span></div>' + rows;
  }).join('');

  container.querySelectorAll('.hist-row').forEach(function (row) {
    row.addEventListener('click', function () { navigateTab(activeTabId, row.getAttribute('data-url')); });
  });
}

async function renderPasswordsPanel(container) {
  container = container || $('panel-body');
  const st = await browserAPI.vaultStatus();
  const initialized = !!(st && st.initialized);
  const unlocked = !!(st && st.unlocked);
  const list = await browserAPI.getPasswords();

  const statusText = !initialized
    ? '尚未设置密钥。设置后密码将用你的密钥加密保存。'
    : (unlocked ? '已解锁 · 密钥由你保管，浏览器数据被清除后需重新输入' : '已锁定 · 查看或新增密码前请先输入密钥');

  container.innerHTML = (passwordsFromSettings
    ? '<div class="form-row" style="margin-bottom:12px"><button class="btn btn-small" id="pw-back-settings">‹ 返回设置</button></div>'
    : '') +
    '<div class="panel-section">' +
    '<h3>密码保险库</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">' + escapeHtml(statusText) + '</div>' +
    '<div class="form-row">' +
    (initialized
      ? (unlocked
        ? '<button class="btn btn-small" id="pw-lock">锁定密钥</button>'
        : '<button class="btn btn-small btn-primary" id="pw-unlock">输入密钥解锁</button>')
      : '<button class="btn btn-small btn-primary" id="pw-setkey">设置密钥</button>') +
    '</div>' +
    '</div>' +
    '<div class="panel-section">' +
    '<h3>新增账号密码</h3>' +
    '<div class="form-row"><input id="pw-site" type="text" placeholder="网站，例如 https://example.com"></div>' +
    '<div class="form-row">' +
    '<input id="pw-user" type="text" placeholder="用户名">' +
    '<input id="pw-pass" type="password" placeholder="密码">' +
    '</div>' +
    '<button class="btn btn-primary" id="pw-add">保存密码</button>' +
    '</div>' +
    '<div class="panel-section">' +
    '<h3>已保存的密码（查看需输入密钥）</h3>' +
    '<div id="pw-list">' +
    (list.length ? list.map(function (p, i) {
      return '<div class="list-row" data-i="' + i + '">' +
        '<div class="row-title">' + escapeHtml(p.site) + '</div>' +
        '<div class="row-meta">用户名：' + escapeHtml(p.username || '（空）') + ' · ' + formatTime(p.date) + '</div>' +
        '<div class="row-meta password-value">••••••••</div>' +
        '<div class="row-actions">' +
        '<button class="btn btn-small" data-act="toggle">显示/隐藏</button>' +
        '<button class="btn btn-small" data-act="copy">复制密码</button>' +
        '<button class="btn btn-small btn-danger" data-act="delete">删除</button>' +
        '</div></div>';
    }).join('') : '<div class="empty">暂无保存的密码</div>') +
    '</div></div>';

  const backToSettings = $('pw-back-settings');
  if (backToSettings) backToSettings.addEventListener('click', function () {
    passwordsFromSettings = false;
    openPanel('settings');
  });
  const setkeyBtn = $('pw-setkey');
  if (setkeyBtn) setkeyBtn.addEventListener('click', async function () {
    const r = await promptVaultKey(false);
    if (r.ok) { setStatus('密钥已设置'); renderPasswordsPanel(container); }
  });
  const unlockBtn = $('pw-unlock');
  if (unlockBtn) unlockBtn.addEventListener('click', async function () {
    const r = await promptVaultKey(true);
    if (r.ok) { setStatus('密码管理已解锁'); renderPasswordsPanel(container); }
  });
  const lockBtn = $('pw-lock');
  if (lockBtn) lockBtn.addEventListener('click', async function () {
    await browserAPI.vaultLock();
    setStatus('密码管理已锁定');
    renderPasswordsPanel(container);
  });

  $('pw-add').addEventListener('click', async function () {
    const site = $('pw-site').value.trim();
    const username = $('pw-user').value.trim();
    const password = $('pw-pass').value;
    if (!site || !password) {
      await appAlert('请填写网站和密码');
      return;
    }
    const cur = await browserAPI.vaultStatus();
    if (!cur || !cur.unlocked) {
      const r = await promptVaultKey(cur && cur.initialized);
      if (!r.ok) return;
    }
    await browserAPI.addPassword({ site: site, username: username, password: password });
    setStatus('密码已保存');
    renderPasswordsPanel(container);
  });

  // 查看/复制明文：必须现场输入密钥，由主进程解密单条后返回
  async function revealWithKey(item) {
    const key = await appPrompt('请输入密码管理密钥以查看明文：', '', {
      password: true, title: '查看密码', okText: '解密'
    });
    if (key === null || !key.trim()) return null;
    const res = await browserAPI.revealPassword(item.id, key);
    if (!res || !res.ok) {
      await appAlert(res && res.error === 'wrong-key' ? '密钥错误，无法解密' : '解密失败');
      return null;
    }
    return res.password || '';
  }

  const listContainer = $('pw-list');
  listContainer.querySelectorAll('.list-row').forEach(function (row) {
    const index = Number(row.getAttribute('data-i'));
    const item = list[index];
    const valueEl = row.querySelector('.password-value');
    let revealed = null; // 仅本行内存缓存，关闭面板即失效
    row.querySelectorAll('button[data-act]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const act = btn.getAttribute('data-act');
        if (act === 'toggle') {
          if (revealed !== null) {
            valueEl.textContent = '••••••••';
            revealed = null;
            return;
          }
          const plain = await revealWithKey(item);
          if (plain === null) return;
          revealed = plain;
          valueEl.textContent = plain || '（空）';
          setStatus('已显示密码明文');
        } else if (act === 'copy') {
          let pw = revealed;
          if (pw === null) {
            pw = await revealWithKey(item);
            if (pw === null) return;
          }
          try {
            await navigator.clipboard.writeText(pw || '');
            setStatus('密码已复制');
          } catch (err) {
            setStatus('复制失败，请手动选择');
          }
        } else if (act === 'delete') {
          if (!await appConfirm('删除这条密码记录？')) return;
          await browserAPI.removePassword(item.id);
          renderPasswordsPanel(container);
        }
      });
    });
  });
}

/* ---------------- 设置：分类导航页 ---------------- */

const SETTINGS_CATS = [
  { key: 'general', label: '常规' },
  { key: 'download', label: '下载' },
  { key: 'home', label: '首页' },
  { key: 'engines', label: '搜索引擎' },
  { key: 'security', label: '安全' },
  { key: 'privacy', label: '隐私与数据' },
  { key: 'apps', label: '常用程序' },
  { key: 'scenes', label: '场景工作台' },
  { key: 'containers', label: '容器标签' },
  { key: 'system', label: '系统' },
  { key: 'ext', label: '脚本与扩展' },
  { key: 'about', label: '关于' }
];
let settingsCat = 'general';

// 切换分类前先把当前输入框的值收进 draft，避免切换后丢失未保存的修改
function collectSettingsDraft() {
  const hp = $('set-homepage');
  if (hp) {
    draft.homepageUrl = hp.value.trim();
    if ($('set-engine')) draft.searchEngine = $('set-engine').value;
    if ($('set-custom')) draft.customSearchUrl = $('set-custom').value.trim();
  }
  const dl = $('set-dldir');
  if (dl) draft.downloadDir = dl.value.trim();
  const ct = $('set-close-to-tray');
  if (ct) draft.closeToTray = ct.checked;
  const al = $('set-auto-launch');
  if (al) draft.autoLaunch = al.checked;
  const ap = $('set-allow-private');
  if (ap) draft.allowPrivateRequests = ap.checked;
}

let sceneFormId = null;   // null=不显示表单，''=新建，其它=编辑该场景 id
let containerFormOpen = false;
let customAppFormId = null;  // 常用程序设置里的编辑表单：null=隐藏，''=新建，其它=编辑该 id

function customAppsDraft() {
  if (!Array.isArray(draft.customApps)) draft.customApps = [];
  return draft.customApps;
}

function appsPaneHtml() {
  const sys = (data.commonApps || []).filter(function (a) { return !a.custom; });
  const list = customAppsDraft();
  const sysRows = sys.map(function (a) {
    return '<div class="ca-row"><span class="ca-name">' + escapeHtml(a.name) + '</span>' +
      '<span class="ca-path">' + escapeHtml(a.cmd) + '</span><span class="ca-tag">内置</span></div>';
  }).join('');
  const rows = list.length ? list.map(function (a, i) {
    const cmd = a.path + (a.args ? ' ' + a.args : '');
    return '<div class="ca-row"><span class="ca-name">' + escapeHtml(a.name) + '</span>' +
      '<span class="ca-path" title="' + escapeHtml(cmd) + '">' + escapeHtml(cmd) + '</span>' +
      '<button class="btn btn-small" data-ca-edit="' + i + '">编辑</button>' +
      '<button class="btn btn-small" data-ca-del="' + i + '">删除</button></div>';
  }).join('') : '<div class="row-meta" style="margin:8px 0">还没有自定义程序，点下方按钮添加</div>';
  let form = '';
  if (customAppFormId !== null) {
    const item = list.find(function (a) { return a.id === customAppFormId; }) || null;
    form = '<div class="ca-form"><h3>' + (item ? '编辑程序' : '添加程序') + '</h3>' +
      '<div class="form-row"><input id="ca-name" type="text" placeholder="名称，如：VS Code" value="' + escapeHtml(item ? item.name : '') + '"></div>' +
      '<div class="form-row"><input id="ca-path" type="text" placeholder="程序 / 快捷方式 / 文档的完整路径" value="' + escapeHtml(item ? item.path : '') + '">' +
      '<button class="btn btn-small" id="ca-browse">浏览…</button></div>' +
      '<div class="form-row"><input id="ca-args" type="text" placeholder="启动参数（可选）" value="' + escapeHtml(item ? item.args : '') + '"></div>' +
      '<div class="form-row"><button class="btn btn-small btn-primary" id="ca-save">加入列表</button>' +
      '<button class="btn btn-small" id="ca-cancel">取消</button></div></div>';
  }
  return '<div class="panel-section"><h3>系统内置程序</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">这些程序与自定义程序一起出现在 Ctrl+F 统一搜索的「常用程序」里</div>' +
    sysRows + '</div>' +
    '<div class="panel-section"><h3>我的自定义启动程序</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">添加自己常用的软件、快捷方式或文档，可在统一搜索里按名字直接启动</div>' +
    rows +
    '<div class="ca-actions"><button class="btn" id="ca-new">＋ 添加程序</button>' +
    '<button class="btn" id="ca-import">从收藏 / 首页程序导入</button></div>' +
    form +
    '<div class="row-meta" style="margin-top:10px">修改后点右上角的保存图标生效</div></div>';
}

function bindAppsPane() {
  const n = $('ca-new');
  if (n) n.addEventListener('click', function () { customAppFormId = ''; renderSettingsPane(); });
  const imp = $('ca-import');
  if (imp) imp.addEventListener('click', function () {
    const apps = [];
    collectAppEntries(data.bookmarks || [], apps);
    const list = customAppsDraft();
    let added = 0;
    apps.forEach(function (a) {
      if (!a.path || list.some(function (x) { return x.path === a.path; })) return;
      list.push({ id: uid('ca'), name: a.name, path: a.path, args: a.args || '' });
      added++;
    });
    customAppFormId = null;
    renderSettingsPane();
    setStatus(added ? '已导入 ' + added + ' 个程序，点右上角保存图标生效' : '没有新的程序可导入');
  });
  const br = $('ca-browse');
  if (br) br.addEventListener('click', async function () {
    try {
      const p = await browserAPI.chooseAppFile();
      if (p && $('ca-path')) $('ca-path').value = p;
    } catch (err) { setStatus('选择文件失败'); }
  });
  const sv = $('ca-save');
  if (sv) sv.addEventListener('click', function () {
    const name = $('ca-name').value.trim();
    const p = $('ca-path').value.trim();
    const args = $('ca-args').value.trim();
    if (!name || !p) { setStatus('请填写名称和程序路径'); return; }
    const list = customAppsDraft();
    const item = customAppFormId ? list.find(function (a) { return a.id === customAppFormId; }) : null;
    if (item) { item.name = name; item.path = p; item.args = args; }
    else list.push({ id: uid('ca'), name: name, path: p, args: args });
    customAppFormId = null;
    renderSettingsPane();
    setStatus('已更新常用程序草稿，点右上角保存图标生效');
  });
  const cc = $('ca-cancel');
  if (cc) cc.addEventListener('click', function () { customAppFormId = null; renderSettingsPane(); });
  $('panel-body').querySelectorAll('[data-ca-edit]').forEach(function (el) {
    el.addEventListener('click', function () {
      const item = customAppsDraft()[Number(el.getAttribute('data-ca-edit'))];
      if (item) { customAppFormId = item.id; renderSettingsPane(); }
    });
  });
  $('panel-body').querySelectorAll('[data-ca-del]').forEach(function (el) {
    el.addEventListener('click', function () {
      customAppsDraft().splice(Number(el.getAttribute('data-ca-del')), 1);
      customAppFormId = null;
      renderSettingsPane();
      setStatus('已移除，点右上角保存图标生效');
    });
  });
}

// 场景脚本选择器：动态读取已安装脚本，点标签即可添加/移除
function sceneScriptPickerHtml(scripts, selected) {
  if (!scripts.length) return '<span class="row-meta">暂无用户脚本，可到「脚本与扩展」里安装</span>';
  return scripts.map(function (u) {
    const on = selected.indexOf(u.id) !== -1;
    const name = u.name || u.id;
    return '<button type="button" class="sc-script-chip' + (on ? ' on' : '') + '" data-sc-script="' + escapeHtml(u.id) + '">' +
      (on ? '✓ ' : '＋ ') + escapeHtml(name) + '</button>';
  }).join('');
}

function scenesPaneHtml() {
  const scenes = data.scenes || [];
  const apps = [];
  collectAppEntries(data.bookmarks || [], apps);
  const scripts = data.userscripts || [];
  const containers = data.containers || [];
  let form = '';
  if (sceneFormId !== null) {
    const s = scenes.find(function (x) { return x.id === sceneFormId; }) || null;
    const urlsText = s ? (s.urls || []).map(function (u) {
      return u.name && u.name !== u.url ? u.name + ' | ' + u.url : u.url;
    }).join('\n') : '';
    const appChecks = apps.length ? apps.map(function (a, i) {
      const on = s && (s.apps || []).some(function (x) { return x.path === a.path; });
      return '<label class="sc-check"><input type="checkbox" data-sc-app="' + i + '"' + (on ? ' checked' : '') + '>' +
        escapeHtml(a.name) + '</label>';
    }).join('') : '<span class="row-meta">还没有程序收藏，可在「收藏管理」里添加</span>';
    const scriptChecks = sceneScriptPickerHtml(scripts, s ? (s.scripts || []) : []);
    form = '<div class="panel-section"><h3>' + (s ? '编辑场景' : '新建场景') + '</h3>' +
      '<div class="form-row"><input id="sc-name" type="text" placeholder="场景名称，如：工作 / 摸鱼 / 开发" value="' + escapeHtml(s ? s.name : '') + '">' +
      '<input id="sc-color" type="color" value="' + (s && s.color ? s.color : '#4c8dff') + '" title="场景颜色"></div>' +
      '<div class="form-row" style="margin-top:8px"><textarea id="sc-urls" rows="4" placeholder="每行一个网址；可写「名称 | 网址」">' + escapeHtml(urlsText) + '</textarea></div>' +
      '<div class="row-meta" style="margin:8px 0 4px">场景启动的程序</div><div class="sc-checks">' + appChecks + '</div>' +
      '<div class="row-meta" style="margin:8px 0 4px">切换后启用的用户脚本（点一下添加/移除，自动读取已安装脚本）</div><div class="sc-checks sc-script-picker" id="sc-scripts">' + scriptChecks + '</div>' +
      '<div class="form-row" style="margin-top:10px"><label class="row-meta">默认容器：<select id="sc-ct">' +
      '<option value="">不使用容器</option>' +
      containers.map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '"' + (s && s.containerId === c.id ? ' selected' : '') + '>' + escapeHtml(c.name) + '</option>';
      }).join('') + '</select></label></div>' +
      '<div class="form-row" style="margin-top:10px"><button class="btn btn-small btn-primary" id="sc-save">保存场景</button>' +
      '<button class="btn btn-small" id="sc-cancel">取消</button></div></div>';
  }
  const list = scenes.length ? scenes.map(function (s) {
    return '<div class="list-row"><div class="row-title"><span class="ct-dot" style="display:inline-block;background:' +
      escapeHtml(s.color || '#4c8dff') + ';margin-right:6px"></span>' + escapeHtml(s.name) + '</div>' +
      '<div class="row-meta">' + (s.urls || []).length + ' 个网址 · ' + (s.apps || []).length + ' 个程序 · ' +
      (s.scripts || []).length + ' 个脚本' + (s.containerId ? ' · 容器：' + escapeHtml(s.containerId) : '') + '</div>' +
      '<div class="row-actions">' +
      '<button class="btn btn-small btn-primary" data-sc-apply="' + escapeHtml(s.id) + '">切换</button>' +
      '<button class="btn btn-small" data-sc-edit="' + escapeHtml(s.id) + '">编辑</button>' +
      '<button class="btn btn-small btn-danger" data-sc-del="' + escapeHtml(s.id) + '">删除</button></div></div>';
  }).join('') : '<div class="empty">还没有场景，点「＋ 新建场景」把常用网址、程序和脚本打包起来</div>';
  return '<div class="panel-section"><h3>场景工作台</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">把首页网址、收藏程序、用户脚本和容器打包成一个场景，一键切换工作 / 摸鱼 / 开发 / AI 状态；切换会关闭所有非固定标签。统一搜索（Ctrl+F）和标签栏右键菜单也能直接切换。</div>' +
    '<div class="form-row" style="margin-bottom:10px"><button class="btn btn-small btn-primary" id="sc-new">＋ 新建场景</button></div>' +
    '<div id="sc-list">' + list + '</div></div>' + form;
}

function containersPaneHtml() {
  const list = (data.containers || []).map(function (c) {
    return '<div class="list-row"><div class="row-title"><span class="ct-dot" style="display:inline-block;background:' +
      escapeHtml(c.color) + ';margin-right:6px"></span>' + escapeHtml(c.name) + '</div>' +
      '<div class="row-meta">独立分区 persist:jw-ct-' + escapeHtml(c.id) + ' · 与其余标签 Cookie / 登录状态互不干扰</div>' +
      '<div class="row-actions">' +
      '<button class="btn btn-small btn-primary" data-ctn-new="' + escapeHtml(c.id) + '">新建该容器标签</button>' +
      '<button class="btn btn-small btn-danger" data-ctn-del="' + escapeHtml(c.id) + '">删除</button></div></div>';
  }).join('') || '<div class="empty">暂无容器</div>';
  const form = containerFormOpen ? '<div class="panel-section"><h3>新建容器</h3>' +
    '<div class="form-row"><input id="ctn-name" type="text" placeholder="容器名称，如：工作 / 个人 / 购物">' +
    '<input id="ctn-color" type="color" value="#4c8dff" title="容器颜色"></div>' +
    '<div class="form-row" style="margin-top:10px"><button class="btn btn-small btn-primary" id="ctn-save">保存</button>' +
    '<button class="btn btn-small" id="ctn-cancel">取消</button></div></div>' : '';
  const guide = '<div class="panel-section"><h3>容器怎么用</h3>' +
    '<div class="ct-guide">' +
    '<div>1. 点「＋ 新建容器」建一个分区，比如「工作」「个人」。</div>' +
    '<div>2. 在标签栏空白处右键，选择新建该容器的标签，即可得到一个独立登录的标签。</div>' +
    '<div>3. 把标签纳入容器：右键标签 → 「移到容器」，或直接把标签拖到标签栏的容器文件夹上。只对这一次手工归纳生效，不按域名自动归入。</div>' +
    '<div>4. 同容器的标签会自动收进标签栏的「容器文件夹」（显示容器名和颜色），点文件夹即可展开并选择里面的标签；每行右侧 × 关闭该标签，↩ 移出容器。右键容器文件夹可「关闭全部标签」或「移出全部标签」。</div>' +
    '<div>5. 不想再用容器：在标签右键菜单，或点开文件夹后点标签右侧 ↩「移出容器」。</div>' +
    '</div></div>';
  return '<div class="panel-section"><h3>容器标签</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">每个容器使用独立 session 分区，可以同时登录同一个网站的多个账号。下面是完整用法，照着做一遍就会了。</div>' +
    '<div class="form-row" style="margin-bottom:10px"><button class="btn btn-small btn-primary" id="ctn-open">＋ 新建容器</button></div>' +
    '<div id="ctn-list">' + list + '</div></div>' + guide + form;
}

function aboutPaneHtml() {
  return '<div class="panel-section"><h3>产品信息</h3>' +
    '<div class="about-card"><div class="about-logo"><img src="assets/icon.svg" alt=""></div>' +
    '<div><div class="about-name" data-no-i18n>简网 <span>SimpleWeb</span></div></div></div>' +
    '<div class="about-grid">' +
    '<div>版本</div><div id="about-ver">读取中…</div>' +
    '<div>内核</div><div id="about-core">读取中…</div>' +
    '<div>运行平台</div><div id="about-platform">Windows</div>' +
    '<div>作者</div><div>linhongxiang（GitHub: lhx24）</div>' +
    '</div></div>' +
    '<div class="panel-section"><h3>Git 地址</h3>' +
    '<div class="about-git">' + escapeHtml(PROJECT_GIT_URL) + '</div>' +
    '<div class="row-actions" style="margin-top:8px">' +
    '<button class="btn btn-small btn-primary" id="about-open-git">打开仓库</button>' +
    '<button class="btn btn-small" id="about-copy-git">复制地址</button></div>' +
    '<div class="row-meta" style="margin-top:8px">源码、问题反馈与更新都在该仓库；仓库内不含任何个人数据。</div></div>' +
    '<div class="panel-section"><h3>许可证</h3>' +
    '<div class="about-license">CC BY-NC 4.0 · 署名-非商业性使用</div>' +
    '<div class="row-meta" style="margin-top:6px">在保留署名、许可链接与修改说明的前提下，允许为非商业目的复制、修改与分发；不得以商业利益或金钱报酬为主要目的使用。商用须取得作者 linhongxiang 单独书面授权。该协议不属于 OSI 认证的开源许可证。</div>' +
    '<div class="row-actions" style="margin-top:8px"><button class="btn btn-small" id="about-open-license">查看完整协议</button></div></div>' +
    '<div class="panel-section"><h3>数据与隐私</h3>' +
    '<div class="row-meta">收藏、历史、下载记录、密码、Cookie、会话与 favicon 缓存均存放在 %APPDATA%\\w-browser\\wbrowser-data.json，不在仓库内，也不随软件发布。</div></div>';
}

function bindAboutPane() {
  const og = $('about-open-git');
  if (og) og.addEventListener('click', function () { browserAPI.openExternal(PROJECT_GIT_PAGE); });
  const cg = $('about-copy-git');
  if (cg) cg.addEventListener('click', function () {
    if (navigator.clipboard) navigator.clipboard.writeText(PROJECT_GIT_URL).catch(function () {});
    setStatus('已复制 Git 地址');
  });
  const ol = $('about-open-license');
  if (ol) ol.addEventListener('click', function () { browserAPI.openExternal(PROJECT_GIT_PAGE + '/blob/master/LICENSE'); });
  browserAPI.getAppInfo().then(function (info) {
    if (!info || !$('about-ver')) return;
    $('about-ver').textContent = 'v' + (info.version || '1.0.0');
    $('about-core').textContent = 'Electron ' + (info.electron || '33') + ' / Chromium ' + (info.chrome || '130');
    $('about-platform').textContent = info.platform === 'win32' ? 'Windows' : (info.platform || 'Windows');
  }).catch(function () {
    if ($('about-ver')) $('about-ver').textContent = 'v1.0.0';
    if ($('about-core')) $('about-core').textContent = 'Electron 33 / Chromium 130';
  });
  // 启动阶段主进程繁忙时 IPC 可能稍慢，兜底避免一直显示「读取中…」
  setTimeout(function () {
    const v = $('about-ver');
    if (!v || v.textContent !== '读取中…') return;
    v.textContent = 'v1.0.0';
    if ($('about-core')) $('about-core').textContent = 'Electron 33 / Chromium 130';
  }, 2000);
}

function openAboutPanel() {
  openPanel('settings');
  settingsCat = 'about';
  renderSettingsPane();
}

/* ---------------- 设置：搜索引擎配置 ---------------- */

function enginesPaneList() {
  return (data.settings.searchEngines || engineList()).map(function (e) {
    return { id: e.id || e.key, name: e.name, short: e.short || e.name, url: e.url };
  });
}

function collectEnginesFromPane() {
  const list = [];
  const body = $('panel-body');
  if (!body) return list;
  body.querySelectorAll('.eng-row').forEach(function (row) {
    const name = row.querySelector('.eng-name').value.trim();
    const short = row.querySelector('.eng-short').value.trim();
    const url = row.querySelector('.eng-url').value.trim();
    if (!/^https?:\/\//i.test(url) || url.indexOf('%s') === -1) return;
    list.push({ id: row.getAttribute('data-eng-id'), name: name || '未命名引擎',
      short: short || name.slice(0, 4), url: url });
  });
  return list;
}

async function saveEngines(list) {
  if (!list.length) { setStatus('至少保留一个含 %s 的搜索地址'); return false; }
  const payload = { searchEngines: list };
  if (!list.some(function (e) { return e.id === data.settings.searchEngine; })) payload.searchEngine = list[0].id;
  try {
    const saved = await browserAPI.saveSettings(payload);
    if (saved) data.settings = Object.assign({}, data.settings, saved);
    if (draft) {
      draft.searchEngines = JSON.parse(JSON.stringify(data.settings.searchEngines || list));
      draft.searchEngine = data.settings.searchEngine;
    }
    applyHomeEngineLabel();
    setStatus('搜索引擎已保存');
    return true;
  } catch (err) { setStatus('保存搜索引擎失败'); return false; }
}

function enginesPaneHtml() {
  const list = enginesPaneList();
  const cur = data.settings.searchEngine;
  const rows = list.map(function (e, i) {
    return '<div class="eng-row" data-eng-i="' + i + '" data-eng-id="' + escapeHtml(e.id) + '">' +
      '<input class="eng-name" type="text" placeholder="名称" value="' + escapeHtml(e.name) + '">' +
      '<input class="eng-short" type="text" placeholder="简称" value="' + escapeHtml(e.short) + '">' +
      '<input class="eng-url" type="text" placeholder="https://…?q=%s" value="' + escapeHtml(e.url) + '">' +
      '<button class="btn btn-small' + (e.id === cur ? ' btn-primary' : '') + '" data-eng-default="' + i + '">' +
      (e.id === cur ? '当前默认' : '设为默认') + '</button>' +
      '<button class="btn btn-small eng-move" data-eng-move="' + i + ':up" title="上移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button class="btn btn-small eng-move" data-eng-move="' + i + ':down" title="下移"' + (i === list.length - 1 ? ' disabled' : '') + '>↓</button>' +
      '<button class="btn btn-small btn-danger" data-eng-del="' + i + '" title="删除">×</button></div>';
  }).join('');
  return '<div class="panel-section"><h3>搜索引擎</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">搜索地址必须包含 %s（关键词占位符）。首页引擎按钮、地址栏搜索与默认搜索都使用这里的配置；用 ↑↓ 调整顺序，点「设为默认」指定默认引擎。</div>' +
    rows +
    '<div class="form-row" style="margin-top:10px"><button class="btn" id="eng-add">＋ 新增引擎</button>' +
    '<button class="btn btn-primary" id="eng-save">保存引擎</button></div>' +
    '<div class="row-meta">示例：https://www.google.com/search?q=%s · https://www.sogou.com/web?query=%s · https://duckduckgo.com/?q=%s</div></div>';
}

function bindEnginesPane() {
  const refresh = function () { renderSettingsPane(); };
  const add = $('eng-add');
  if (add) add.addEventListener('click', async function () {
    const list = collectEnginesFromPane();
    list.push({ id: uid('eng'), name: '新引擎', short: '新', url: 'https://example.com/search?q=%s' });
    if (await saveEngines(list)) refresh();
  });
  const save = $('eng-save');
  if (save) save.addEventListener('click', async function () {
    if (await saveEngines(collectEnginesFromPane())) refresh();
  });
  $('panel-body').querySelectorAll('[data-eng-default]').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      const list = collectEnginesFromPane();
      const i = Number(btn.getAttribute('data-eng-default'));
      if (!list[i]) return;
      data.settings.searchEngine = list[i].id;
      await saveEngines(list);
      const se = $('set-engine');
      if (se) se.value = data.settings.searchEngine;
      refresh();
    });
  });
  $('panel-body').querySelectorAll('[data-eng-del]').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      const list = collectEnginesFromPane();
      list.splice(Number(btn.getAttribute('data-eng-del')), 1);
      if (await saveEngines(list)) refresh();
    });
  });
  $('panel-body').querySelectorAll('[data-eng-move]').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      const spec = btn.getAttribute('data-eng-move').split(':');
      const i = Number(spec[0]);
      const j = spec[1] === 'up' ? i - 1 : i + 1;
      const list = collectEnginesFromPane();
      if (!list[i] || !list[j]) return;
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
      if (await saveEngines(list)) refresh();
    });
  });
}

function settingsPaneHtml(cat) {
  if (cat === 'about') return aboutPaneHtml();
  if (cat === 'engines') return enginesPaneHtml();
  if (cat === 'scenes') return scenesPaneHtml();
  if (cat === 'apps') return appsPaneHtml();
  if (cat === 'containers') return containersPaneHtml();
  if (cat === 'download') {
    return '<div class="panel-section"><h3>下载目录</h3>' +
      '<div class="row-meta" style="margin-bottom:10px">留空使用默认目录：下载\\简网</div>' +
      '<div class="form-row">' +
      '<input id="set-dldir" type="text" placeholder="下载目录（留空使用默认：下载\\简网）" value="' + escapeHtml(draft.downloadDir || '') + '">' +
      '<button class="btn btn-small" id="set-dldir-pick">选择目录</button></div></div>';
  }
  if (cat === 'home') {
    return '<div class="panel-section"><h3>首页分类与网址</h3>' +
      '<div class="row-meta" style="margin-bottom:10px">管理内置首页的分类与常用网址，独立页面编辑更宽敞</div>' +
      '<button class="btn" id="open-home-edit">打开首页分类与网址</button></div>';
  }
  if (cat === 'security') {
    return '<div class="panel-section"><h3>密码管理</h3>' +
      '<div class="row-meta" id="settings-pw-status" style="margin-bottom:10px">管理已保存的账号密码与加密密钥</div>' +
      '<button class="btn" id="open-passwords-panel">打开密码管理</button></div>';
  }
  if (cat === 'privacy') {
    return '<div class="panel-section"><h3>脚本与网络权限</h3>' +
      '<div class="switch-row"><label>允许用户脚本访问本机 / 内网地址</label>' +
      '<input type="checkbox" id="set-allow-private"' + (draft.allowPrivateRequests ? ' checked' : '') + '></div>' +
      '<div class="row-meta">默认关闭，防止脚本借浏览器权限访问路由器或内网服务；仅确实需要时开启，修改后点右上角保存图标生效。<br>' +
      '广告请求过滤已从设置界面移除，当前始终关闭，不会有看不见的拦截行为。</div></div>' +
      '<div class="panel-section"><h3>数据备份</h3>' +
      '<div class="form-row" style="margin-bottom:10px">' +
      '<button class="btn btn-small" id="data-export">导出数据</button>' +
      '<button class="btn btn-small" id="data-import">导入数据</button></div>' +
      '<div class="row-meta" style="margin-bottom:10px">导出的 JSON 含收藏、历史、脚本、图标与加密后的密码；导入会覆盖当前数据，导入前自动生成 .before-import 备份。</div></div>' +
      '<div class="panel-section"><h3>清除浏览数据</h3>' +
      '<div class="switch-row"><label>历史记录</label><input type="checkbox" id="clear-history" checked></div>' +
      '<div class="switch-row"><label>下载记录</label><input type="checkbox" id="clear-downloads" checked></div>' +
      '<div class="switch-row"><label>网站图标缓存</label><input type="checkbox" id="clear-favicons"></div>' +
      '<div class="switch-row"><label>标签会话（下次启动不恢复标签）</label><input type="checkbox" id="clear-session"></div>' +
      '<div class="switch-row"><label>网页缓存与 Cookie（会退出已登录网站）</label><input type="checkbox" id="clear-cache"></div>' +
      '<button class="btn" id="data-clear" style="margin-top:10px">清除所选数据</button></div>' +
      '<div class="panel-section"><h3>快捷键</h3>' +
      '<div class="row-meta">Ctrl+T 新标签 · Ctrl+N 无痕标签 · Ctrl+W 关闭 · Ctrl+Tab 切换 · Ctrl+L 地址栏 · Ctrl+F 统一搜索 · Ctrl+R 刷新 · F12 开发者工具</div></div>';
  }
  if (cat === 'system') {
    return '<div class="panel-section"><h3>任务栏与后台常驻</h3>' +
      '<div class="row-meta" style="margin-bottom:10px">' +
      '开启后点关闭按钮只会隐藏窗口，简网继续在后台运行；点右下角托盘图标即可恢复，' +
      '想彻底退出请右键托盘图标选「退出简网」。<br>' +
      '要把图标固定在任务栏：运行简网后右键任务栏上的图标 → 「固定到任务栏」。<br>' +
      '修改后点右上角的保存图标生效。</div>' +
      '<div class="switch-row"><label>关闭时最小化到系统托盘（常驻后台）</label>' +
      '<input type="checkbox" id="set-close-to-tray"' + (draft.closeToTray !== false ? ' checked' : '') + '></div>' +
      '<div class="switch-row"><label>开机自动启动简网</label>' +
      '<input type="checkbox" id="set-auto-launch"' + (draft.autoLaunch ? ' checked' : '') + '></div>' +
      '</div>' +
      '<div class="panel-section"><h3>默认浏览器</h3>' +
      '<div class="row-meta" id="set-default-status" style="margin-bottom:10px">正在检查默认浏览器状态…</div>' +
      '<button class="btn" id="set-default-browser">设为默认浏览器</button></div>';
  }
  if (cat === 'ext') {
    return '<div class="panel-section"><h3>用户脚本</h3>' +
      '<div class="row-meta" style="margin-bottom:10px">原生运行 .user.js 脚本，不依赖篡改猴；安装后标签栏出现 JS 快捷入口</div>' +
      '<button class="btn" id="open-userscripts-panel">打开用户脚本</button></div>' +
      '<div class="panel-section"><h3>扩展（插件）</h3>' +
      '<div class="row-meta" style="margin-bottom:10px">从本地文件夹安装 Chrome 扩展，安装后可像普通浏览器插件一样使用</div>' +
      '<button class="btn" id="open-extensions-panel">打开扩展管理</button></div>';
  }
  return '<div class="panel-section"><h3>界面语言 Interface language</h3>' +
    '<div class="form-row"><select id="set-language">' +
    '<option value="zh"' + ((draft.language || 'zh') === 'zh' ? ' selected' : '') + '>中文（简体）</option>' +
    '<option value="en"' + (draft.language === 'en' ? ' selected' : '') + '>English</option>' +
    '</select></div>' +
    '<div class="row-meta">切换后外壳界面立即更新，网页内容不受影响；默认中文</div></div>' +
    '<div class="panel-section"><h3>基本设置</h3>' +
    '<div class="form-row"><input id="set-homepage" type="text" placeholder="自定义首页网址（留空使用内置首页）" value="' + escapeHtml(draft.homepageUrl || '') + '"></div>' +
    '<div class="form-row">' +
    '<select id="set-engine">' + engineList().map(function (e) {
      return '<option value="' + escapeHtml(e.key) + '">' + escapeHtml(e.name) + '</option>';
    }).join('') + '</select>' +
    '<button class="btn btn-small" id="open-engines-cat">管理搜索引擎</button>' +
    '</div>' +
    '<div class="row-meta">默认搜索引擎 · 可到「搜索引擎」分类添加自己的搜索地址；修改后点右上角的保存图标生效</div></div>';
}

function refreshDefaultStatus() {
  browserAPI.defaultBrowserStatus().then(function (st) {
    const el = $('set-default-status');
    if (!el) return;
    el.textContent = st && st.isDefault
      ? '简网已是系统默认浏览器'
      : (st && st.windows === false
        ? '当前系统不支持自动注册默认浏览器'
        : '尚未设为默认浏览器 · 点击按钮后，在系统设置里把「Web 浏览器」选为「简网」');
  }).catch(function () { /* 忽略 */ });
}

function bindScenesPane() {
  const n = $('sc-new');
  if (!n) return;
  n.addEventListener('click', function () { sceneFormId = ''; renderSettingsPane(); });
  const cancel = $('sc-cancel');
  if (cancel) cancel.addEventListener('click', function () { sceneFormId = null; renderSettingsPane(); });
  const save = $('sc-save');
  if (save) save.addEventListener('click', async function () {
    const name = $('sc-name').value.trim();
    if (!name) { setStatus('请填写场景名称'); return; }
    const urls = $('sc-urls').value.split(/\r?\n/).map(function (line) {
      const t = line.trim(); if (!t) return null;
      const i = t.indexOf('|');
      const url = i === -1 ? t : t.slice(i + 1).trim();
      const nm = i === -1 ? '' : t.slice(0, i).trim();
      if (!url) return null;
      return { name: nm, url: normalizeUrl(url) };
    }).filter(Boolean);
    const apps = [];
    collectAppEntries(data.bookmarks || [], apps);
    const chosenApps = [];
    $('panel-body').querySelectorAll('[data-sc-app]').forEach(function (el) {
      if (!el.checked) return;
      const a = apps[Number(el.getAttribute('data-sc-app'))];
      if (a) chosenApps.push({ id: a.id || '', name: a.name, path: a.path, args: a.args || '' });
    });
    const scripts = [];
    $('panel-body').querySelectorAll('#sc-scripts .sc-script-chip.on').forEach(function (el) {
      scripts.push(el.getAttribute('data-sc-script'));
    });
    const list = JSON.parse(JSON.stringify(data.scenes || []));
    const s = {
      id: sceneFormId || uid('sc'), name: name, color: $('sc-color').value || '#4c8dff',
      urls: urls, apps: chosenApps, scripts: scripts, containerId: $('sc-ct') ? $('sc-ct').value : ''
    };
    if (sceneFormId) {
      const i = list.findIndex(function (x) { return x.id === sceneFormId; });
      if (i >= 0) list[i] = s; else list.push(s);
    } else list.push(s);
    const saved = await browserAPI.saveScenes(list);
    data.scenes = saved || list;
    sceneFormId = null;
    renderSettingsPane();
    showToast('场景工作台', '场景「' + name + '」已保存', 'done');
  });
  $('panel-body').querySelectorAll('[data-sc-apply]').forEach(function (el) {
    el.addEventListener('click', function () { applyScene(el.getAttribute('data-sc-apply')); });
  });
  $('panel-body').querySelectorAll('[data-sc-edit]').forEach(function (el) {
    el.addEventListener('click', function () { sceneFormId = el.getAttribute('data-sc-edit'); renderSettingsPane(); });
  });
  $('panel-body').querySelectorAll('[data-sc-del]').forEach(function (el) {
    el.addEventListener('click', async function () {
      const id = el.getAttribute('data-sc-del');
      if (!await appConfirm('删除这个场景？', { title: '删除场景' })) return;
      const saved = await browserAPI.saveScenes((data.scenes || []).filter(function (x) { return x.id !== id; }));
      data.scenes = saved || [];
      renderSettingsPane();
    });
  });
  // 表单打开时实时刷新脚本标签：安装/删除脚本后立即反映到选择器
  const scriptBox = $('sc-scripts');
  if (scriptBox) {
    const bind = function () {
      scriptBox.querySelectorAll('[data-sc-script]').forEach(function (el) {
        el.addEventListener('click', function () {
          const on = el.classList.toggle('on');
          const id = el.getAttribute('data-sc-script');
          const u = (data.userscripts || []).find(function (x) { return x.id === id; });
          el.textContent = (on ? '✓ ' : '＋ ') + (u ? (u.name || u.id) : id);
        });
      });
    };
    bind();
    browserAPI.listUserscripts().then(function (items) {
      const box = $('sc-scripts');
      if (!box) return;
      const selected = [].map.call(box.querySelectorAll('.sc-script-chip.on'), function (el) {
        return el.getAttribute('data-sc-script');
      });
      data.userscripts = items || [];
      box.innerHTML = sceneScriptPickerHtml(data.userscripts, selected);
      bind();
    }).catch(function () { /* 保留已渲染的列表 */ });
  }
}

function bindContainersPane() {
  const open = $('ctn-open');
  if (!open) return;
  open.addEventListener('click', function () { containerFormOpen = true; renderSettingsPane(); });
  const cancel = $('ctn-cancel');
  if (cancel) cancel.addEventListener('click', function () { containerFormOpen = false; renderSettingsPane(); });
  const save = $('ctn-save');
  if (save) save.addEventListener('click', async function () {
    const name = $('ctn-name').value.trim();
    if (!name) { setStatus('请填写容器名称'); return; }
    const list = JSON.parse(JSON.stringify(data.containers || []));
    list.push({ id: uid('ct'), name: name, color: $('ctn-color').value || '#4c8dff' });
    const saved = await browserAPI.saveContainers(list);
    data.containers = saved || list;
    containerFormOpen = false;
    renderSettingsPane();
    renderTabs();
  });
  $('panel-body').querySelectorAll('[data-ctn-new]').forEach(function (el) {
    el.addEventListener('click', function () { createContainerTab(el.getAttribute('data-ctn-new')); });
  });
  $('panel-body').querySelectorAll('[data-ctn-del]').forEach(function (el) {
    el.addEventListener('click', async function () {
      const id = el.getAttribute('data-ctn-del');
      if (!await appConfirm('删除容器不会清除其已保存的 Cookie，但已有容器标签会退回主分区。继续？', { title: '删除容器' })) return;
      const saved = await browserAPI.saveContainers((data.containers || []).filter(function (x) { return x.id !== id; }));
      data.containers = saved || [];
      renderSettingsPane();
      renderTabs();
    });
  });
}

// 语言切换：只影响浏览器外壳，网页内容完全不动；中文为默认，tr() 在中文模式原样返回
async function setLanguage(lang) {
  const next = I18N.setLang(lang);
  data.settings.language = next;
  if (draft) draft.language = next;
  try {
    const saved = await browserAPI.saveSettings({ language: next });
    if (saved) data.settings = Object.assign({}, data.settings, saved);
  } catch (err) { /* 界面仍即时生效 */ }
  renderHome();
  renderTabs();
  renderBookmarkBar();
  updateToolbar();
  if (currentPanel === 'settings' && draft) renderSettingsPane();
  if (currentPanel === 'userscripts' && typeof repaintUserscripts === 'function') {
    try { repaintUserscripts(await browserAPI.listUserscripts() || []); } catch (err) { /* 忽略 */ }
  }
  setStatus(next === 'en' ? 'Interface language: English' : '界面语言：中文');
  showToast('Language', next === 'en' ? 'Switched to English' : '已切换为中文', 'done');
}

function bindSettingsPane() {
  const lang = $('set-language');
  if (lang) lang.addEventListener('change', function () { setLanguage(lang.value); });
  const engine = $('set-engine');
  if (engine) engine.value = draft.searchEngine || 'baidu';
  const pick = $('set-dldir-pick');
  if (pick) pick.addEventListener('click', async function () {
    try {
      const picked = await browserAPI.chooseDownloadDir();
      if (picked) {
        $('set-dldir').value = picked;
        setStatus('已选择下载目录，点击右上角保存图标生效');
      }
    } catch (err) { setStatus('打开目录选择框失败'); }
  });
  const homeEdit = $('open-home-edit');
  if (homeEdit) homeEdit.addEventListener('click', function () { openPanel('homeedit'); });
  const pwStatus = $('settings-pw-status');
  if (pwStatus) {
    browserAPI.vaultStatus().then(function (st) {
      const el = $('settings-pw-status');
      if (!el) return;
      el.textContent = st && st.initialized
        ? (st.unlocked ? '密钥已解锁 · 可查看、新增或删除已保存的密码' : '密钥已锁定 · 查看或新增密码前需输入密钥')
        : '尚未设置密钥 · 首次保存密码时设置';
    }).catch(function () { /* 忽略 */ });
  }
  const openPw = $('open-passwords-panel');
  if (openPw) openPw.addEventListener('click', function () {
    passwordsFromSettings = true;
    openPanel('passwords');
  });
  if ($('set-default-status')) refreshDefaultStatus();
  const defBtn = $('set-default-browser');
  if (defBtn) defBtn.addEventListener('click', async function () {
    const r = await browserAPI.setDefaultBrowser();
    if (!r || !r.registered) { setStatus('注册默认应用失败，请以当前用户重试'); return; }
    setStatus('已打开系统默认应用设置，请把 Web 浏览器选为「简网」');
    setTimeout(refreshDefaultStatus, 1200);
  });
  const openExt = $('open-extensions-panel');
  if (openExt) openExt.addEventListener('click', function () { openPanel('extensions'); });
  const openUs = $('open-userscripts-panel');
  if (openUs) openUs.addEventListener('click', function () { openPanel('userscripts'); });
  if (settingsCat === 'about') bindAboutPane();
  if (settingsCat === 'engines') bindEnginesPane();
  const engCat = $('open-engines-cat');
  if (engCat) engCat.addEventListener('click', function () { collectSettingsDraft(); renderSettingsCat('engines'); });

  const exBtn = $('data-export');
  if (exBtn) exBtn.addEventListener('click', async function () {
    const r = await browserAPI.exportData();
    if (r && r.error) setStatus('导出失败：' + r.error);
    else if (r && r.ok) setStatus('数据已导出');
  });
  const imBtn = $('data-import');
  if (imBtn) imBtn.addEventListener('click', async function () {
    const ok = await appConfirm('导入会覆盖当前的收藏、历史、脚本与设置（导入前会自动生成备份文件）。确定继续？', { title: '导入简网数据' });
    if (!ok) return;
    const r = await browserAPI.importData();
    if (r && r.ok) {
      try {
        const fresh = await browserAPI.getData();
        data = Object.assign(data, fresh || {});
        draft = JSON.parse(JSON.stringify(data.settings || {}));
        if (!Array.isArray(draft.customApps)) draft.customApps = [];
        applyTheme(); applyPrivacyIndicator(); applyHomeEngineLabel();
        try { data.commonApps = await browserAPI.listCommonApps(); } catch (e2) { /* 忽略 */ }
        renderHome(); renderBookmarkBar(); refreshFaviconViews(); renderSettingsPane();
      } catch (err) { /* 忽略刷新失败 */ }
      setStatus('数据已导入');
      showToast('数据导入', '已完成', 'done');
    } else if (r && r.error) setStatus('导入失败：' + r.error);
  });
  const clrBtn = $('data-clear');
  if (clrBtn) clrBtn.addEventListener('click', async function () {
    const opts = {
      history: !!($('clear-history') && $('clear-history').checked),
      downloads: !!($('clear-downloads') && $('clear-downloads').checked),
      favicons: !!($('clear-favicons') && $('clear-favicons').checked),
      session: !!($('clear-session') && $('clear-session').checked),
      cache: !!($('clear-cache') && $('clear-cache').checked)
    };
    if (!Object.keys(opts).some(function (k) { return opts[k]; })) { setStatus('请先勾选要清除的项目'); return; }
    const ok = await appConfirm('确定清除所选的浏览数据？此操作不可撤销。', { title: '清除浏览数据' });
    if (!ok) return;
    await browserAPI.clearBrowsingData(opts);
    try {
      const fresh = await browserAPI.getData();
      data.history = fresh.history || [];
      data.downloads = fresh.downloads || [];
      data.favicons = fresh.favicons || {};
    } catch (err) { /* 忽略 */ }
    refreshFaviconViews();
    if (currentPanel === 'history') renderHistoryPanel();
    setStatus('所选浏览数据已清除');
    showToast('清除浏览数据', '已完成', 'done');
  });
  bindScenesPane();
  bindContainersPane();
  bindAppsPane();
}

// 从命令面板等入口直接跳到某个设置分类
function renderSettingsCat(cat) {
  if (currentPanel !== 'settings') openPanel('settings');
  settingsCat = cat;
  renderSettingsPane();
}

function renderSettingsPane() {
  const nav = '<div class="settings-nav">' + SETTINGS_CATS.map(function (c) {
    return '<button class="settings-nav-item' + (c.key === settingsCat ? ' active' : '') +
      '" data-set-cat="' + c.key + '">' + c.label + '</button>';
  }).join('') + '</div>';
  $('panel-body').innerHTML = nav + '<div class="settings-pane">' + settingsPaneHtml(settingsCat) + '</div>';
  $('panel-body').querySelectorAll('[data-set-cat]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      collectSettingsDraft();
      settingsCat = btn.getAttribute('data-set-cat');
      renderSettingsPane();
    });
  });
  bindSettingsPane();
}

async function saveSettingsDraft() {
  collectSettingsDraft();
  // 引擎在「搜索引擎」分类里独立即时保存，这里同步最新值，避免被旧草稿覆盖
  if (data.settings && data.settings.searchEngines) {
    draft.searchEngines = JSON.parse(JSON.stringify(data.settings.searchEngines));
  }
  try {
    const saved = await browserAPI.saveSettings(draft);
    data.settings = saved;
    try {
      const fresh = await browserAPI.getData();
      data.downloadsDir = fresh.downloadsDir || data.downloadsDir;
    } catch (err) { /* 忽略刷新失败 */ }
    renderHome();
    updateToolbar();
    try { data.commonApps = await browserAPI.listCommonApps(); } catch (err) { /* 忽略刷新失败 */ }
    applyHomeEngineLabel();
    setStatus('设置已保存');
    showToast('设置', '已保存', 'done');
  } catch (err) {
    setStatus('保存设置失败');
  }
}

function renderSettingsPanel() {
  draft = JSON.parse(JSON.stringify(data.settings || {}));
  if (!Array.isArray(draft.categories)) draft.categories = [];
  if (!Array.isArray(draft.customApps)) draft.customApps = [];
  customAppFormId = null;
  settingsCat = 'general';
  renderSettingsPane();
}

// 独立的「扩展管理」页面
function renderExtensionsPanel() {
  $('panel-body').innerHTML =
    '<div class="form-row" style="margin-bottom:12px">' +
    '<button class="btn btn-small" id="ext-back">‹ 返回设置</button></div>' +
    '<div class="panel-section">' +
    '<h3>扩展（插件）</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">' +
    '仅支持<b>已解压的扩展文件夹</b>（内含 manifest.json），不能直接安装 Chrome 网上应用店的 .crx；' +
    'Electron 对 chrome.* API 与 MV3 的支持不完整，部分插件功能可能失效。安装或移除后建议刷新网页或重启浏览器。<br>' +
    '点「在标签栏显示」可把快捷入口放到标签栏右侧；有弹出页面的扩展点图标即可打开，没有弹出页面的扩展在网页里自动生效。' +
    '</div>' +
    '<div class="form-row" style="margin-bottom:10px">' +
    '<button class="btn btn-small btn-primary" id="ext-add">＋ 安装本地扩展</button>' +
    '<button class="btn btn-small" id="ext-goto-us">改用内置用户脚本</button></div>' +
    '<div id="ext-list"><div class="empty">正在读取…</div></div>' +
    '</div>';

  $('ext-back').addEventListener('click', function () { openPanel('settings'); });
  $('ext-goto-us').addEventListener('click', function () { openPanel('userscripts'); });
  $('ext-add').addEventListener('click', async function () {
    const r = await browserAPI.addExtension();
    if (!r) return;
    paintExtList(r.items || []);
    renderExtBar();
    if (r.canceled) return;
    if (r.ok) setStatus('扩展「' + r.name + '」已安装，可在列表里点「在标签栏显示」');
    else setStatus(r.error || '安装失败');
  });

  function paintExtList(items) {
    const box = $('ext-list');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<div class="empty">还没有安装扩展，点「＋ 安装本地扩展」选择含 manifest.json 的文件夹</div>';
      return;
    }
    box.innerHTML = items.map(function (e) {
      return '<div class="list-row">' +
        '<div class="row-title">' + escapeHtml(e.name) +
        ' <span class="state-tag">' + (e.incompatible ? '不兼容' : (e.loaded ? '已加载' : '未加载')) + '</span>' +
        (e.version ? ' <span class="row-meta">v' + escapeHtml(e.version) + '</span>' : '') + '</div>' +
        (e.incompatible
          ? '<div class="row-meta" style="color:#dc2626">⚠ Electron 内核不完整支持 chrome.* / MV3，弹页与后台脚本无法运行。请移除它，改用「设置 → 用户脚本」</div>'
          : '') +
        '<div class="row-meta">' + escapeHtml(e.path) +
        (e.popup ? '　·　有弹出页面' : '　·　无弹出页面（网页中自动生效）') + '</div>' +
        '<div class="row-actions">' +
        '<button class="btn btn-small" data-ext-bar="' + escapeHtml(e.id) + '">' +
        (e.showInBar ? '从标签栏移除' : '在标签栏显示') + '</button>' +
        '<button class="btn btn-small btn-danger" data-ext-remove="' + escapeHtml(e.id) + '">移除</button>' +
        '</div></div>';
    }).join('');
    box.querySelectorAll('[data-ext-bar]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const id = btn.getAttribute('data-ext-bar');
        const cur = items.find(function (e) { return e.id === id; });
        const list = await browserAPI.setExtensionBar(id, !(cur && cur.showInBar));
        paintExtList(list || []);
        renderExtBar();
        setStatus(cur && cur.showInBar ? '已从标签栏移除' : '已添加到标签栏');
      });
    });
    box.querySelectorAll('[data-ext-remove]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const id = btn.getAttribute('data-ext-remove');
        if (!await appConfirm('移除这个扩展？')) return;
        const list = await browserAPI.removeExtension(id);
        paintExtList(list || []);
        renderExtBar();
        setStatus('扩展已移除');
      });
    });
  }

  browserAPI.listExtensions().then(function (items) {
    paintExtList(items || []);
  }).catch(function () {
    const box = $('ext-list');
    if (box) box.innerHTML = '<div class="empty">读取扩展列表失败</div>';
  });
}

/* ---------------- 内置用户脚本：管理页面 ---------------- */

let usFormState = null; // null=隐藏，{}=粘贴新增，{id}=编辑

function usFormHtml() {
  if (!usFormState) return '';
  const editing = !!usFormState.id;
  return '<div class="app-form us-form" id="us-form">' +
    '<h3>' + (editing ? '编辑脚本' : '粘贴脚本代码') +
    '<span class="app-form-scope">保存后立即生效（刷新网页可重新注入）</span></h3>' +
    (editing ? '<label>名称</label><input id="us-f-name" type="text" value="' + escapeHtml(usFormState.name || '') + '">' : '') +
    '<label>脚本源码（含 // ==UserScript== 元数据块）</label>' +
    '<textarea id="us-f-source" spellcheck="false" placeholder="// ==UserScript==&#10;// @name        示例脚本&#10;// @match        https://example.com/*&#10;// @grant        GM_addStyle&#10;// ==/UserScript==&#10;&#10;(function () {&#10;  &apos;use strict&apos;;&#10;  GM_addStyle(&apos;body { background: #fafafa; }&apos;);&#10;})();"></textarea>' +
    '<div class="form-row app-form-actions">' +
    '<button class="btn btn-small btn-primary" id="us-f-save">保存脚本</button>' +
    '<button class="btn btn-small" id="us-f-cancel">取消</button>' +
    '</div></div>';
}

let repaintUserscripts = null;
function renderUserscriptsPanel() {
  $('panel-body').innerHTML =
    '<div class="form-row" style="margin-bottom:12px">' +
    '<button class="btn btn-small" id="us-back">‹ 返回设置</button></div>' +
    '<div class="panel-section">' +
    '<h3>用户脚本</h3>' +
    '<details class="us-help"><summary>使用说明 / 支持的 GM 接口</summary>' +
    '<div class="us-help-body">原生支持 <b>.user.js</b> 脚本，按 <b>@match / @include</b> 自动注入匹配的网页；' +
    '兼容 GM_addStyle、GM_getValue/setValue/deleteValue/listValues、GM_xmlhttpRequest、GM_openInTab、' +
    'GM_notification、GM_setClipboard、unsafeWindow、GM_info。<br>' +
    '也可把 .user.js 文件<b>拖到窗口</b>安装。改动后刷新网页即可重新注入。<br>' +
    '想等网页加载完（或登录后）自己点一下再跑：把脚本设为<b>仅手动</b>，然后在标签栏 JS 菜单或列表里点「执行」。</div></details>' +
    '<div class="form-row" style="margin-bottom:10px">' +
    '<button class="btn btn-small btn-primary" id="us-install-file">＋ 安装本地脚本</button>' +
    '<button class="btn btn-small" id="us-paste">＋ 粘贴脚本代码</button>' +
    '</div>' +
    '<div id="us-form-host">' + usFormHtml() + '</div>' +
    '<div id="us-list"><div class="empty">正在读取…</div></div>' +
    '</div>' +
    '<div class="panel-section"><h3>脚本模板库</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">这里只是可安装的脚本配置。点「安装」后会变成普通用户脚本，可以启用、停用、编辑或删除；不写死在浏览器代码里。</div>' +
    '<div id="us-templates"></div></div>';

  $('us-back').addEventListener('click', function () { openPanel('settings'); });

  function bindForm() {
    if (!usFormState) return;
    const src = $('us-f-source');
    if (!src) return;
    if (usFormState.id) {
      browserAPI.getUserscriptSource(usFormState.id).then(function (r) {
        if (r && src.isConnected) src.value = r.source || '';
      });
    }
    $('us-f-save').addEventListener('click', async function () {
      const code = $('us-f-source').value;
      if (!code.trim()) { setStatus('脚本内容不能为空'); return; }
      let r;
      if (usFormState.id) {
        r = await browserAPI.updateUserscript({
          id: usFormState.id, source: code,
          name: $('us-f-name') ? $('us-f-name').value.trim() : ''
        });
        setStatus('脚本已更新，刷新网页后重新注入');
      } else {
        r = await browserAPI.addUserscript(code);
        if (!r.ok) { setStatus(r.error || '安装失败'); return; }
        setStatus('脚本「' + r.name + '」已安装');
      }
      usFormState = null;
      paintUsList(r && r.items ? r.items : (await browserAPI.listUserscripts()) || []);
      $('us-form-host').innerHTML = '';
    });
    $('us-f-cancel').addEventListener('click', function () {
      usFormState = null;
      $('us-form-host').innerHTML = '';
    });
  }

  function showForm(state) {
    usFormState = state;
    $('us-form-host').innerHTML = usFormHtml();
    bindForm();
    const src = $('us-f-source');
    if (src) src.focus();
  }

  $('us-install-file').addEventListener('click', async function () {
    const r = await browserAPI.installUserscriptFile();
    if (!r) return;
    paintUsList(r.items || []);
    if (r.canceled) return;
    if (r.ok) setStatus('脚本「' + r.name + '」已安装');
    else setStatus(r.error || '安装失败');
  });
  $('us-paste').addEventListener('click', function () { showForm({}); });
  bindForm();

  function paintUsList(items) {
    repaintUserscripts = paintUsList;
    renderUsBar();
    renderScriptTemplates(items);
    const box = $('us-list');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<div class="empty">还没有用户脚本，点「＋ 安装本地脚本」选择 .user.js 文件，或直接把文件拖进窗口</div>';
      return;
    }
    box.innerHTML = items.map(function (e) {
      const rules = (e.matches || []).concat(e.includes || []);
      const ruleText = rules.length
        ? rules.slice(0, 3).map(escapeHtml).join('　') + (rules.length > 3 ? ' …共 ' + rules.length + ' 条' : '')
        : '未声明规则（对所有 http/https 网页生效）';
      return '<div class="list-row">' +
        '<div class="row-title">' + escapeHtml(e.name) +
        ' <span class="state-tag">' + (e.enabled ? '已启用' : '已停用') + '</span>' +
        (e.manual ? ' <span class="state-tag manual">仅手动</span>' : '') +
        (e.version ? ' <span class="row-meta">v' + escapeHtml(e.version) + '</span>' : '') + '</div>' +
        (e.description ? '<div class="row-meta">' + escapeHtml(e.description) + '</div>' : '') +
        '<div class="row-meta" title="匹配规则">匹配：' + ruleText + '</div>' +
        '<div class="row-meta">' + escapeHtml(e.runAt) +
        (e.grants && e.grants.length ? '　·　' + e.grants.length + ' 项 GM 权限' : '') +
        '　·　' + Math.round((e.sourceLength || 0) / 1024 * 10) / 10 + ' KB</div>' +
        '<div class="row-actions">' +
        '<button class="btn btn-small" data-us-run="' + escapeHtml(e.id) + '" title="在当前网页标签立即执行">▶ 执行</button>' +
        '<button class="btn btn-small" data-us-manual="' + escapeHtml(e.id) + '">' + (e.manual ? '改为自动' : '改为仅手动') + '</button>' +
        '<button class="btn btn-small" data-us-toggle="' + escapeHtml(e.id) + '">' + (e.enabled ? '停用' : '启用') + '</button>' +
        '<button class="btn btn-small" data-us-edit="' + escapeHtml(e.id) + '">编辑代码</button>' +
        '<button class="btn btn-small btn-danger" data-us-remove="' + escapeHtml(e.id) + '">删除</button>' +
        '</div></div>';
    }).join('');
    box.querySelectorAll('[data-us-toggle]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const cur = items.find(function (e) { return e.id === btn.getAttribute('data-us-toggle'); });
        paintUsList(await browserAPI.setUserscriptEnabled(cur.id, !cur.enabled) || []);
        setStatus(cur.enabled ? '脚本已停用' : '脚本已启用，刷新网页后生效');
      });
    });
    box.querySelectorAll('[data-us-run]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        runUserscriptsOnActiveTab(btn.getAttribute('data-us-run'));
      });
    });
    box.querySelectorAll('[data-us-manual]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const cur = items.find(function (e) { return e.id === btn.getAttribute('data-us-manual'); });
        paintUsList(await browserAPI.setUserscriptManual(cur.id, !cur.manual) || []);
        setStatus(cur.manual ? '已改为自动执行，刷新网页后生效' : '已改为仅手动执行');
      });
    });
    box.querySelectorAll('[data-us-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const cur = items.find(function (e) { return e.id === btn.getAttribute('data-us-edit'); });
        showForm({ id: cur.id, name: cur.name });
      });
    });
    box.querySelectorAll('[data-us-remove]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!await appConfirm('删除这个用户脚本？它的 GM 存储数据也会一并清除。')) return;
        paintUsList(await browserAPI.removeUserscript(btn.getAttribute('data-us-remove')) || []);
        setStatus('脚本已删除');
      });
    });
    renderScriptTemplates(items);
  }

  function tplScriptName(t) {
    const m = /\/\/\s*@name\s+(.+?)\s*(?:\r?\n|$)/.exec(String((t && t.source) || ''));
    return m ? m[1].trim() : '';
  }

  function renderScriptTemplates(items) {
    const host = $('us-templates');
    if (!host) return;
    const templates = (typeof SCRIPT_TEMPLATES !== 'undefined' && Array.isArray(SCRIPT_TEMPLATES)) ? SCRIPT_TEMPLATES : [];
    if (!templates.length) { host.innerHTML = '<div class="empty">模板配置为空</div>'; return; }
    const en = I18N.getLang() === 'en';
    host.innerHTML = templates.map(function (t) {
      const srcName = tplScriptName(t);
      const installed = (items || []).some(function (e) {
        return e.name === t.name || (t.nameEn && e.name === t.nameEn) || (srcName && e.name === srcName);
      });
      const displayName = en && t.nameEn ? t.nameEn : t.name;
      const displayDesc = en && t.descriptionEn ? t.descriptionEn : (t.description || '');
      return '<div class="list-row">' +
        '<div class="row-title us-tpl-name" data-no-i18n>' + escapeHtml(displayName) + '</div>' +
        '<div class="row-meta" data-no-i18n>' + escapeHtml(displayDesc) + '</div>' +
        '<div class="row-actions">' +
        (installed
          ? '<button class="btn btn-small" disabled>已安装</button>'
          : '<button class="btn btn-small btn-primary" data-us-tpl="' + escapeHtml(t.id) + '">安装此脚本</button>') +
        '</div></div>';
    }).join('');
    host.querySelectorAll('[data-us-tpl]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const t = templates.find(function (x) { return x.id === btn.getAttribute('data-us-tpl'); });
        if (!t) return;
        btn.disabled = true;
        const r = await browserAPI.addUserscript(t.source);
        if (r && r.ok) setStatus('模板脚本「' + r.name + '」已安装，刷新网页后生效');
        else setStatus((r && r.error) || '安装模板脚本失败');
        paintUsList(r && r.items ? r.items : (await browserAPI.listUserscripts()) || []);
      });
    });
  }

  browserAPI.listUserscripts().then(function (items) {
    paintUsList(items || []);
  }).catch(function () {
    const box = $('us-list');
    if (box) box.innerHTML = '<div class="empty">读取脚本列表失败</div>';
  });
}

// 独立的「首页分类与网址」页面：从设置面板入口或首页分类的「编辑」按钮进入
function renderHomeEditPanel() {
  draft = JSON.parse(JSON.stringify(data.settings || {}));
  if (!Array.isArray(draft.categories)) draft.categories = [];

  $('panel-body').innerHTML =
    '<div class="form-row" style="margin-bottom:12px">' +
    '<button class="btn btn-small" id="home-edit-back">‹ 返回设置</button></div>' +
    '<div class="panel-section">' +
    '<h3>首页分类与网址</h3>' +
    '<div class="row-meta" style="margin-bottom:10px">修改后点「保存首页分类」生效，内置首页会立即刷新</div>' +
    '<div id="cat-editors"></div>' +
    '<div class="form-row" style="margin-top:10px">' +
    '<button class="btn" id="cat-add">新增分类</button>' +
    '<button class="btn btn-primary" id="cat-save">保存首页分类</button>' +
    '</div></div>';

  $('home-edit-back').addEventListener('click', function () { openPanel('settings'); });
  $('cat-add').addEventListener('click', function () {
    draft.categories.push({ id: uid('cat'), name: '新分类', items: [] });
    renderCatEditors();
  });
  $('cat-save').addEventListener('click', async function () {
    try {
      const saved = await browserAPI.saveSettings(draft);
      data.settings = saved;
      renderHome();
      setStatus('首页分类已保存');
    } catch (err) {
      setStatus('保存首页分类失败');
    }
  });
  renderCatEditors();
}

function renderCatEditors() {
  const container = $('cat-editors');
  if (!container) return;
  container.innerHTML = draft.categories.map(function (cat, ci) {
    const sites = (cat.items || []).map(function (site, si) {
      return '<div class="site-edit-row" data-ci="' + ci + '" data-si="' + si + '">' +
        '<input class="site-name" type="text" value="' + escapeHtml(site.name || '') + '">' +
        '<input class="site-url" type="text" value="' + escapeHtml(site.url || '') + '">' +
        '<button class="btn btn-small site-del" title="删除网址">×</button>' +
        '</div>';
    }).join('');
    return '<div class="cat-editor" data-ci="' + ci + '">' +
      '<div class="cat-editor-head">' +
      '<input class="cat-name" type="text" value="' + escapeHtml(cat.name || '') + '">' +
      '<button class="btn btn-small cat-del">删除分类</button>' +
      '</div>' +
      '<div class="site-edit-list">' + sites + '</div>' +
      '<button class="btn btn-small site-add">添加网址</button>' +
      '</div>';
  }).join('');

  container.querySelectorAll('.cat-name').forEach(function (input) {
    input.addEventListener('input', function () {
      const ci = Number(input.closest('.cat-editor').getAttribute('data-ci'));
      draft.categories[ci].name = input.value;
    });
  });
  container.querySelectorAll('.site-name').forEach(function (input) {
    input.addEventListener('input', function () {
      const row = input.closest('.site-edit-row');
      draft.categories[Number(row.getAttribute('data-ci'))].items[Number(row.getAttribute('data-si'))].name = input.value;
    });
  });
  container.querySelectorAll('.site-url').forEach(function (input) {
    input.addEventListener('input', function () {
      const row = input.closest('.site-edit-row');
      draft.categories[Number(row.getAttribute('data-ci'))].items[Number(row.getAttribute('data-si'))].url = input.value;
    });
  });
  container.querySelectorAll('.cat-del').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const ci = Number(btn.closest('.cat-editor').getAttribute('data-ci'));
      draft.categories.splice(ci, 1);
      renderCatEditors();
    });
  });
  container.querySelectorAll('.site-del').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const row = btn.closest('.site-edit-row');
      draft.categories[Number(row.getAttribute('data-ci'))].items.splice(Number(row.getAttribute('data-si')), 1);
      renderCatEditors();
    });
  });
  container.querySelectorAll('.site-add').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const ci = Number(btn.closest('.cat-editor').getAttribute('data-ci'));
      draft.categories[ci].items.push({ id: uid('site'), name: '新网站', url: 'https://' });
      renderCatEditors();
    });
  });
}

/* ---------------- 事件绑定 ---------------- */

function bindEvents() {
  $('new-tab').addEventListener('click', function () { createTab(); });

  // 图标加载失败：替换成网站名首字/emoji，避免出现破图
  document.addEventListener('error', function (evt) {
    const el = evt.target;
    if (!el || el.tagName !== 'IMG' || !el.classList.contains('fav-icon')) return;
    const fb = document.createElement('span');
    fb.className = 'fav-letter ' + el.className.replace(/\bfav-icon\b/, '').trim();
    fb.textContent = el.getAttribute('data-fav-fb') || '•';
    if (el.parentNode) el.parentNode.replaceChild(fb, el);
  }, true);

  // 收藏拖拽：书签栏与收藏管理面板共用一套委托逻辑
  function bindDragZone(zone, itemSelector, folderSelector, getParentId) {
    let spec = null;
    function items() { return Array.prototype.slice.call(zone.querySelectorAll(itemSelector)); }
    zone.addEventListener('dragstart', function (evt) {
      const el = evt.target.closest && evt.target.closest(itemSelector);
      if (!el) return;
      bmDraggingId = el.getAttribute('data-id');
      if (!bmDraggingId) return;
      evt.dataTransfer.effectAllowed = 'move';
      try { evt.dataTransfer.setData('text/plain', bmDraggingId); } catch (e) { /* 忽略 */ }
      el.classList.add('dragging');
    });
    zone.addEventListener('dragover', function (evt) {
      if (!bmDraggingId) return;
      evt.preventDefault();
      evt.dataTransfer.dropEffect = 'move';
      clearDragMarks(zone);
      const el = evt.target.closest && evt.target.closest(itemSelector);
      if (el && el.getAttribute('data-id') === bmDraggingId) { spec = null; return; } // 拖到自己身上不动作
      if (!el) {
        zone.classList.add('drag-end');
        spec = { parentId: getParentId(), beforeId: '' };
        return;
      }
      const id = el.getAttribute('data-id');
      if (folderSelector && el.matches(folderSelector)) {
        const r = el.getBoundingClientRect();
        const ratio = (evt.clientX - r.left) / (r.width || 1);
        if (ratio > 0.12 && ratio < 0.88) { // 中间大部分区域：拖入该文件夹（边缘仍可排序）
          el.classList.add('drag-into');
          spec = { parentId: id, beforeId: '' };
          return;
        }
      }
      const arr = items();
      const idx = arr.indexOf(el);
      const before = isBeforeHalf(el, evt.clientX);
      const beforeId = before ? id : (arr[idx + 1] ? arr[idx + 1].getAttribute('data-id') : '');
      el.classList.add(before ? 'drag-before' : 'drag-after');
      spec = { parentId: getParentId(), beforeId: beforeId };
    });
    zone.addEventListener('drop', function (evt) {
      if (!bmDraggingId) return;
      evt.preventDefault();
      const id = bmDraggingId;
      const s = spec;
      clearDragMarks(zone);
      bmDraggingId = null;
      spec = null;
      if (s) applyBookmarkMove(id, s.parentId, s.beforeId);
    });
    zone.addEventListener('dragend', function () {
      clearDragMarks(zone);
      bmDraggingId = null;
      spec = null;
    });
  }
  bindDragZone($('bm-items'), '.bm-drag', '.bm-folder-btn', function () { return ''; });
  bindDragZone($('panel-body'), '.bm-tree-drag', '.folder-node', function () { return bmPanelFolderId || ''; });

  // 应用内弹窗按钮
  $('modal-ok').addEventListener('click', function () {
    const input = $('modal-input');
    const isInput = !input.classList.contains('hidden');
    closeModal(isInput ? input.value : true);
  });
  $('modal-cancel').addEventListener('click', function () { closeModal(null); });
  $('modal-x').addEventListener('click', function () { closeModal(null); });
  $('modal-input').addEventListener('keydown', function (evt) {
    if (evt.key === 'Enter') {
      evt.preventDefault();
      closeModal($('modal-input').value);
    }
  });

  // 无边框窗口控制
  $('win-minimize').addEventListener('click', function () { browserAPI.winMinimize(); });
  $('win-maximize').addEventListener('click', function () { browserAPI.winMaximize(); });
  $('win-close').addEventListener('click', function () { browserAPI.winClose(); });

  // 标签栏右侧：展开全部标签、扩展弹出页关闭
  $('tabs-more').addEventListener('click', function (evt) {
    evt.stopPropagation();
    const box = $('tabs-dropdown');
    if (box && !box.classList.contains('hidden')) { hideTabsDropdown(); return; }
    hideTabMenu();
    hideBookmarkDropdown();
    hideExtPopup();
    hideBmMenu();
    hideBmMore();
    hideUsMenu();
    renderTabsDropdown();
  });

  // 收藏栏右侧 ⋯：展开全部收藏（可进入文件夹、直接打开或移除）
  $('bm-more').addEventListener('click', function (evt) {
    evt.stopPropagation();
    const box = $('bm-more-dropdown');
    if (box && !box.classList.contains('hidden')) { hideBmMore(); return; }
    hideBmMenu();
    hideBookmarkDropdown();
    hideTabMenu();
    hideTabsDropdown();
    hideExtPopup();
    hideUsMenu();
    bmMoreFolderId = null;
    renderBmMore();
  });
  // 标签栏 JS 图标：展开已安装脚本，可快速启停、进入管理页、刷新网页
  $('us-bar-btn').addEventListener('click', function (evt) {
    evt.stopPropagation();
    const box = $('us-bar-menu');
    if (box && !box.classList.contains('hidden')) { hideUsMenu(); return; }
    showUsMenu();
  });
  $('ext-popup-close').addEventListener('click', hideExtPopup);
  $('ext-popup-view').addEventListener('did-fail-load', function (evt) {
    if (evt && evt.errorCode) {
      showToast('扩展页面加载失败', '错误码 ' + evt.errorCode + '（该扩展可能不兼容当前内核）', 'fail');
    }
  });

  // 点击空白处关闭各类浮层
  document.addEventListener('click', function (evt) {
    const asBox = $('address-suggest');
    if (asBox && !asBox.classList.contains('hidden') &&
        !asBox.contains(evt.target) && !evt.target.closest('#address-wrap')) hideAddrSuggest();
    const tabMenu = $('tab-menu');
    if (tabMenu && !tabMenu.classList.contains('hidden') && !tabMenu.contains(evt.target)) hideTabMenu();
    const bmMenu = $('bm-menu');
    if (bmMenu && !bmMenu.classList.contains('hidden') && !bmMenu.contains(evt.target)) hideBmMenu();
    const bmMoreDd = $('bm-more-dropdown');
    if (bmMoreDd && !bmMoreDd.classList.contains('hidden') &&
        !bmMoreDd.contains(evt.target) && !evt.target.closest('#bm-more')) hideBmMore();
    const tabsDd = $('tabs-dropdown');
    if (tabsDd && !tabsDd.classList.contains('hidden') &&
        !tabsDd.contains(evt.target) && !evt.target.closest('#tabs-more')) hideTabsDropdown();
    const pop = $('ext-popup');
    if (pop && !pop.classList.contains('hidden') &&
        !pop.contains(evt.target) && !evt.target.closest('#ext-bar')) hideExtPopup();
    const usMenu = $('us-bar-menu');
    if (usMenu && !usMenu.classList.contains('hidden') &&
        !usMenu.contains(evt.target) && !evt.target.closest('#us-bar-btn')) hideUsMenu();
    const moreMenu = $('more-menu');
    if (moreMenu && !moreMenu.classList.contains('hidden') &&
        !moreMenu.contains(evt.target) && !evt.target.closest('#btn-more')) hideMoreMenu();
    const engMenu = $('home-engine-menu');
    if (engMenu && !engMenu.classList.contains('hidden') &&
        !engMenu.contains(evt.target) && !evt.target.closest('#home-engine-chips')) hideHomeEngineMenu();
    const themeMenu = $('theme-menu');
    if (themeMenu && !themeMenu.classList.contains('hidden') &&
        !themeMenu.contains(evt.target) && !evt.target.closest('#btn-more')) hideThemeMenu();
    const ctMenu = $('ct-folder-menu');
    if (ctMenu && !ctMenu.classList.contains('hidden') &&
        !ctMenu.contains(evt.target) && !evt.target.closest('.ct-folder')) hideCtFolderMenu();
    const ctCtx = $('ct-folder-ctx');
    if (ctCtx && !ctCtx.classList.contains('hidden') &&
        !ctCtx.contains(evt.target) && !evt.target.closest('.ct-folder')) hideCtFolderCtx();
    const box = $('bm-dropdown');
    if (!box || box.classList.contains('hidden')) return;
    if (box.contains(evt.target) || evt.target.closest('.bm-folder-btn')) return;
    hideBookmarkDropdown();
  });

  document.addEventListener('keydown', function (evt) {
    if (evt.key === 'Escape') { hideTabMenu(); hideBmMenu(); hideBmMore(); hideTabsDropdown(); hideExtPopup(); hideUsMenu(); hideMoreMenu(); hideHomeEngineMenu(); hideThemeMenu(); hideCtFolderMenu(); hideCtFolderCtx(); closeFindBar(); }
  });

  // 把标签（含首页标签）拖到容器文件夹上，即纳入该容器（仅本标签，手工归纳）
  let tabDragId = null;
  $('tabs').addEventListener('dragstart', function (evt) {
    const tabEl = evt.target.closest && evt.target.closest('.tab[data-id]');
    if (!tabEl || !evt.dataTransfer || (evt.target.closest && evt.target.closest('[data-close]'))) return;
    tabDragId = tabEl.getAttribute('data-id');
    evt.dataTransfer.effectAllowed = 'move';
    try { evt.dataTransfer.setData('text/plain', 'simpleweb-tab:' + tabDragId); } catch (e) { /* 忽略 */ }
    tabEl.classList.add('tab-dragging');
  });
  $('tabs').addEventListener('dragover', function (evt) {
    if (!tabDragId) return;
    const folder = evt.target.closest && evt.target.closest('.ct-folder');
    $('tabs').querySelectorAll('.ct-folder.drag-target').forEach(function (el) { el.classList.remove('drag-target'); });
    if (!folder) return;
    evt.preventDefault();
    evt.stopPropagation();
    if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'move';
    folder.classList.add('drag-target');
  });
  $('tabs').addEventListener('drop', function (evt) {
    if (!tabDragId) return;
    const folder = evt.target.closest && evt.target.closest('.ct-folder');
    if (!folder) return;
    evt.preventDefault();
    evt.stopPropagation();
    const id = tabDragId;
    tabDragId = null;
    $('tabs').querySelectorAll('.drag-target, .tab-dragging').forEach(function (el) {
      el.classList.remove('drag-target', 'tab-dragging');
    });
    moveTabToContainer(id, folder.getAttribute('data-ct-folder'));
  });
  $('tabs').addEventListener('dragend', function () {
    tabDragId = null;
    $('tabs').querySelectorAll('.drag-target, .tab-dragging').forEach(function (el) {
      el.classList.remove('drag-target', 'tab-dragging');
    });
  });

  $('tabs').addEventListener('click', function (evt) {
    const closeBtn = evt.target.closest('[data-close]');
    if (closeBtn) {
      evt.stopPropagation();
      closeTab(closeBtn.getAttribute('data-close'));
      return;
    }
    const folderEl = evt.target.closest('.ct-folder');
    if (folderEl) {
      evt.stopPropagation();
      toggleCtFolderMenu(folderEl.getAttribute('data-ct-folder'), folderEl);
      return;
    }
    const tabEl = evt.target.closest('.tab');
    if (tabEl) selectTab(tabEl.getAttribute('data-id'));
  });

  $('tabs').addEventListener('contextmenu', function (evt) {
    const folderEl = evt.target.closest('.ct-folder');
    if (folderEl) {
      evt.preventDefault();
      evt.stopPropagation();
      hideCtFolderMenu();
      showCtFolderCtx(folderEl.getAttribute('data-ct-folder'), evt.clientX, evt.clientY);
      return;
    }
    const tabEl = evt.target.closest('.tab');
    evt.preventDefault();
    evt.stopPropagation();
    hideBookmarkDropdown();
    if (tabEl) showTabMenu(tabEl.getAttribute('data-id'), evt.clientX, evt.clientY);
    else showChromeMenu(evt.clientX, evt.clientY);
  });

  // 收藏栏项右键：打开 / 新标签打开 / 重命名 / 移除（关闭）
  $('bm-items').addEventListener('contextmenu', function (evt) {
    const item = evt.target.closest('.bm-item');
    if (!item || !item.getAttribute('data-id')) return;
    evt.preventDefault();
    evt.stopPropagation();
    showBmMenu(item.getAttribute('data-id'), evt.clientX, evt.clientY);
  });

  $('btn-back').addEventListener('click', function () {
    const tab = currentTab();
    if (tab && tab.webview) tab.webview.goBack();
  });
  $('btn-forward').addEventListener('click', function () {
    const tab = currentTab();
    if (tab && tab.webview) tab.webview.goForward();
  });
  $('btn-reload').addEventListener('click', function () {
    const tab = currentTab();
    if (tab && tab.webview) tab.webview.reload();
  });
  $('btn-home').addEventListener('click', goHome);

  $('btn-go').addEventListener('click', function () {
    submitAddress(true);
  });
  $('address').addEventListener('keydown', function (evt) {
    // 中文输入法组合期间的 Enter 是「上屏」，不能拿来导航
    if (evt.isComposing || evt.keyCode === 229) return;
    if (evt.key === 'ArrowDown') {
      if (!addrSuggestOpen()) return;
      evt.preventDefault();
      moveAddrSuggest(1);
      return;
    }
    if (evt.key === 'ArrowUp') {
      if (!addrSuggestOpen()) return;
      evt.preventDefault();
      moveAddrSuggest(-1);
      return;
    }
    if (evt.key === 'Escape') {
      if (addrSuggestOpen()) { evt.preventDefault(); hideAddrSuggest(); }
      return;
    }
    if (evt.key === 'Enter') {
      evt.preventDefault();
      // 建议面板有高亮项：回车执行该项；否则按输入内容直接跳转/搜索
      if (addrSuggestOpen() && addrSuggestIndex >= 0) runAddrSuggest(addrSuggestIndex);
      else submitAddress(true);
    }
  });
  $('address').addEventListener('input', function () { updateAddrSuggest(); });
  $('address').addEventListener('focus', function () {
    $('address').select();
    setTimeout(function () { if (document.activeElement === $('address')) updateAddrSuggest(); }, 0);
  });
  $('address').addEventListener('blur', function () {
    // 延迟收起，保证建议项的 mousedown 能先触发
    setTimeout(function () {
      const box = $('address-suggest');
      if (box && !box.contains(document.activeElement)) hideAddrSuggest();
    }, 120);
  });

  $('btn-star').addEventListener('click', toggleBookmark);
  $('btn-bookmarks').addEventListener('click', function () { openPanel('bookmarks'); });
  $('btn-downloads').addEventListener('click', function () { openPanel('downloads'); });
  $('btn-history').addEventListener('click', function () { openPanel('history'); });
  $('btn-settings').addEventListener('click', function () { openPanel('settings'); });
  $('btn-quick-search').addEventListener('click', openCmdPalette);
  $('btn-more').addEventListener('click', function (evt) {
    evt.stopPropagation();
    const box = $('more-menu');
    if (box && !box.classList.contains('hidden')) hideMoreMenu();
    else showMoreMenu();
  });
  $('panel-close').addEventListener('click', closePanel);

  // 网页内文本查找
  $('find-input').addEventListener('input', function () { runFind(true); });
  $('find-input').addEventListener('keydown', function (evt) {
    if (evt.key === 'Enter') { evt.preventDefault(); findStep(!evt.shiftKey); }
    else if (evt.key === 'Escape') { evt.preventDefault(); closeFindBar(); }
  });
  $('find-next').addEventListener('click', function () { findStep(true); });
  $('find-prev').addEventListener('click', function () { findStep(false); });
  $('find-close').addEventListener('click', closeFindBar);
  $('panel-save').addEventListener('click', saveSettingsDraft);

  // 托盘右键菜单改动开关时，同步设置页与本地草稿，避免两处状态不一致
  if (browserAPI.onTraySettingsChanged) {
    browserAPI.onTraySettingsChanged(function (v) {
      if (!v) return;
      data.settings = Object.assign({}, data.settings, v);
      draft = Object.assign({}, draft, v);
      const ct = $('set-close-to-tray');
      if (ct) ct.checked = !!v.closeToTray;
      const al = $('set-auto-launch');
      if (al) al.checked = !!v.autoLaunch;
    });
  }

  $('home-search-btn').addEventListener('click', function () {
    navigateTab(activeTabId, $('home-search-input').value);
  });
  $('home-search-input').addEventListener('keydown', function (evt) {
    if (evt.key === 'Enter') navigateTab(activeTabId, $('home-search-input').value);
  });

  $('home-categories').addEventListener('click', function (evt) {
    const edit = evt.target.closest('.cat-edit');
    if (edit) openPanel('homeedit');
  });

  $('cmd-input').addEventListener('input', function () {
    cmdItems = buildCmdItems(this.value);
    cmdIndex = 0;
    renderCmdList();
  });
  $('cmd-input').addEventListener('keydown', function (evt) {
    if (evt.key === 'ArrowDown') {
      evt.preventDefault(); cmdIndex = Math.min(cmdItems.length - 1, cmdIndex + 1); renderCmdList();
    } else if (evt.key === 'ArrowUp') {
      evt.preventDefault(); cmdIndex = Math.max(0, cmdIndex - 1); renderCmdList();
    } else if (evt.key === 'Enter') {
      evt.preventDefault(); runCmdItem(cmdIndex);
    } else if (evt.key === 'Escape') {
      evt.preventDefault(); closeCmdPalette();
    }
  });
  $('cmd-mask').addEventListener('click', function (evt) {
    if (evt.target === $('cmd-mask')) closeCmdPalette();
  });

  document.addEventListener('keydown', function (evt) {
    const ctrl = evt.ctrlKey || evt.metaKey;
    const k = String(evt.key || '').toLowerCase();
    if (ctrl && evt.shiftKey && k === 'f') { evt.preventDefault(); handleShortcut('find-page'); return; }
    if (ctrl && !evt.shiftKey) {
      const map = { t: 'new-tab', w: 'close-tab', r: 'reload', l: 'focus-address', f: 'command-palette', n: 'incognito-tab', p: 'print' };
      if (map[k]) { evt.preventDefault(); handleShortcut(map[k]); return; }
    } else if (ctrl && k === 'tab') {
      evt.preventDefault(); handleShortcut(evt.shiftKey ? 'prev-tab' : 'next-tab'); return;
    }
    if (k === 'f3') {
      evt.preventDefault();
      handleShortcut(evt.shiftKey ? 'find-prev' : 'find-next');
      return;
    }
    if (evt.altKey && evt.key === 'ArrowLeft') {
      const tab = currentTab();
      if (tab && tab.webview) tab.webview.goBack();
    } else if (evt.altKey && evt.key === 'ArrowRight') {
      const tab = currentTab();
      if (tab && tab.webview) tab.webview.goForward();
    } else if (evt.key === 'Escape') {
      if (!$('cmd-mask').classList.contains('hidden')) closeCmdPalette();
      else if (!$('modal-mask').classList.contains('hidden')) closeModal(null);
      else closePanel();
    }
  });

  browserAPI.onDownloadsUpdated(function (downloads) {
    data.downloads = downloads || [];
    if (currentPanel === 'downloads') renderDownloadsPanel();
  });

  // 下载开始 / 完成 / 取消 / 中断的气泡提示
  browserAPI.onDownloadNotify(function (p) {
    if (!p) return;
    if (p.type === 'start') showToast('开始下载', p.filename, '');
    else if (p.state === 'completed') showToast('下载完成', p.filename, 'done');
    else if (p.state === 'cancelled') showToast('下载已取消', p.filename, 'fail');
    else showToast('下载已中断', p.filename, 'fail');
  });

  browserAPI.onOpenUrlInNewTab(function (url) {
    console.log('[jw] open-url-in-new-tab <-', url);
    if (url) createTab(url);
  });

  browserAPI.onStatusMessage(function (text) {
    if (text) setStatus(text);
  });

  // 登录时询问是否保存密码（站点此前无记录时触发）
  browserAPI.onAskSavePassword(async function (payload) {
    if (!payload || !payload.requestId) return;
    const site = payload.site || '该网站';
    const ok = await appConfirm('是否保存 ' + site + ' 的账号密码？\n账号：' + (payload.username || '（空）'), { title: '保存密码' });
    if (!ok) {
      await browserAPI.answerAsk(payload.requestId, { confirmed: false });
      return;
    }
    const st = await browserAPI.vaultStatus();
    const unlocked = st && st.unlocked;
    let keyToSend = '';
    if (!unlocked) {
      const r = await promptVaultKey(st && st.initialized);
      if (!r.ok) {
        await browserAPI.answerAsk(payload.requestId, { confirmed: false });
        return;
      }
      keyToSend = r.key || '';
      setStatus(r.first ? '密码管理密钥已设置' : '密码管理已解锁');
    }
    // 回复前确认主进程已真正解锁，避免状态不一致导致确认后仍未保存
    const final = await browserAPI.vaultStatus();
    if (!(final && final.unlocked)) {
      await browserAPI.answerAsk(payload.requestId, { confirmed: false });
      return;
    }
    await browserAPI.answerAsk(payload.requestId, { confirmed: true, key: keyToSend });
  });

  // 登录界面询问是否使用已保存密码
  browserAPI.onAskUsePassword(async function (payload) {
    if (!payload || !payload.requestId) return;
    const site = payload.site || '该网站';
    const ok = await appConfirm('检测到 ' + site + ' 已保存的账号密码，是否自动填入？', { title: '使用已保存密码' });
    if (!ok) {
      await browserAPI.answerAsk(payload.requestId, { confirmed: false });
      return;
    }
    const r = await promptVaultKey(true);
    if (!r.ok) {
      await browserAPI.answerAsk(payload.requestId, { confirmed: false });
      return;
    }
    setStatus('密码管理已解锁');
    await browserAPI.answerAsk(payload.requestId, { confirmed: true, key: r.key });
  });

  browserAPI.onVaultStatusChanged(function (status) {
    if (currentPanel === 'passwords') renderPasswordsPanel();
  });

  // 主进程缓存了新图标后立即刷新标签、书签栏与首页
  if (browserAPI.onFaviconsUpdated) {
    browserAPI.onFaviconsUpdated(function (map) {
      data.favicons = map || {};
      refreshFaviconViews();
    });
  }

  // 保存网页 / 截图完成后的气泡提示（含「打开文件夹」）
  if (browserAPI.onSaveNotify) browserAPI.onSaveNotify(showSaveToast);

  // 网页 JS 原生 alert/confirm/prompt 由主进程接管，改用应用内带 × 的弹窗
  if (browserAPI.onJsDialog) {
    browserAPI.onJsDialog(async function (p) {
      if (!p || !p.requestId) return;
      const title = '网页提示 · ' + (p.site || '');
      if (p.type === 'prompt') {
        const v = await appPrompt(p.message, p.defaultValue || '', { title: title });
        await browserAPI.answerAsk(p.requestId, { confirmed: v !== null, value: v || '' });
      } else if (p.type === 'confirm' || p.type === 'beforeunload') {
        const ok = await appConfirm(p.message, { title: title });
        await browserAPI.answerAsk(p.requestId, { confirmed: ok });
      } else {
        await appAlert(p.message, { title: title });
        await browserAPI.answerAsk(p.requestId, { confirmed: true });
      }
    });
  }

  // 场景 / 容器在主进程保存后广播刷新
  if (browserAPI.onScenesUpdated) browserAPI.onScenesUpdated(function (s) { data.scenes = s || []; });
  if (browserAPI.onContainersUpdated) browserAPI.onContainersUpdated(function (c) {
    data.containers = c || []; renderTabs();
  });
  if (browserAPI.onContainerRulesUpdated) browserAPI.onContainerRulesUpdated(function (r) {
    data.containerRules = r || [];
    if (currentPanel === 'settings' && settingsCat === 'containers') renderSettingsPane();
  });

  // 网页内焦点时的快捷键（主进程 before-input-event 转发）
  if (browserAPI.onShortcut) browserAPI.onShortcut(handleShortcut);

  // 拖入内容统一在应用内新建标签打开：
  //   .user.js / .js → 安装为用户脚本；图片/视频/PDF/HTML 等本地文件 → file:// 新标签；
  //   从网页拖出的图片、视频、链接 → 取 URL 新标签打开（拦截 Chromium 默认的弹新窗口行为）
  function droppedUrl(dt) {
    const uriList = (dt.getData('text/uri-list') || '').split(/\r?\n/)
      .filter(function (s) { return s && s.charAt(0) !== '#'; })[0] || '';
    const plain = (dt.getData('text/plain') || '').trim();
    const html = dt.getData('text/html') || '';
    let cand = uriList || plain;
    if (!cand && html) {
      const m = html.match(/<img[^>]+src=["']([^"']+)["']/i) || html.match(/<a[^>]+href=["']([^"']+)["']/i);
      if (m) cand = m[1];
    }
    cand = String(cand || '').trim();
    if (/^https?:\/\//i.test(cand) || /^file:\/\//i.test(cand)) return cand;
    if (/^\/\//.test(cand)) return 'https:' + cand;
    return '';
  }

  document.addEventListener('dragover', function (evt) {
    if (!evt.dataTransfer) return;
    if (bmDraggingId || document.querySelector('.tab-dragging')) return; // 应用内排序，保持 move 效果
    evt.preventDefault();
    evt.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('drop', async function (evt) {
    if (bmDraggingId || document.querySelector('.tab-dragging')) return; // 应用内拖拽由各自区域处理
    const dt = evt.dataTransfer;
    if (!dt) return;
    const files = dt.files ? Array.prototype.slice.call(dt.files) : [];
    if (files.length) {
      evt.preventDefault();
      const scripts = files.filter(function (f) { return /\.user\.js$/i.test(f.name) || /\.js$/i.test(f.name); });
      if (scripts.length) {
        try {
          const source = await scripts[0].text();
          const r = await browserAPI.addUserscript(source);
          if (r && r.ok) {
            setStatus('脚本「' + r.name + '」已由拖入安装');
            renderUsBar();
            openPanel('userscripts');
          } else setStatus((r && r.error) || '脚本安装失败');
        } catch (err) { setStatus('读取脚本文件失败：' + err.message); }
      }
      const others = files.filter(function (f) { return scripts.indexOf(f) === -1; }).slice(0, 10);
      for (const f of others) {
        const u = browserAPI.fileUrlFor ? browserAPI.fileUrlFor(f) : '';
        if (u) createTab(u);
        else setStatus('无法读取拖入文件：' + f.name);
      }
      return;
    }
    const url = droppedUrl(dt);
    if (!url) return;
    evt.preventDefault();
    createTab(url);
  });
}

/* ---------------- 初始化 ---------------- */

async function init() {
  bindEvents();
  try {
    const loaded = await browserAPI.getData();
    data = Object.assign(data, loaded || {});
  } catch (err) {
    setStatus('读取本地数据失败');
  }
  try { data.commonApps = await browserAPI.listCommonApps(); } catch (err) { data.commonApps = []; }
  if (!Array.isArray(data.scenes)) data.scenes = [];
  if (!Array.isArray(data.containers)) data.containers = [];
  if (!Array.isArray(data.containerRules)) data.containerRules = [];
  // 默认中文；英文模式只翻译外壳（i18n.js 的中文模式完全不改动 DOM）
  I18N.setLang(data.settings && data.settings.language === 'en' ? 'en' : 'zh');
  // 从 localStorage 恢复密钥：新格式为系统加密串，旧明文格式自动读取并迁移为加密串
  try {
    const stored = localStorage.getItem('jw_vault_key');
    if (stored) {
      const key = await browserAPI.vaultUnprotectKey(stored);
      if (key) {
        await browserAPI.vaultSetKey(key);
        if (stored.indexOf('jwv1:') !== 0) {
          const sealed = await browserAPI.vaultProtectKey(key);
          if (sealed) localStorage.setItem('jw_vault_key', sealed);
        }
      } else {
        localStorage.removeItem('jw_vault_key'); // 系统加密不可用或密文已失效，要求重新录入
      }
    }
  } catch (err) { /* 忽略 */ }
  renderBookmarkBar();
  applyTheme();
  applyPrivacyIndicator();
  renderHome();
  applyHomeEngineLabel();
  if (!restoreSession()) createTab();
  renderExtBar();
  renderUsBar();
  probeMissingFavicons();
  setStatus('就绪');
}

init();
