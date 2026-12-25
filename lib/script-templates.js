'use strict';

/*
 * 用户脚本模板库（配置数据，不是浏览器内置逻辑）
 * 点「安装」后走与普通 .user.js 完全相同的安装流程，存到用户数据里，
 * 之后可启用/停用/编辑/删除。浏览器本体不因为这里新增模板而改变执行逻辑。
 */
const SCRIPT_TEMPLATES = [
  {
    id: 'tpl-popup-blocker',
    name: '通用弹窗广告拦截',
    nameEn: 'Block popup ads',
    description: '隐藏常见弹窗/浮层广告，不改动网页正常功能，可随时停用。',
    descriptionEn: 'Hide common popup and overlay ads without breaking normal page features; can be disabled anytime.',
    source: [
      '// ==UserScript==',
      '// @name         通用弹窗广告拦截',
      '// @namespace    simpleweb/templates',
      '// @version      1.0',
      '// @description  隐藏常见弹窗/浮层广告；只影响样式，不拦截正常按钮',
      '// @match        *://*/*',
      '// @grant        GM_addStyle',
      '// @run-at       document-start',
      '// ==/UserScript==',
      '',
      '(function () {',
      "  'use strict';",
      "  var css = [",
      "    '[class*=\"popup-ad\"]',",
      "    '[id*=\"popup-ad\"]',",
      "    '[class*=\"ad-popup\"]',",
      "    '[id*=\"ad-popup\"]',",
      "    '[class*=\"float-ad\"]',",
      "    '[id*=\"float-ad\"]',",
      "    '[class*=\"overlay-ad\"]',",
      "    '[id*=\"ad-overlay\"]',",
      "    '[class*=\"ad-modal\"]',",
      "    '[id*=\"ad-modal\"]'",
      "  ].join(',') + '{display:none !important;visibility:hidden !important;pointer-events:none !important;}';",
      '  if (typeof GM_addStyle === \'function\') GM_addStyle(css);',
      '  else {',
      '    var s = document.createElement(\'style\'); s.textContent = css;',
      '    (document.head || document.documentElement).appendChild(s);',
      '  }',
      '})();'
    ].join('\n')
  },
  {
    id: 'tpl-ad-banner',
    name: '通用广告位隐藏',
    nameEn: 'Hide ad banners',
    description: '隐藏横幅广告、广告 iframe 和赞助推广位，规则以 CSS 配置为主。',
    descriptionEn: 'Hide banner ads, ad iframes and sponsored slots using CSS rules.',
    source: [
      '// ==UserScript==',
      '// @name         通用广告位隐藏',
      '// @namespace    simpleweb/templates',
      '// @version      1.0',
      '// @description  隐藏常见横幅广告、广告 iframe 与推广位',
      '// @match        *://*/*',
      '// @grant        GM_addStyle',
      '// @run-at       document-start',
      '// ==/UserScript==',
      '',
      '(function () {',
      "  'use strict';",
      '  var css = [',
      "    '[class*=\"advertisement\"]',",
      "    '[id*=\"advertisement\"]',",
      "    '[class*=\"ad-banner\"]',",
      "    '[id*=\"ad-banner\"]',",
      "    '[class*=\"ads-container\"]',",
      "    '[id*=\"ads-container\"]',",
      "    'iframe[src*=\"doubleclick\"]',",
      "    'iframe[src*=\"googleads\"]',",
      "    'iframe[src*=\"adservice\"]'",
      "  ].join(',') + '{display:none !important;visibility:hidden !important;height:0 !important;overflow:hidden !important;}';",
      '  if (typeof GM_addStyle === \'function\') GM_addStyle(css);',
      '  else {',
      '    var s = document.createElement(\'style\'); s.textContent = css;',
      '    (document.head || document.documentElement).appendChild(s);',
      '  }',
      '})();'
    ].join('\n')
  },
  {
    id: 'tpl-baidu-hot',
    name: '屏蔽百度热搜（模板）',
    nameEn: 'Hide Baidu trending (template)',
    description: '隐藏百度首页/搜索页的热搜卡片，按容器对象隐藏，避免误伤正文。',
    descriptionEn: 'Hide trending-search cards on Baidu home and results pages without affecting article content.',
    source: [
      '// ==UserScript==',
      '// @name         屏蔽百度热搜（模板）',
      '// @namespace    simpleweb/templates',
      '// @version      1.0',
      '// @description  隐藏百度热搜/热搜榜卡片',
      '// @match        https://www.baidu.com/*',
      '// @match        https://*.baidu.com/*',
      '// @grant        GM_addStyle',
      '// @run-at       document-start',
      '// ==/UserScript==',
      '',
      '(function () {',
      "  'use strict';",
      '  var css = [',
      "    '#s-hotsearch-wrapper',",
      "    '.s-hotsearch-wrapper',",
      "    '#hotsearch-content-wrapper',",
      "    '.hotsearch-content-wrapper',",
      "    '.hotsearch-item',",
      "    '[class*=\"hotsearch-content\"]'",
      "  ].join(',') + '{display:none !important;visibility:hidden !important;height:0 !important;overflow:hidden !important;}';",
      '  if (typeof GM_addStyle === \'function\') GM_addStyle(css);',
      '  else {',
      '    var s = document.createElement(\'style\'); s.textContent = css;',
      '    (document.head || document.documentElement).appendChild(s);',
      '  }',
      '  var titleRe = /^(百度热搜|热搜榜|实时热搜|百度热点)$/;',
      '  function sweep() {',
      "    var nodes = document.querySelectorAll('div,section,aside');",
      '    for (var i = 0; i < nodes.length; i++) {',
      '      var el = nodes[i];',
      "      if (el.getAttribute('data-sw-hide-hot') === '1') continue;",
      '      var r = el.getBoundingClientRect();',
      '      if (!r.width || !r.height || r.width > window.innerWidth * 0.75) continue;',
      '      var kids = el.querySelectorAll(\'*\');',
      '      for (var j = 0; j < kids.length; j++) {',
      '        var k = kids[j];',
      '        if (k.children.length) continue;',
      "        if (titleRe.test((k.textContent || '').trim())) {",
      "          el.setAttribute('data-sw-hide-hot', '1');",
      "          el.style.setProperty('display', 'none', 'important');",
      '          break;',
      '        }',
      '      }',
      '    }',
      '  }',
      '  var pending = false;',
      '  var ob = new MutationObserver(function () {',
      '    if (pending) return; pending = true;',
      '    setTimeout(function () { pending = false; sweep(); }, 100);',
      '  });',
      '  ob.observe(document.documentElement || document, { childList: true, subtree: true });',
      '  sweep();',
      '})();'
    ].join('\n')
  },

  /* ---- 以下模板移植自 TKScript（https://github.com/WindRunnerMax/TKScript），适配简网内置 GM 层 ---- */
  {
    id: 'tpl-tk-site-director',
    name: '跳转链接直达',
    nameEn: 'Direct link redirect',
    description: '跳过谷歌、知乎、CSDN、掘金、简书、QQ 邮箱的跳转确认页，直达目标网址（TKScript）。',
    descriptionEn: 'Skip redirect confirmation pages on Google, Zhihu, CSDN, Juejin, Jianshu and QQ Mail (TKScript).',
    source: `// ==UserScript==
// @name         跳转链接直达
// @namespace    simpleweb/templates/tkscript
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
    if (/^https?:\\/\\//i.test(url)) location.href = url;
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
  if (/link\\.zhihu|link\\.csdn/.test(href)) go(params.get('target'));
  else if (/link\\.juejin/.test(href)) go(params.get('target'));
  else if (/jianshu\\.com\\/go-wild/.test(href)) go(params.get('url'));
  else if (/mail\\.qq/.test(href)) go(params.get('gourl'));
})();`
  },
  {
    id: 'tpl-tk-water-mark',
    name: '移除页面水印',
    nameEn: 'Remove page watermark',
    description: '拦截常见动态水印节点与背景水印，隐藏水印层而不影响页面交互（TKScript）。',
    descriptionEn: 'Hide dynamic watermark overlays and background watermarks without breaking page interaction (TKScript).',
    source: `// ==UserScript==
// @name         移除页面水印
// @namespace    simpleweb/templates/tkscript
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
})();`
  },
  {
    id: 'tpl-tk-devtools',
    name: '移除 DevTools 拦截器',
    nameEn: 'Remove DevTools interceptor',
    description: '绕过网页的反调试死循环、定时器拦截与自动关闭窗口行为（TKScript）。',
    descriptionEn: 'Bypass anti-debugging loops, debugger timers and forced window.close (TKScript).',
    source: `// ==UserScript==
// @name         移除 DevTools 拦截器
// @namespace    simpleweb/templates/tkscript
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
      if (code.indexOf('debugger') !== -1 || code.indexOf('window.close') !== -1 || /\\.ondevtool/i.test(code)) {
        isHooked = true;
        return -1;
      }
    }
    return InitSetInterval.apply(null, [callback, ms].concat(rest));
  };
  unsafeWindow.close = function () { if (isHooked) return; return InitCloseWindow.apply(this, arguments); };
})();`
  },
  {
    id: 'tpl-tk-copy-currency',
    name: '文本选中复制（通用）',
    nameEn: 'Text copy unlock (universal)',
    description: '左侧滑出面板一键解除选中复制、右键与键盘限制，状态自动记忆（TKScript）。',
    descriptionEn: 'Slide-out panel to unlock text selection, copy, context menu and keyboard restrictions (TKScript).',
    source: `// ==UserScript==
// @name         文本选中复制（通用）
// @namespace    simpleweb/templates/tkscript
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
})();`
  },
  {
    id: 'tpl-tk-expansion',
    name: '自动展开阅读全文',
    nameEn: 'Auto expand full article',
    description: '自动点击 CSDN「展开阅读全文」与知乎「查看全部回答」（TKScript）。',
    descriptionEn: 'Automatically click "Read more" on CSDN and "View all answers" on Zhihu (TKScript).',
    source: `// ==UserScript==
// @name         自动展开阅读全文
// @namespace    simpleweb/templates/tkscript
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
})();`
  },
  {
    id: 'tpl-tk-iconfont-http',
    name: '阿里图标库 CDN 添加 HTTP 按钮',
    nameEn: 'Iconfont CDN HTTP button',
    description: '在阿里图标库项目页添加 HTTP 按钮，一键为 CDN 链接补全协议头（TKScript）。',
    descriptionEn: 'Add an HTTP button on Iconfont project pages to complete CDN URLs with a protocol (TKScript).',
    source: `// ==UserScript==
// @name         阿里图标库 CDN 添加 HTTP 按钮
// @namespace    simpleweb/templates/tkscript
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
      preTags[i].innerText = preTags[i].innerText.replace(/\\/\\/at\\.alicdn\\.com/g, 'https://at.alicdn.com');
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
})();`
  },
  {
    "id": "tpl-tk-copy-sites",
    "name": "文本选中复制（特定站点）",
    "nameEn": "Text copy unlock (site-specific)",
    "description": "适配百度文库、道客巴巴、腾讯文档、豆丁、知乎、语雀、力扣等站点的文本复制解锁（TKScript）。",
    "descriptionEn": "Site-specific text copy unlock for Baidu Wenku, Doc88, Tencent Docs, Zhihu, Yuque, LeetCode and more (TKScript).",
    "source": "// ==UserScript==\n// @name        文本选中复制（特定站点）\n// @description 解除网站不允许复制的限制，文本选中后点击复制按钮即可复制，主要用于 百度文库 道客巴巴 腾讯文档 豆丁网 无忧考网 学习啦 蓬勃范文 思否社区 力扣 知乎 语雀 等\n// @namespace   https://github.com/WindrunnerMax/TKScript\n// @version     6.2.10\n// @author      Czy\n// @match       *://wenku.baidu.com/view/*\n// @match       *://wenku.baidu.com/share/*\n// @match       *://wenku.baidu.com/link*\n// @match       *://wenku.baidu.com/aggs/*\n// @match       *://wenku.baidu.com/ndPureView/*\n// @match       *://www.51test.net/show/*\n// @match       *://www.xuexi.la/*\n// @match       *://www.xuexila.com/*\n// @match       *://www.cspengbo.com/*\n// @match       *://*.doc88.com/*\n// @match       *://segmentfault.com/*\n// @match       *://wk.baidu.com/view/*\n// @match       *://leetcode-cn.com/problems/*\n// @match       *://leetcode.cn/problems/*\n// @match       *://*.zhihu.com/*\n// @match       *://z.30edu.com.cn/*\n// @match       *://docs.qq.com/doc/*\n// @match       *://docs.qq.com/sheet/*\n// @match       *://docs.qq.com/slide/*\n// @match       *://boke112.com/post/*\n// @match       *://*.yuque.com/*\n// @match       *://www.commandlinux.com/*\n// @match       *://*.diyifanwen.com/*\n// @match       *://*.mbalib.com/*\n// @match       *://*.cnitpm.com/*\n// @match       *://bbs.mihoyo.com/ys/*\n// @match       *://*.ruiwen.com/*\n// @match       *://www.uemeds.cn/*\n// @match       *://www.oh100.com/*\n// @match       *://www.aiyuke.com/news/*\n// @match       *://www.fwsir.com/*\n// @match       *://www.wenxm.cn/*\n// @match       *://www.unjs.com/*\n// @match       *://www.ahsrst.cn/*\n// @match       *://*.yjbys.com/*\n// @match       *://*.qidian.com/*\n// @match       *://*.zongheng.com/*\n// @match       *://*.17k.com/*\n// @match       *://*.ciweimao.com/*\n// @match       *://book.qq.com/*\n// @match       *://*.360doc.com/content/*\n// @match       *://*.850500.com/news/*\n// @match       *://utaten.com/lyric/*\n// @match       *://*.jianbiaoku.com/*\n// @match       *://*.kt250.com/*\n// @match       *://www.kejudati.com/*\n// @match       *://*.xiaohongshu.com/discovery/*\n// @match       *://*.baibeike.com/*\n// @match       *://*.blog.csdn.net/*\n// @match       *://*.bilibili.com/read/*\n// @match       *://*.cnki.net/KXReader/*\n// @match       *://*.cnrencai.com/*\n// @match       *://*.kodiplayer.cn/*\n// @match       *://tongxiehui.net/*\n// @match       *://*.jianshu.com/p/*\n// @match       *://*.linovelib.com/novel/*\n// @match       *://*.wjx.cn/*\n// @match       *://*.wjx.top/*\n// @match       *://*.chazidian.com/*\n// @match       *://*.juejin.cn/post/*\n// @match       *://*.zgbk.com/ecph/*\n// @match       *://*.wenmi.com/article/*\n// @match       *://yuedu.baidu.com/*\n// @match       *://www.inrrp.com.cn/*\n// @match       *://fanyi.baidu.com/mtpe/*\n// @match       *://www.shubaoc.com/*\n// @match       *://blog.51cto.com/*\n// @match       *://www.ximalaya.com/*\n// @match       *://*.tianqi.com/*\n// @match       *://*.xiexiebang.com/*\n// @match       *://*.docin.com/*\n// @match       *://*.ddwk8.cn/*\n// @match       *://*.php.cn/*\n// @match       *://cooco.net.cn/*\n// @match       *://fanqienovel.com/*\n// @match       *://*.mobiletrain.org/*\n// @match       *://*.examcoo.com/*\n// @match       *://*.rrdynb.com/*\n// @match       *://*.fuwu7.com/*\n// @match       *://*.xiangqiqipu.com/*\n// @match       *://note.youdao.com/*\n// @match       *://*.163.com/*\n// @match       *://*.aipiaxi.com/*\n// @match       *://wenku.csdn.net/*\n// @match       *://www.kdocs.cn/*\n// @match       *://www.xiaoyuzhoufm.com/*\n// @match       *://*.mcmod.cn/*\n// @match       *://*.zsxq.com/\n// @match       *://*.volcengine.com/*\n// @match       *://*.lyrical-nonsense.com/*\n// @match       *://*.xueqiu.com/*\n// @match       *://*.php.cn/*\n// @match       *://*.51cto.com/*\n// @match       *://*.educoder.net/*\n// @supportURL  https://github.com/WindrunnerMax/TKScript/issues\n// @license     GPL License\n// @installURL  https://github.com/WindrunnerMax/TKScript\n// @run-at      document-start\n// @connect     res3.doc88.com\n// @grant       unsafeWindow\n// @grant       GM_xmlhttpRequest\n// ==/UserScript==\n(function () {\n    'use strict';\n\n    var css_248z$1 = \".__copy-button{align-items:center;background:#4c98f7;border-radius:3px;color:#fff;cursor:pointer;display:flex;font-size:13px;height:30px;justify-content:center;opacity:0;position:absolute;transition:opacity .3s;width:60px;z-index:-1000}\";\n\n    var css_248z = \"#select-tooltip,#sfModal,div[id^=reader-helper]{display:none!important}.modal-open{overflow:auto!important}._sf_adjust_body{padding-right:0!important}\";\n\n    const DOM_STAGE = {\n      START: \"document-start\",\n      END: \"document-end\"\n    };\n    const DOM_READY = \"DOMContentLoaded\";\n    const PAGE_LOADED = \"load\";\n    const MOUSE_UP = \"mouseup\";\n    const MOUSE_DOWN = \"mousedown\";\n    const MOUSE_MOVE = \"mousemove\";\n    const COPY = \"copy\";\n    const SELECT_START = \"selectstart\";\n    const CONTEXT_MENU = \"contextmenu\";\n    const KEY_DOWN = \"keydown\";\n\n    const opt = Object.prototype.toString;\n    function isString(value) {\n      return opt.call(value) === \"[object String]\";\n    }\n\n    const dom = {\n      query: function(selector) {\n        return document.querySelector(selector);\n      },\n      attr: function(selector, attr, value) {\n        const dom2 = document.querySelector(selector);\n        dom2 && dom2.setAttribute(attr, value);\n      },\n      append: function(selector, content) {\n        const container = document.createElement(\"div\");\n        if (isString(content)) {\n          container.innerHTML = content;\n        } else {\n          container.appendChild(content);\n        }\n        const targetDOM = document.querySelector(selector);\n        targetDOM && targetDOM.append(container);\n        return container;\n      },\n      remove: function(selector) {\n        const targetDOM = document.querySelector(selector);\n        targetDOM && targetDOM.remove();\n      }\n    };\n\n    const initBaseEvent = (websiteConfig) => {\n      window.addEventListener(DOM_READY, () => {\n        if (websiteConfig.initCopyEvent) {\n          document.oncopy = (e) => e.stopPropagation();\n          document.body.oncopy = (e) => e.stopPropagation();\n          document.addEventListener(COPY, (e) => e.stopPropagation());\n          document.body.addEventListener(COPY, (e) => e.stopPropagation());\n        }\n      });\n    };\n    const initBaseStyle = () => {\n      window.addEventListener(DOM_READY, () => {\n        dom.append(\"head\", `<style>${css_248z$1}</style>`);\n        dom.append(\"head\", `<style>${css_248z}</style>`);\n      });\n    };\n\n    /*!\n     * 外部引用 static.doc88.com 声明\n     * 此部分是在处理 doc88.com 才会加载的资源文件，此资源文件由该网站加载时提供\n     */\n    let path = \"\";\n    const website$u = {\n      regexp: /.*doc88\\.com\\/.+/,\n      init: () => {\n        dom.append(\n          \"body\",\n          `<style id=\"copy-element-hide\">#left-menu{display: none !important;}</style>`\n        );\n        GM_xmlhttpRequest({\n          method: \"GET\",\n          url: \"https://res3.doc88.com/resources/js/modules/main-v2.min.js?v=3.55\",\n          onload: function(response) {\n            const result = /\\(\"#cp_textarea\"\\).val\\(([\\S]*?)\\);/.exec(response.responseText);\n            if (result)\n              path = result[1];\n          }\n        });\n        window.addEventListener(\"load\", () => {\n          const cpFn = unsafeWindow.copyText.toString();\n          const fnResult = /<textarea[\\s\\S]*?>'\\+([\\S]*?)\\+\"<\\/textarea>/.exec(cpFn);\n          if (fnResult)\n            path = fnResult[1];\n        });\n      },\n      getSelectedText: () => {\n        let select = unsafeWindow;\n        path.split(\".\").forEach((v) => {\n          select = select[v];\n        });\n        if (!select) {\n          unsafeWindow.Config.vip = 1;\n          unsafeWindow.Config.logined = 1;\n          dom.remove(\"#copy-element-hide\");\n        }\n        return select;\n      }\n    };\n\n    const website$t = {\n      regexp: /.*segmentfault\\.com\\/.+/,\n      init: function() {\n        const body = dom.query(\"body\");\n        if (body) {\n          body.classList.add(\"_sf_adjust_body\");\n          body.onclick = () => {\n            body.style.paddingRight = \"0\";\n          };\n        }\n      }\n    };\n\n    const TEXT_PLAIN = \"text/plain\";\n    const TEXT_HTML = \"text/html\";\n    const execCopyCommand = (data) => {\n      const textarea = document.createElement(\"textarea\");\n      const handler = (event) => {\n        event.preventDefault();\n        event.stopImmediatePropagation();\n        for (const [key, value] of Object.entries(data)) {\n          event.clipboardData && event.clipboardData.setData(key, value);\n        }\n      };\n      textarea.addEventListener(COPY, handler, true);\n      textarea.style.position = \"fixed\";\n      textarea.style.left = \"-999999999px\";\n      textarea.style.top = \"-999999999px\";\n      textarea.value = data[TEXT_PLAIN] || \" \";\n      document.body.appendChild(textarea);\n      textarea.select();\n      document.execCommand(\"copy\");\n      textarea.removeEventListener(COPY, handler);\n      document.body.removeChild(textarea);\n    };\n    const isEmptyContent = (data) => {\n      if (!data)\n        return true;\n      return isString(data) ? !data : !data[TEXT_PLAIN];\n    };\n    const copy = (data) => {\n      const params = isString(data) ? { [TEXT_PLAIN]: data } : data;\n      const plainText = params[TEXT_PLAIN];\n      if (!plainText)\n        return false;\n      if (navigator.clipboard && window.ClipboardItem) {\n        const dataItems = {};\n        for (const [key, value] of Object.entries(params)) {\n          const blob = new Blob([value], { type: key });\n          dataItems[key] = blob;\n        }\n        navigator.clipboard.write([new ClipboardItem(dataItems)]).catch(() => {\n          execCopyCommand(params);\n        });\n      } else {\n        execCopyCommand(params);\n      }\n      return true;\n    };\n\n    class Instance {\n      constructor() {\n        this.id = \"__copy\";\n        this.className = \"__copy-button\";\n        this.isReadyToHidden = false;\n        this.dom = null;\n        this.enable = () => {\n          const dom = this.getInstance();\n          dom.style.display = \"flex\";\n        };\n        this.disable = () => {\n          const dom = this.getInstance();\n          dom.style.display = \"none\";\n        };\n        this.destroy = () => {\n          const el = this.getInstance();\n          el.remove();\n          this.dom = null;\n        };\n        this.init = (name) => {\n          const container = document.createElement(\"div\");\n          container.id = this.id;\n          container.className = this.className;\n          container.innerText = name || \"复制\";\n          container.addEventListener(\"mouseup\", (e) => e.stopPropagation(), true);\n          container.addEventListener(\"mousedown\", (e) => e.stopPropagation(), true);\n          this.dom = container;\n          document.body.appendChild(this.dom);\n        };\n        this.getInstance = () => {\n          if (this.dom === null) {\n            this.init();\n          }\n          return this.dom;\n        };\n        this.show = (event) => {\n          if (this.isReadyToHidden)\n            return void 0;\n          const dom = this.getInstance();\n          dom.style.left = `${event.pageX + 30}px`;\n          dom.style.top = `${event.pageY}px`;\n          dom.style.opacity = \"1\";\n          dom.style.zIndex = \"1000\";\n        };\n        this.hide = (keep = 350) => {\n          const dom = this.getInstance();\n          dom.style.opacity = \"0\";\n          if (keep) {\n            this.isReadyToHidden = true;\n            setTimeout(() => {\n              dom.style.zIndex = \"-10000\";\n              this.isReadyToHidden = false;\n            }, keep);\n          }\n        };\n        this.onCopy = (content, event) => {\n          const dom = this.getInstance();\n          this.show(event);\n          dom.onclick = () => {\n            copy(content);\n            this.hide();\n          };\n        };\n      }\n    }\n    const instance = new Instance();\n\n    const stopNativePropagation = (event2) => {\n      event2.stopPropagation();\n    };\n    const event = {\n      hideButton: () => {\n        instance.disable();\n      },\n      showButton: () => {\n        instance.enable();\n      },\n      removeAttributes: (selector, attr = []) => {\n        const dom = isString(selector) ? document.querySelector(selector) : selector;\n        dom && attr.forEach((item) => dom.removeAttribute(item));\n      },\n      enableUserSelectByCSS: () => {\n        const css = \"*{user-select: auto !important;-webkit-user-select: auto !important;}\";\n        const style = document.createElement(\"style\");\n        style.innerText = css;\n        const head = document.getElementsByTagName(\"head\")[0];\n        if (head) {\n          head.appendChild(style);\n        } else {\n          window.addEventListener(\n            PAGE_LOADED,\n            () => document.getElementsByTagName(\"head\")[0].appendChild(style)\n          );\n        }\n      },\n      enableOnSelectStart: (selector) => {\n        const dom = document.querySelector(selector);\n        dom && dom.addEventListener(SELECT_START, stopNativePropagation);\n      },\n      enableOnContextMenu: (selector) => {\n        const dom = document.querySelector(selector);\n        dom && dom.addEventListener(CONTEXT_MENU, stopNativePropagation);\n      },\n      enableOnCopy: (selector) => {\n        const dom = document.querySelector(selector);\n        dom && dom.addEventListener(COPY, stopNativePropagation);\n      },\n      enableOnKeyDown: (selector) => {\n        const dom = document.querySelector(selector);\n        dom && dom.addEventListener(KEY_DOWN, (e) => {\n          if (e.key === \"c\" && e.ctrlKey)\n            return e.stopPropagation();\n        });\n      },\n      enableOnSelectStartByCapture: () => {\n        window.addEventListener(SELECT_START, stopNativePropagation, true);\n        document.addEventListener(SELECT_START, stopNativePropagation, true);\n      },\n      enableOnContextMenuByCapture: () => {\n        window.addEventListener(CONTEXT_MENU, stopNativePropagation, true);\n        document.addEventListener(CONTEXT_MENU, stopNativePropagation, true);\n      },\n      enableOnCopyByCapture: () => {\n        window.addEventListener(COPY, stopNativePropagation, true);\n        document.addEventListener(COPY, stopNativePropagation, true);\n      },\n      enableOnKeyDownByCapture: () => {\n        document.addEventListener(\n          KEY_DOWN,\n          (e) => e.ctrlKey && e.key.toLocaleUpperCase() === \"C\" && e.stopPropagation(),\n          true\n        );\n      }\n    };\n\n    const website$s = {\n      regexp: /.*wk\\.baidu\\.com\\/view\\/.+/,\n      init: function() {\n        event.hideButton();\n        event.enableOnSelectStartByCapture();\n        window.onload = () => {\n          dom.attr(\".sf-edu-wenku-vw-container\", \"style\", \"\");\n        };\n      }\n    };\n\n    const website$r = {\n      regexp: /.*zhihu\\.com\\/.*/,\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnCopyByCapture();\n        if (location.hostname === \"zhuanlan.zhihu.com\") {\n          const removeFocalPointModal = (mutationsList) => {\n            for (const mutation of mutationsList) {\n              const addedNodes = mutation.addedNodes;\n              for (let i = 0; i < addedNodes.length; i++) {\n                const target = addedNodes[i];\n                if (target.nodeType != 1)\n                  return void 0;\n                if (target instanceof HTMLDivElement && target.querySelector(\"[data-focus-scope-start]\")) {\n                  const element = target.querySelector(\"[data-focus-scope-start]\");\n                  element && element.parentElement && element.parentElement.textContent && element.parentElement.textContent.indexOf(\"立即登录/注册\") > -1 && element.parentElement.parentElement && element.parentElement.parentElement.removeChild(element.parentElement);\n                }\n              }\n            }\n          };\n          const observer = new MutationObserver(removeFocalPointModal);\n          observer.observe(document, { childList: true, subtree: true });\n        }\n      }\n    };\n\n    const website$q = {\n      regexp: /.*30edu\\.com\\.cn\\/.+/,\n      init: function() {\n        window.onload = () => {\n          var _a;\n          const iframes = document.getElementsByTagName(\"iframe\");\n          if (iframes.length === 2) {\n            const body = (_a = iframes[1].contentWindow) == null ? void 0 : _a.document.querySelector(\"body\");\n            body && event.removeAttributes(body, [\"oncopy\", \"oncontextmenu\", \"onselectstart\"]);\n          }\n        };\n      }\n    };\n\n    const website$p = {\n      regexp: /.*docs\\.qq\\.com\\/(doc)|(sheet)\\/.+/,\n      config: {\n        initCopyEvent: false,\n        captureInstance: true,\n        delay: 100\n      },\n      init: function() {\n        window.onload = () => {\n          instance.disable();\n        };\n      },\n      getSelectedText: function() {\n        var _a;\n        if (unsafeWindow.pad && unsafeWindow.pad.editor && !unsafeWindow.pad.editor.isCopyable()) {\n          instance.enable();\n          const editor = unsafeWindow.pad.editor;\n          if (editor.getCopyContent) {\n            const content = editor.getCopyContent() || {};\n            const plainText = content.plain || \"\";\n            const htmlText = content.html || \"\";\n            return {\n              [TEXT_PLAIN]: plainText,\n              [TEXT_HTML]: htmlText\n            };\n          } else {\n            editor._docEnv.copyable = true;\n            editor.clipboardManager.copy();\n            const plainText = editor.clipboardManager.customClipboard.plain || \"\";\n            const htmlText = editor.clipboardManager.customClipboard.html || \"\";\n            editor._docEnv.copyable = false;\n            return {\n              [TEXT_PLAIN]: plainText,\n              [TEXT_HTML]: htmlText\n            };\n          }\n        }\n        const sheetStatus = unsafeWindow.SpreadsheetApp ? unsafeWindow.SpreadsheetApp.permissions ? unsafeWindow.SpreadsheetApp.permissions.sheetStatus : unsafeWindow.SpreadsheetApp.sheetStatus : null;\n        if (sheetStatus && sheetStatus.canCopy === false && sheetStatus.canEdit && sheetStatus.canEdit() === false) {\n          instance.enable();\n          const SpreadsheetApp = unsafeWindow.SpreadsheetApp;\n          const [selection] = SpreadsheetApp.view.getSelectionRanges();\n          if (selection) {\n            const text = [];\n            const { startColIndex, startRowIndex, endColIndex, endRowIndex } = selection;\n            for (let i = startRowIndex; i <= endRowIndex; i++) {\n              for (let k = startColIndex; k <= endColIndex; k++) {\n                const cell = SpreadsheetApp.workbook.activeSheet.getCellDataAtPosition(i, k);\n                if (!cell)\n                  continue;\n                text.push(\" \", ((_a = cell.formattedValue) == null ? void 0 : _a.value) || cell.value || \"\");\n              }\n              i !== endRowIndex && text.push(\"\\n\");\n            }\n            const str = text.join(\"\");\n            return /^\\s*$/.test(str) ? \"\" : str;\n          }\n        }\n        return \"\";\n      }\n    };\n\n    const website$o = {\n      regexp: /.*docs\\.qq\\.com\\/slide\\/.+/,\n      config: {\n        initCopyEvent: false,\n        captureInstance: true,\n        runAt: \"document-start\"\n      },\n      init: function() {\n        let webpackJsonp = unsafeWindow.webpackJsonp;\n        Object.defineProperty(unsafeWindow, \"webpackJsonp\", {\n          get() {\n            return webpackJsonp;\n          },\n          set(newValue) {\n            if (newValue.push.__HOOKED__) {\n              return;\n            }\n            webpackJsonp = newValue;\n            const originPush = webpackJsonp.push;\n            function push(...args) {\n              const [, mods] = args[0];\n              for (const [key, fn] of Object.entries(mods)) {\n                const stringifyFn = String(fn);\n                if (/this\\.shouldResponseCopy\\(/.test(stringifyFn)) {\n                  const next = stringifyFn.replace(/this\\.shouldResponseCopy\\(/g, \"(() => true)(\");\n                  mods[key] = new Function(`return (${next})`)();\n                }\n              }\n              return originPush.call(this, ...args);\n            }\n            push.__HOOKED__ = 1;\n            webpackJsonp.push = push;\n          }\n        });\n        window.onload = () => {\n          instance.disable();\n        };\n      }\n    };\n\n    const website$n = {\n      regexp: new RegExp(\".+://boke112.com/post/.+\"),\n      init: function() {\n        event.enableOnCopyByCapture();\n        const template = `\n            <style>\n                :not(input):not(textarea)::selection {\n                    background-color: #2440B3 !important;\n                    color: #fff !important;\n                }\n\n                :not(input):not(textarea)::-moz-selection {\n                    background-color: #2440B3 !important;\n                    color: #fff !important;\n                }\n            </style>\n        `;\n        dom.append(\"head\", template);\n      }\n    };\n\n    const website$m = {\n      regexp: /diyifanwen/,\n      init: function() {\n        event.hideButton();\n        event.enableOnCopyByCapture();\n        event.enableOnKeyDownByCapture();\n      }\n    };\n\n    const website$l = {\n      regexp: /mbalib/,\n      init: function() {\n        window.onload = () => {\n          event.removeAttributes(\"fullScreenContainer\", [\"oncopy\", \"oncontextmenu\", \"onselectstart\"]);\n        };\n      }\n    };\n\n    const website$k = {\n      regexp: /cnitpm/,\n      init: function() {\n        event.hideButton();\n        window.onload = () => {\n          event.removeAttributes(\"body\", [\"oncopy\", \"oncontextmenu\", \"onselectstart\"]);\n        };\n      }\n    };\n\n    const website$j = {\n      regexp: new RegExp(\".+bbs.mihoyo.com/.+\"),\n      init: function() {\n        event.hideButton();\n        event.enableOnCopyByCapture();\n        event.enableOnSelectStartByCapture();\n        event.enableUserSelectByCSS();\n      }\n    };\n\n    const website$i = {\n      regexp: new RegExp(\".+www.uemeds.cn/.+\"),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n      }\n    };\n\n    const website$h = {\n      regexp: new RegExp(\".+aiyuke.com/news/.+\"),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n      }\n    };\n\n    const website$g = {\n      regexp: new RegExp(\"qidian\"),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnCopy(\".main-read-container\");\n        event.enableOnContextMenu(\".main-read-container\");\n      }\n    };\n\n    const website$f = {\n      regexp: new RegExp(\"zongheng\"),\n      init: function() {\n        event.removeAttributes(\".reader_box\", [\"style\", \"unselectable\", \"onselectstart\"]);\n        event.removeAttributes(\".reader_main\", [\"style\", \"unselectable\", \"onselectstart\"]);\n        event.hideButton();\n        event.enableOnKeyDown(\"body\");\n        event.enableUserSelectByCSS();\n        event.enableOnCopy(\".content\");\n        event.enableOnContextMenu(\"body\");\n        event.enableOnSelectStart(\".content\");\n      }\n    };\n\n    const website$e = {\n      regexp: new RegExp(\"17k\"),\n      init: () => {\n        event.hideButton();\n        event.enableOnCopy(\".readAreaBox .p\");\n      }\n    };\n\n    const website$d = {\n      regexp: new RegExp(\"ciweimao\"),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnCopy(\"#J_BookCnt\");\n        event.enableOnContextMenu(\"body\");\n        event.enableOnSelectStart(\"#J_BookCnt\");\n      }\n    };\n\n    const website$c = {\n      regexp: new RegExp(\"book\\\\.qq\"),\n      init: function() {\n        event.hideButton();\n        event.enableOnCopy(\"body\");\n        event.enableUserSelectByCSS();\n        event.enableOnContextMenu(\"body\");\n        event.enableOnSelectStart(\"body\");\n      }\n    };\n\n    const website$b = {\n      regexp: new RegExp(\"utaten\"),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnSelectStartByCapture();\n      }\n    };\n\n    let preSelectedText = \"\";\n    let curSelectedText = \"\";\n    const website$a = {\n      config: {\n        runAt: \"document-start\"\n      },\n      regexp: new RegExp(\"wenku.baidu.com/(view|link|aggs).*\"),\n      init: function() {\n        dom.append(\"head\", `<style>@media print { body{ display:block; } }</style>`);\n        let canvasDataGroup = [];\n        const originObject = {\n          context2DPrototype: unsafeWindow.document.createElement(\"canvas\").getContext(\"2d\").__proto__\n        };\n        document.createElement = new Proxy(document.createElement, {\n          apply: function(target, thisArg, argumentsList) {\n            const element = Reflect.apply(target, thisArg, argumentsList);\n            if (argumentsList[0] === \"canvas\") {\n              const tmpData = {\n                canvas: element,\n                data: []\n              };\n              element.getContext(\"2d\").fillText = function(...args) {\n                tmpData.data.push(args);\n                originObject.context2DPrototype.fillText.apply(this, args);\n              };\n              canvasDataGroup.push(tmpData);\n            }\n            return element;\n          }\n        });\n        let pageData = {};\n        Object.defineProperty(unsafeWindow, \"pageData\", {\n          set: (v) => pageData = v,\n          get: function() {\n            if (!pageData.vipInfo)\n              return pageData.vipInfo = {};\n            pageData.vipInfo.global_svip_status = 1;\n            pageData.vipInfo.global_vip_status = 1;\n            pageData.vipInfo.isVip = 1;\n            pageData.vipInfo.isWenkuVip = 1;\n            return pageData;\n          }\n        });\n        const templateCSS = [\n          \"<style id='copy-template-css'>\",\n          \"body{overflow: hidden !important}\",\n          \"#copy-template-html{position: fixed; top: 0; right: 0; bottom: 0; left: 0; display: flex; align-items: center; justify-content: center;z-index: 999999; background: rgba(0,0,0,0.5);}\",\n          \"#copy-template-html > .template-container{height: 80%; width: 80%; background: #fff; }\",\n          \".template-container > .title-container{display: flex; align-items: center; justify-content: space-between;padding: 10px;border-bottom: 1px solid #eee;}\",\n          \"#copy-template-text{height: 100%; width: 100%;position: relative; overflow: auto;background: #fff;}\",\n          \"#copy-template-html #template-close{cursor: pointer;}\",\n          \"</style>\"\n        ].join(\"\");\n        const render = () => {\n          canvasDataGroup = canvasDataGroup.filter((item) => item.canvas.id);\n          const templateText = canvasDataGroup.map((canvasData, index) => {\n            const computedTop = index * Number(canvasData.canvas.clientHeight);\n            const textItem = canvasData.data.map(\n              (item) => `<div style=\"position: absolute; left: ${item[1]}px; top: ${item[2] + computedTop}px\">${item[0]}</div>`\n            );\n            return textItem.join(\"\");\n          });\n          const templateHTML = [\n            \"<div id='copy-template-html'>\",\n            \"<div class='template-container'>\",\n            \"<div class='title-container'>\",\n            \"<div>请自行复制</div>\",\n            \"<div id='template-close'>关闭</div>\",\n            \"</div>\",\n            \"<div id='copy-template-text'>\",\n            templateText.join(\"\"),\n            \"</div>\",\n            \"</div>\",\n            \"</div>\"\n          ].join(\"\");\n          dom.append(\"body\", templateHTML);\n          dom.append(\"body\", templateCSS);\n          const closeButton = document.querySelector(\"#copy-template-html #template-close\");\n          const close = () => {\n            dom.remove(\"#copy-template-html\");\n            dom.remove(\"#copy-template-css\");\n            closeButton && closeButton.removeEventListener(\"click\", close);\n          };\n          closeButton && closeButton.addEventListener(\"click\", close);\n        };\n        document.addEventListener(\"DOMContentLoaded\", () => {\n          dom.append(\n            \"head\",\n            `<style>#copy-btn-wk{padding: 10px; background: rgba(0,0,0,0.5);position: fixed; left:0; top: 40%;cursor: pointer;color: #fff; z-index: 99999;}</style>`\n          );\n          dom.append(\"body\", \"<div id='copy-btn-wk'>复制</div>\");\n          const btn = dom.query(\"#copy-btn-wk\");\n          btn && (btn.onclick = render);\n        });\n      },\n      getSelectedText: () => {\n        if (window.getSelection && (window.getSelection() || \"\").toString()) {\n          return (window.getSelection() || \"\").toString();\n        }\n        try {\n          const elements = unsafeWindow.document.querySelectorAll(\"#app > div\");\n          for (const item of elements) {\n            const vue = item.__vue__;\n            if (vue) {\n              const text = vue.$store.getters[\"readerPlugin/selectedTextTrim\"];\n              text && (curSelectedText = text);\n              break;\n            }\n          }\n        } catch (error) {\n          console.warn(\"GET TEXT FAIL\", error);\n        }\n        if (!curSelectedText) {\n          const result = /查看全部包含“([\\s\\S]*?)”的文档/.exec(document.body.innerHTML);\n          result && result[1] && (curSelectedText = result[1]);\n        }\n        if (curSelectedText && preSelectedText !== curSelectedText) {\n          preSelectedText = curSelectedText;\n          return curSelectedText;\n        }\n        return \"\";\n      }\n    };\n\n    const website$9 = {\n      regexp: new RegExp(\"xiaohongshu\"),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnKeyDownByCapture();\n      }\n    };\n\n    const website$8 = {\n      regexp: new RegExp(\"leetcode\"),\n      init: function() {\n        event.hideButton();\n        window.addEventListener(PAGE_LOADED, () => {\n          event.enableOnCopy(\"#lc-home\");\n          event.enableOnCopy(\"[data-layout-path='/ts0/t1']\");\n        });\n      }\n    };\n\n    const website$7 = {\n      regexp: /csdn/,\n      init: function() {\n        event.hideButton();\n        event.enableOnCopyByCapture();\n        event.enableUserSelectByCSS();\n      }\n    };\n\n    const website$6 = {\n      regexp: new RegExp(\"bilibili\"),\n      init: function() {\n        event.hideButton();\n        event.enableOnCopyByCapture();\n      }\n    };\n\n    const website$5 = {\n      regexp: new RegExp(\"cnki\"),\n      init: function() {\n        event.hideButton();\n        event.enableOnContextMenuByCapture();\n        event.enableOnKeyDownByCapture();\n        event.enableOnCopyByCapture();\n      }\n    };\n\n    const website$4 = {\n      regexp: new RegExp(\"docin.com/.*\"),\n      config: {\n        initCopyEvent: false,\n        captureInstance: true,\n        delay: 100\n      },\n      init: function() {\n        window.addEventListener(PAGE_LOADED, () => {\n          var _a;\n          return (_a = dom.query(\"#j_select\")) == null ? void 0 : _a.click();\n        });\n        dom.append(\"head\", \"<style>#reader-copy-el{display: none;}</style>\");\n      },\n      getSelectedText: function() {\n        if (unsafeWindow.docinReader && unsafeWindow.docinReader.st) {\n          return unsafeWindow.docinReader.st;\n        }\n        return \"\";\n      }\n    };\n\n    const website$3 = {\n      config: {\n        initCopyEvent: false\n      },\n      regexp: /note\\.youdao\\.com\\/newEditorV1\\/bulb\\.html.*/,\n      init: function() {\n        event.hideButton();\n        if (window.parent && window.parent.location.href.indexOf(\"ynoteshare\") > -1) {\n          event.enableUserSelectByCSS();\n          document.addEventListener(MOUSE_DOWN, stopNativePropagation, true);\n          document.addEventListener(MOUSE_MOVE, stopNativePropagation, true);\n        }\n      }\n    };\n\n    const website$2 = {\n      regexp: new RegExp(\n        [\n          \"commandlinux\",\n          \"cnki\",\n          \"ruiwen\",\n          \"oh100\",\n          \"fwsir\",\n          \"wenxm\",\n          \"unjs\",\n          \"ahsrst\",\n          \"yjbys\",\n          \"360doc\",\n          \"850500\",\n          \"jianbiaoku\",\n          \"kt250\",\n          \"kejudati\",\n          \"baibeike\",\n          \"yuque\",\n          \"cnrencai\",\n          \"kodiplayer\",\n          \"tongxiehui\",\n          \"ndPureView\",\n          \"jianshu\",\n          \"linovelib\",\n          \"chazidian\",\n          \"juejin\",\n          \"zgbk\",\n          \"wenmi\",\n          \"yuedu\\\\.baidu\",\n          \"inrrp\",\n          \"shubaoc\",\n          \"51cto\",\n          \"ximalaya\",\n          \"xiexiebang\",\n          \"ddwk8\",\n          \"php\\\\.cn\",\n          \"fanqienovel\\\\.com/reader\",\n          \"cooco\\\\.net\\\\.cn\",\n          \"mobiletrain\",\n          \"xiangqiqipu\",\n          \"m\\\\.163\\\\.com\",\n          \"aipiaxi\",\n          \"wenku\\\\.csdn\\\\.net\",\n          \"xiaoyuzhoufm\\\\.com\",\n          \"mcmod\\\\.cn\",\n          \"zsxq\\\\.com\",\n          \"volcengine\\\\.com\",\n          \"lyrical-nonsense\\\\.com\",\n          \"xueqiu\\\\.com\",\n          \"php\\\\.cn\",\n          \"51cto\\\\.com\",\n          \"educoder\\\\.net\"\n        ].join(\"|\")\n      ),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnCopyByCapture();\n      }\n    };\n\n    const website$1 = {\n      regexp: new RegExp([\"wjx\", \"fanyi\\\\.baidu\", \"tianqi\", \"rrdynb\", \"fuwu7\"].join(\"|\")),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnCopyByCapture();\n        event.enableOnKeyDownByCapture();\n        event.enableOnSelectStartByCapture();\n        event.enableOnContextMenuByCapture();\n      }\n    };\n\n    const website = {\n      config: {\n        runAt: DOM_STAGE.START\n      },\n      regexp: new RegExp([\"examcoo\"].join(\"|\")),\n      init: function() {\n        event.hideButton();\n        event.enableUserSelectByCSS();\n        event.enableOnCopyByCapture();\n        event.enableOnKeyDownByCapture();\n        event.enableOnSelectStartByCapture();\n        event.enableOnContextMenuByCapture();\n      }\n    };\n\n    const kdoc = {\n      config: {\n        runAt: DOM_STAGE.START\n      },\n      regexp: new RegExp(\"kdocs\"),\n      init: function() {\n        const patch = () => {\n          unsafeWindow.APP && (unsafeWindow.APP.canCopy = () => true);\n        };\n        if (unsafeWindow.APP) {\n          patch();\n        } else {\n          let APP = void 0;\n          Object.defineProperty(unsafeWindow, \"APP\", {\n            configurable: false,\n            set: (value) => {\n              APP = value;\n              value && patch();\n            },\n            get: () => APP\n          });\n        }\n      }\n    };\n\n    const websites = [\n      website$t,\n      website$s,\n      website$r,\n      website$q,\n      website$o,\n      website$p,\n      website$n,\n      website$m,\n      website$l,\n      website$k,\n      website$j,\n      website$i,\n      website$h,\n      website$g,\n      website$f,\n      website$e,\n      website$d,\n      website$c,\n      website$b,\n      website$a,\n      website$9,\n      website$u,\n      website$8,\n      website$7,\n      website$6,\n      website$5,\n      website$4,\n      website$3,\n      kdoc,\n      website$2,\n      website$1,\n      website\n    ];\n\n    let siteGetSelectedText = null;\n    const initWebsite = () => {\n      let websiteConfig = {\n        initCopyEvent: true,\n        runAt: DOM_STAGE.END,\n        captureInstance: false,\n        delay: 0\n      };\n      const mather = (regex, website) => {\n        if (regex.test(window.location.href)) {\n          if (website.config) {\n            websiteConfig = Object.assign(websiteConfig, website.config);\n          }\n          if (websiteConfig.runAt === DOM_STAGE.END) {\n            window.addEventListener(DOM_READY, () => website.init());\n          } else {\n            website.init();\n          }\n          if (website.getSelectedText) {\n            siteGetSelectedText = website.getSelectedText;\n          }\n          return true;\n        }\n        return false;\n      };\n      websites.some((website) => mather(website.regexp, website));\n      return websiteConfig;\n    };\n    const getSelectedText = () => {\n      if (siteGetSelectedText)\n        return siteGetSelectedText();\n      if (window.getSelection)\n        return (window.getSelection() || \"\").toString();\n      if (document.getSelection)\n        return (document.getSelection() || \"\").toString();\n      if (document.selection)\n        return document.selection.createRange().text;\n      return \"\";\n    };\n\n    (function() {\n      const websiteConfig = initWebsite();\n      initBaseEvent(websiteConfig);\n      initBaseStyle();\n      window.addEventListener(\n        MOUSE_UP,\n        (e) => {\n          const handler = () => {\n            const content = getSelectedText();\n            if (isEmptyContent(content)) {\n              instance.hide();\n              return void 0;\n            }\n            instance.onCopy(content, e);\n          };\n          websiteConfig.delay ? setTimeout(handler, websiteConfig.delay) : handler();\n        },\n        websiteConfig.captureInstance\n      );\n    })();\n\n}());\n"
  },
  {
    "id": "tpl-tk-captcha",
    "name": "强智教务验证码识别",
    "nameEn": "Qiangzhi captcha solver",
    "description": "自动识别强智教务系统验证码（需按学校域名调整 @match，TKScript）。",
    "descriptionEn": "Auto-solve Qiangzhi academic system captcha (adjust @match for your school domain, TKScript).",
    "source": "// ==UserScript==\r\n// @name         强智教务验证码识别\r\n// @namespace    https://github.com/WindrunnerMax/TKScript\r\n// @version      1.1.1\r\n// @description  try to take over the world!\r\n// @author       Czy\r\n// @match        *://jwgl.sdust.edu.cn/*\r\n// @grant        none\r\n// ==/UserScript==\r\n\r\n/**\r\n * 配置账号密码信息(选填)\r\n */\r\nconst username = \"\"; //账号\r\nconst password = \"\"; //密码\r\nconst autologin = false; //自动登录\r\n\r\nconst height = 22;\r\nconst width = 62;\r\nconst rgbThres = 150;\r\nconst charMap = {\r\n  1: \"111100111110000111110000111111100111111100111111100111111100111111100111111100111111100111110000001110000001\",\r\n  2: \"100000111000000011111111001111111001111111001111110011111000111110011111100111111001111111000000001000000001\",\r\n  3: \"100000111000000011111110001111111001111110011110000111110000011111110001111111001111110001100000011100000111\",\r\n  b: \"001111111001111111001111111001000011000000001000111000001111100001111100001111100000111000000000001001000011\",\r\n  c: \"111111111111111111111111111110000011100000011000111111001111111001111111001111111000111111100000011110000011\",\r\n  m: \"111111111111111111111111111001000011000000000000111000001111001001111001001111001001111001001111001001111001\",\r\n  n: \"111111111111111111111111111001100001001000000000011100000111100001111100001111100001111100001111100001111100\",\r\n  v: \"111111111111111111111111111111111011001110011001110011001110011100100111100100111100100111110001111110001111\",\r\n  x: \"111111111111111111111111111001110011001110011100100111110001111110001111110001111100100111001110011001110011\",\r\n  z: \"111111111111111111111111111000000011000000011111100111111001111110011111100111111001111111000000011000000011\",\r\n};\r\n\r\nfunction binaryImage(ctx) {\r\n  const imageData = ctx.getImageData(0, 0, width, height).data;\r\n  const imgArr = [];\r\n  for (let x = 0; x < width; ++x) {\r\n    for (let y = 0; y < height; ++y) {\r\n      if (!imgArr[y]) imgArr[y] = [];\r\n      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {\r\n        imgArr[y][x] = 1;\r\n        continue;\r\n      }\r\n      const i = (y * width + x) * 4;\r\n      if (imageData[i] < rgbThres && imageData[i + 1] < rgbThres && imageData[i + 2] < rgbThres) {\r\n        imgArr[y][x] = 0;\r\n      } else {\r\n        imgArr[y][x] = 1;\r\n      }\r\n    }\r\n  }\r\n  return imgArr;\r\n}\r\n\r\nfunction removeByLine(imgArr) {\r\n  const xCount = imgArr[0].length;\r\n  const yCount = imgArr.length;\r\n  for (let i = 1; i < yCount - 1; ++i) {\r\n    for (let k = 1; k < xCount - 1; ++k) {\r\n      if (imgArr[i][k] === 0) {\r\n        const countOne = imgArr[i][k - 1] + imgArr[i][k + 1] + imgArr[i - 1][k] + imgArr[i + 1][k];\r\n        if (countOne > 2) imgArr[i][k] = 1;\r\n      }\r\n    }\r\n  }\r\n  return imgArr;\r\n}\r\n\r\nfunction cutImg(imgArr, arrX, arrY, n) {\r\n  const imgArrArr = [];\r\n  for (let i = 0; i < n; ++i) {\r\n    const unitImg = [];\r\n    for (let j = arrY[i][0]; j < arrY[i][1]; ++j) {\r\n      if (!unitImg[j]) unitImg[j - arrY[i][0]] = [];\r\n      for (let k = arrX[i][0]; k < arrX[i][1]; ++k) {\r\n        unitImg[j - arrY[i][0]][k - arrX[i][0]] = imgArr[j][k];\r\n      }\r\n    }\r\n    imgArrArr.push(unitImg);\r\n  }\r\n  return imgArrArr;\r\n}\r\n\r\nfunction getString(imgArr) {\r\n  let s = \"\";\r\n  imgArr.forEach(vx => {\r\n    vx.forEach(vy => {\r\n      s += vy;\r\n    });\r\n  });\r\n  return s;\r\n}\r\n\r\nfunction comparedText(s1, s2) {\r\n  let percent = 0;\r\n  const n = s1.length;\r\n  for (let i = 0; i < n; ++i) s1[i] === s2[i] ? ++percent : \"\";\r\n  return percent;\r\n}\r\n\r\nfunction matchCode(imgArrArr) {\r\n  let record = \"\";\r\n  imgArrArr.forEach(imgArr => {\r\n    let maxMatch = 0;\r\n    let tempRecord = \"\";\r\n    for (const char in charMap) {\r\n      const percent = comparedText(getString(imgArr), charMap[char]);\r\n      if (percent > maxMatch) {\r\n        maxMatch = percent;\r\n        tempRecord = char;\r\n      }\r\n    }\r\n    record += tempRecord;\r\n  });\r\n  return record;\r\n}\r\n\r\nfunction showImg(imgArr) {\r\n  let s = \"\";\r\n  imgArr.forEach(vx => {\r\n    vx.forEach(vy => {\r\n      s += vy;\r\n    });\r\n    s += \"\\n\";\r\n  });\r\n  console.log(s);\r\n}\r\n\r\nfunction main() {\r\n  const img = document.getElementById(\"SafeCodeImg\");\r\n  const canvas = document.createElement(\"canvas\");\r\n  canvas.width = width;\r\n  canvas.height = height;\r\n  const ctx = canvas.getContext(\"2d\");\r\n  ctx.drawImage(img, 0, 0);\r\n  let imgArr = binaryImage(ctx);\r\n  imgArr = removeByLine(imgArr);\r\n  const imgArrArr = cutImg(\r\n    imgArr,\r\n    [\r\n      [4, 13],\r\n      [14, 23],\r\n      [24, 33],\r\n      [34, 43],\r\n    ],\r\n    [\r\n      [4, 16],\r\n      [4, 16],\r\n      [4, 16],\r\n      [4, 16],\r\n    ],\r\n    4\r\n  );\r\n  showImg(imgArr);\r\n  const result = matchCode(imgArrArr);\r\n  console.log(\"识别为：\", result);\r\n  document.getElementById(\"RANDOMCODE\").value = result;\r\n  document.getElementById(\"userAccount\").value = username;\r\n  document.getElementById(\"userPassword\").value = password;\r\n  if (autologin) document.getElementById(\"btnSubmit\").click();\r\n}\r\n\r\n(function () {\r\n  \"use strict\";\r\n  const img = document.getElementById(\"SafeCodeImg\");\r\n  if (!img) return void 0;\r\n  img.onload = main;\r\n  img.complete && main();\r\n})();\r\n"
  }
];
