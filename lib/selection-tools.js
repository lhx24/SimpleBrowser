'use strict';

/*
 * 网页内「选中文本浮动小栏」：强制复制 + 全文解析 + 选中搜索。
 * 由 renderer.js 把 __jwSelectionToolsMain 序列化后注入到 webview 主世界执行，
 * 借鉴 TKScript 的 copy（文本选中复制）与 expansion（自动阅读全文）实现思路。
 */
function __jwSelectionToolsMain(lang) {
  'use strict';
  if (window.__jwSelTools) return;
  window.__jwSelTools = true;

  var EN = lang === 'en';
  var L = {
    copy: EN ? 'Copy' : '强制复制',
    parse: EN ? 'Full text' : '全文解析',
    search: EN ? 'Search' : '搜索',
    copied: EN ? 'Copied' : '已复制',
    copyAll: EN ? 'Copy all' : '复制全文',
    close: EN ? 'Close' : '关闭',
    empty: EN ? 'No parseable text found' : '没有可解析的文字内容',
    title: EN ? 'Parsed text' : '全文解析',
    failed: EN ? 'Copy failed' : '复制失败',
    searchEngine: 'https://www.baidu.com/s?wd='
  };
  var host = (location.hostname || '').toLowerCase();
  var isBaiduWk = /wenku\.baidu\.com|wk\.baidu\.com/.test(host);
  var isDoc88 = /doc88\.com/.test(host);

  function addStyle(css, id) {
    if (document.getElementById(id)) return;
    try {
      var s = document.createElement('style');
      s.id = id;
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { /* 忽略 */ }
  }

  /* ---------- 1. 解除站点禁止选中 / 复制 / 右键 ---------- */
  addStyle('* { user-select: auto !important; -webkit-user-select: auto !important; }', '__jw-sel-unlock-style');
  function stopBubble(e) { e.stopPropagation(); }
  ['copy', 'selectstart', 'contextmenu'].forEach(function (evt) {
    window.addEventListener(evt, stopBubble, true);
    document.addEventListener(evt, stopBubble, true);
  });
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) e.stopPropagation();
  }, true);
  try {
    document.oncopy = stopBubble;
    if (document.body) document.body.oncopy = stopBubble;
  } catch (e) { /* 忽略 */ }

  /* ---------- 2. 剪贴板写入：ClipboardItem → execCommand → 宿主桥 ---------- */
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-999999px;top:-999999px;opacity:0;';
    function onCopy(e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.clipboardData) e.clipboardData.setData('text/plain', text);
    }
    ta.addEventListener('copy', onCopy, true);
    (document.body || document.documentElement).appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* 忽略 */ }
    ta.removeEventListener('copy', onCopy);
    ta.remove();
    return ok;
  }
  function writeClipboard(text) {
    text = String(text || '');
    if (!text) return false;
    function fallback() {
      try {
        if (window.__jianwangGM && window.__jianwangGM.setClipboard) {
          window.__jianwangGM.setClipboard(text);
          return true;
        }
      } catch (e) { /* 忽略 */ }
      return legacyCopy(text);
    }
    if (navigator.clipboard && window.ClipboardItem) {
      try {
        navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' })
        })]).catch(fallback);
        return true;
      } catch (e) { return fallback(); }
    }
    return fallback();
  }

  /* ---------- 3. 百度文库：采集 canvas.fillText 文本 + VIP 状态伪装 ---------- */
  var canvasTexts = [];
  if (isBaiduWk) {
    try {
      var origCreate = document.createElement;
      document.createElement = function () {
        var el = origCreate.apply(this, arguments);
        if (String(arguments[0]).toLowerCase() === 'canvas') {
          (function (canvas) {
            try {
              var ctx = canvas.getContext && canvas.getContext('2d');
              if (!ctx || !ctx.fillText || canvas.__jwHooked) return;
              canvas.__jwHooked = true;
              var origFill = ctx.fillText;
              ctx.fillText = function (t, x, y) {
                try {
                  if (typeof t === 'string' && t.trim()) {
                    canvasTexts.push({ t: t, x: Number(x) || 0, y: Number(y) || 0 });
                  }
                } catch (e) { /* 忽略 */ }
                return origFill.apply(this, arguments);
              };
            } catch (e) { /* 忽略 */ }
          })(el);
        }
        return el;
      };
      var pd = {};
      Object.defineProperty(window, 'pageData', {
        configurable: true,
        get: function () {
          if (!pd.vipInfo) pd.vipInfo = {};
          pd.vipInfo.global_svip_status = 1;
          pd.vipInfo.global_vip_status = 1;
          pd.vipInfo.isVip = 1;
          pd.vipInfo.isWenkuVip = 1;
          return pd;
        },
        set: function (v) { if (v && typeof v === 'object') pd = v; }
      });
    } catch (e) { /* 忽略 */ }
  }

  /* ---------- 4. 取选中文本（含百度文库 Vuex 兜底） ---------- */
  function getSelectedText() {
    var sel = '';
    try { sel = (window.getSelection() || '').toString(); } catch (e) { /* 忽略 */ }
    if (!sel && document.getSelection) {
      try { sel = (document.getSelection() || '').toString(); } catch (e) { /* 忽略 */ }
    }
    if (sel && sel.trim()) return sel.trim();
    if (isBaiduWk) {
      try {
        var nodes = document.querySelectorAll('#app > div');
        for (var i = 0; i < nodes.length; i++) {
          var vue = nodes[i].__vue__;
          if (vue && vue.$store && vue.$store.getters &&
              vue.$store.getters['readerPlugin/selectedTextTrim']) {
            return String(vue.$store.getters['readerPlugin/selectedTextTrim']).trim();
          }
        }
      } catch (e) { /* 忽略 */ }
      try {
        var m = /查看全部包含[“"]([\s\S]*?)[”"]的文档/.exec(document.body.innerHTML);
        if (m && m[1]) return m[1].trim();
      } catch (e) { /* 忽略 */ }
    }
    return '';
  }

  /* ---------- 5. 浮动小栏 ---------- */
  var bar = null;
  var currentText = '';
  var tipTimer = null;

  function ensureBar() {
    if (bar && bar.isConnected) return bar;
    addStyle(
      '#__jw-sel-bar{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:2px;padding:4px;border-radius:10px;' +
      'background:#1f2430;color:#fff;box-shadow:0 6px 24px rgba(0,0,0,.28);' +
      'font:12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap;user-select:none;}' +
      '#__jw-sel-bar button{border:0;background:transparent;color:#fff;padding:5px 10px;border-radius:6px;cursor:pointer;font:inherit;}' +
      '#__jw-sel-bar button:hover{background:rgba(255,255,255,.16);}' +
      '#__jw-sel-bar .jw-sep{width:1px;height:16px;background:rgba(255,255,255,.2);margin:0 2px;}' +
      '#__jw-sel-bar .jw-tip{opacity:.85;font-size:11px;padding:0 6px;}',
      '__jw-sel-bar-style'
    );
    bar = document.createElement('div');
    bar.id = '__jw-sel-bar';
    bar.style.display = 'none';
    bar.innerHTML = '<button data-a="copy"></button><span class="jw-sep"></span>' +
      '<button data-a="parse"></button><button data-a="search"></button><span class="jw-tip"></span>';
    bar.addEventListener('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); }, true);
    bar.addEventListener('mouseup', function (e) { e.stopPropagation(); }, true);
    bar.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('button[data-a]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      var act = btn.getAttribute('data-a');
      if (act === 'copy') {
        var ok = writeClipboard(currentText);
        showTip(ok ? L.copied : L.failed);
        hideBar();
      } else if (act === 'parse') {
        hideBar();
        openReader();
      } else if (act === 'search') {
        var url = L.searchEngine + encodeURIComponent(currentText.slice(0, 200));
        try {
          if (window.__jianwangGM && window.__jianwangGM.openTab) window.__jianwangGM.openTab(url);
          else window.open(url, '_blank');
        } catch (err) { /* 忽略 */ }
        hideBar();
      }
    });
    (document.body || document.documentElement).appendChild(bar);
    return bar;
  }

  function showTip(msg) {
    var el = bar && bar.querySelector('.jw-tip');
    if (!el) return;
    el.textContent = msg;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(function () { el.textContent = ''; }, 1500);
  }

  function positionBar(rect, evt) {
    var el = ensureBar();
    el.querySelector('[data-a="copy"]').textContent = L.copy;
    el.querySelector('[data-a="parse"]').textContent = L.parse;
    el.querySelector('[data-a="search"]').textContent = L.search;
    el.style.display = 'flex';
    var bw = el.offsetWidth || 220;
    var bh = el.offsetHeight || 34;
    var left, top;
    if (rect && rect.width > 0) {
      left = rect.left + rect.width / 2 - bw / 2;
      top = rect.top - bh - 8;
      if (top < 6) top = rect.bottom + 8;
    } else {
      left = (evt && evt.clientX || 0) + 12;
      top = (evt && evt.clientY || 0) - bh - 10;
    }
    left = Math.max(6, Math.min(left, window.innerWidth - bw - 6));
    top = Math.max(6, Math.min(top, window.innerHeight - bh - 6));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function hideBar() {
    if (bar) bar.style.display = 'none';
  }

  function onSelect(evt) {
    setTimeout(function () {
      var text = getSelectedText();
      if (!text) { hideBar(); return; }
      currentText = text;
      var rect = null;
      try {
        var s = window.getSelection();
        if (s && s.rangeCount) rect = s.getRangeAt(0).getBoundingClientRect();
      } catch (e) { /* 忽略 */ }
      positionBar(rect, evt);
    }, 30);
  }

  document.addEventListener('mouseup', onSelect, true);
  document.addEventListener('keyup', function (e) {
    if (e.key === 'Shift' || e.key.indexOf('Arrow') !== -1) onSelect(e);
  }, true);
  document.addEventListener('mousedown', function (e) {
    if (bar && bar.contains(e.target)) return;
    hideBar();
  }, true);
  window.addEventListener('scroll', hideBar, true);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { hideBar(); closeReader(); }
  }, true);

  /* ---------- 6. 全文解析：展开折叠 + 站点文本提取 ---------- */
  function expandCollapsed() {
    var sels = [
      '.btn-readmore', '.QuestionMainAction.ViewAll-QuestionMainAction',
      '.ViewAll-QuestionMainAction', '.read-more', '.readmore',
      '.article-content-btn', '.show-all', '.fold-btn', '.expand-btn'
    ];
    var textMatch = /^(阅读全文|展开全文|查看全部|展开全部|阅读更多|继续阅读|查看全部回答|Read more|Show more|View all)$/i;
    var clicked = 0;
    sels.forEach(function (sel) {
      try {
        var nodes = document.querySelectorAll(sel);
        for (var i = 0; i < nodes.length && clicked < 8; i++) {
          if (nodes[i].offsetParent !== null) { nodes[i].click(); clicked++; }
        }
      } catch (e) { /* 忽略 */ }
    });
    if (clicked < 8) {
      try {
        var btns = document.querySelectorAll('button, a, div[role="button"], span');
        for (var j = 0; j < btns.length && clicked < 8; j++) {
          var t = (btns[j].textContent || '').trim();
          if (textMatch.test(t) && btns[j].offsetParent !== null) { btns[j].click(); clicked++; }
        }
      } catch (e) { /* 忽略 */ }
    }
    return clicked;
  }

  function canvasArticleText() {
    if (!canvasTexts.length) return '';
    var lines = canvasTexts.slice();
    lines.sort(function (a, b) {
      var ay = Math.round(a.y / 6), by = Math.round(b.y / 6);
      return ay !== by ? ay - by : a.x - b.x;
    });
    var out = [], prev = null;
    lines.forEach(function (it) {
      if (prev !== null && Math.abs(it.y - prev) > 6) out.push('\n');
      out.push(it.t);
      prev = it.y;
    });
    return out.join('').replace(/\n{3,}/g, '\n\n').trim();
  }

  function doc88ArticleText() {
    try {
      var fn = window.copyText && window.copyText.toString();
      if (!fn) return '';
      var m = /<textarea[\s\S]*?>'\+([\S]*?)\+"<\/textarea>/.exec(fn);
      if (!m || !m[1]) return '';
      var val = window;
      m[1].split('.').forEach(function (k) { val = val && val[k]; });
      return typeof val === 'string' ? val.trim() : '';
    } catch (e) { return ''; }
  }

  function genericArticleText() {
    var sels = ['article', '.article-content', '.post-content', '.content', '#js_content',
      '.rich_media_content', '.markdown-body', '.blog-content', '.article-content-inner',
      '.doc-content', '#content', '.main-content', 'main'];
    var best = '';
    sels.forEach(function (sel) {
      try {
        var nodes = document.querySelectorAll(sel);
        for (var i = 0; i < nodes.length; i++) {
          var t = (nodes[i].innerText || nodes[i].textContent || '').trim();
          if (t.length > best.length) best = t;
        }
      } catch (e) { /* 忽略 */ }
    });
    if (best.length < 60) best = (document.body && document.body.innerText || '').trim();
    return best;
  }

  var modal = null;
  function closeReader() {
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
  }

  function openReader() {
    expandCollapsed();
    var text = '';
    if (isBaiduWk) text = canvasArticleText() || genericArticleText();
    else if (isDoc88) text = doc88ArticleText() || genericArticleText();
    else text = genericArticleText();
    if (!text) text = currentText || '';
    closeReader();
    addStyle(
      '#__jw-reader{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;}' +
      '#__jw-reader .box{width:min(860px,92vw);height:82vh;background:#fff;color:#1f2430;border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.3);font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;}' +
      '#__jw-reader .hd{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #e8ebf0;}' +
      '#__jw-reader .hd b{font-size:15px;}' +
      '#__jw-reader .hd .acts{display:flex;gap:8px;}' +
      '#__jw-reader button{border:0;border-radius:8px;padding:6px 12px;cursor:pointer;font:inherit;background:#2563eb;color:#fff;}' +
      '#__jw-reader button.ghost{background:#eef1f6;color:#1f2430;}' +
      '#__jw-reader textarea{flex:1;width:100%;border:0;resize:none;outline:none;padding:18px 22px;font:inherit;line-height:1.7;color:inherit;}',
      '__jw-reader-style'
    );
    modal = document.createElement('div');
    modal.id = '__jw-reader';
    modal.innerHTML = '<div class="box"><div class="hd"><b>' + L.title + '</b>' +
      '<div class="acts"><button data-a="copyall">' + L.copyAll + '</button>' +
      '<button class="ghost" data-a="close">' + L.close + '</button></div></div>' +
      '<textarea class="txt" readonly></textarea></div>';
    modal.querySelector('textarea').value = text || L.empty;
    modal.addEventListener('mousedown', function (e) { e.stopPropagation(); }, true);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) { closeReader(); return; }
      var btn = e.target.closest && e.target.closest('button[data-a]');
      if (!btn) return;
      var a = btn.getAttribute('data-a');
      if (a === 'close') closeReader();
      else if (a === 'copyall') {
        var ok = writeClipboard(text);
        btn.textContent = ok ? L.copied : L.failed;
        setTimeout(function () { btn.textContent = L.copyAll; }, 1500);
      }
    });
    (document.body || document.documentElement).appendChild(modal);
  }
}

window.buildSelectionToolsScript = function (lang) {
  return '(' + __jwSelectionToolsMain.toString() + ')(' + JSON.stringify(lang || 'zh') + ');';
};
