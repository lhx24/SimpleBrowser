'use strict';

const { app, BrowserWindow, ipcMain, session, shell, safeStorage, dialog, Menu, clipboard, Tray, nativeImage, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');
const { decodePng, stitchVertical } = require('./lib/png-stitch');
const { writeMjpegAvi } = require('./lib/avi-mjpeg');

// 固定用户数据目录：无论以开发方式（electron.exe .）还是独立发行版（SimpleWeb.exe）启动，
// 收藏 / 历史 / 密码 / 扩展 / 脚本都读写同一份 AppData\Roaming\w-browser，不会因改名丢数据
try { app.setPath('userData', path.join(app.getPath('appData'), 'w-browser')); }
catch (err) { /* 忽略：使用 Electron 默认目录 */ }

// 独立发行版的代码位于 resources\app 下，exe 会自动加载，不需要再传应用目录参数
function isPackagedApp() {
  return /[\\/]resources[\\/]app$/i.test(__dirname);
}

let mainWindow = null;
let tray = null;            // 系统托盘图标：窗口关闭后进程继续常驻
let isQuitting = false;     // 托盘「退出简网」/ 系统关机时为 true，绕过关闭拦截
let trayHintShown = false;  // 首次隐藏到托盘只弹一次气泡提示

// 密码保险库：运行时 key（由渲染层从 localStorage 读出后经 IPC 传入），仅存在于内存
let vaultKey = '';
const VAULT_CHECK_PLAIN = 'jianwang-vault-check-v2';
// 询问冷却：同一站点/账号短时间内不重复弹窗，用户明确拒绝后冷却更久
// 值形如 { at: 时间戳, refused: 是否明确拒绝 }
const saveAskedAt = {};
const fillAskedAt = {};
const ASK_COOLDOWN = 20000;      // 普通冷却 20 秒
const ASK_REFUSE_COOLDOWN = 300000; // 明确拒绝后 5 分钟

function broadcastVaultStatus() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('vault-status-changed', {
      initialized: !!(state.vaultCheck && state.vaultCheck.data),
      unlocked: !!vaultKey && isVaultKeyValid()
    });
  }
}

// 单实例：再次双击快捷方式时，让旧进程用最新代码自动重启
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.exit(0);
}

// Windows 任务栏分组、「固定到任务栏」、托盘通知都依赖稳定的 AppUserModelID
if (process.platform === 'win32') app.setAppUserModelId('SimpleWeb.Browser');

// 在无 GPU / 远程桌面等环境下使用软件渲染，避免 GPU 进程崩溃
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');

const DEFAULT_SEARCH_ENGINES = [
  { id: 'baidu', name: '百度搜索', short: '百度', url: 'https://www.baidu.com/s?wd=%s' },
  { id: 'bing', name: '必应搜索', short: '必应', url: 'https://www.bing.com/search?q=%s' },
  { id: 'google', name: 'Google 搜索', short: 'Google', url: 'https://www.google.com/search?q=%s' },
  { id: 'duckduckgo', name: 'DuckDuckGo', short: 'Duck', url: 'https://duckduckgo.com/?q=%s' }
];

const THEMES = ['light', 'midnight', 'sepia', 'forest', 'violet'];

function sanitizeSearchEngines(list) {
  const arr = (Array.isArray(list) ? list : []).slice(0, 12).map(function (e, i) {
    if (!e || typeof e !== 'object') return null;
    const url = String(e.url || '').trim().slice(0, 1024);
    if (!/^https?:\/\//i.test(url) || url.indexOf('%s') === -1) return null;
    return {
      id: String(e.id || ('eng-' + i)).slice(0, 64),
      name: String(e.name || '').trim().slice(0, 60) || '未命名引擎',
      short: String(e.short || '').trim().slice(0, 12) || String(e.name || '引擎').slice(0, 4),
      url: url
    };
  }).filter(Boolean);
  return arr.length ? arr : JSON.parse(JSON.stringify(DEFAULT_SEARCH_ENGINES));
}

const DEFAULT_SETTINGS = {
  homepageUrl: '',
  searchEngine: 'baidu',
  customSearchUrl: 'https://www.baidu.com/s?wd=%s',
  searchEngines: JSON.parse(JSON.stringify(DEFAULT_SEARCH_ENGINES)),
  intlEnginesMigrated: false,
  blockAds: false,
  allowPrivateRequests: false,
  theme: 'light',
  language: 'zh',
  privacyMode: false,
  customApps: [],
  downloadDir: '',
  categories: [
    {
      id: 'cat-search',
      name: '搜索引擎',
      items: [
        { id: 'site-baidu', name: '百度', url: 'https://www.baidu.com' },
        { id: 'site-bing', name: '必应', url: 'https://www.bing.com' }
      ]
    },
    {
      id: 'cat-ai',
      name: 'AI',
      items: [
        { id: 'site-qianwen', name: '千问', url: 'https://tongyi.aliyun.com/qianwen' },
        { id: 'site-doubao', name: '豆包', url: 'https://www.doubao.com' },
        { id: 'site-yiyan', name: '文心一言', url: 'https://yiyan.baidu.com' }
      ]
    },
    {
      id: 'cat-work',
      name: '工作',
      items: [
        { id: 'site-docs', name: '腾讯文档', url: 'https://docs.qq.com' },
        { id: 'site-github', name: 'GitHub', url: 'https://github.com' }
      ]
    }
  ]
};

const DEFAULT_BOOKMARKS = [
  { id: 'bm-baidu', name: '百度', url: 'https://www.baidu.com' },
  { id: 'bm-bing', name: '必应', url: 'https://www.bing.com' },
  { id: 'bm-qianwen', name: '千问', url: 'https://tongyi.aliyun.com/qianwen' },
  { id: 'bm-doubao', name: '豆包', url: 'https://www.doubao.com' }
];

const AD_URL_KEYWORDS = [
  'pagead2.googlesyndication.com',
  'googleads.g.doubleclick.net',
  'ad.doubleclick.net',
  'pos.baidu.com',
  'cpro.baidu.com',
  'cbjs.baidu.com',
  'union.baidu.com',
  'adserve.baidu.com'
];

// 容器标签：每个容器使用独立 session 分区，可同时登录同一站点的不同账号
const DEFAULT_CONTAINERS = [
  { id: 'ct-work', name: '工作', color: '#4c8dff' },
  { id: 'ct-personal', name: '个人', color: '#f07a5a' },
  { id: 'ct-shopping', name: '购物', color: '#38bd8a' }
];

// 域名 → 容器 的自动分区规则：下次打开同域名（含子域名）时自动归入对应容器
function sanitizeContainerRules(list) {
  const seen = {};
  return (Array.isArray(list) ? list : []).slice(0, 100).map(function (r) {
    if (!r || typeof r !== 'object') return null;
    const host = String(r.host || '').trim().toLowerCase().replace(/^www\./, '').slice(0, 120);
    const containerId = String(r.containerId || '').slice(0, 40);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) || !containerId || seen[host]) return null;
    seen[host] = true;
    return { host: host, containerId: containerId };
  }).filter(Boolean);
}

// 统一搜索可直接启动的系统常用程序
const COMMON_APPS = [
  { id: 'sys-notepad', name: '记事本', cmd: 'notepad.exe' },
  { id: 'sys-calc', name: '计算器', cmd: 'calc.exe' },
  { id: 'sys-explorer', name: '文件资源管理器', cmd: 'explorer.exe' },
  { id: 'sys-cmd', name: '命令提示符', cmd: 'cmd.exe' },
  { id: 'sys-powershell', name: 'PowerShell', cmd: 'powershell.exe' },
  { id: 'sys-taskmgr', name: '任务管理器', cmd: 'taskmgr.exe' },
  { id: 'sys-mspaint', name: '画图', cmd: 'mspaint.exe' },
  { id: 'sys-regedit', name: '注册表编辑器', cmd: 'regedit.exe' }
];

// 用户自定义的常用程序：与系统程序一起出现在统一搜索里，数据只存在本地 userData
function sanitizeCustomApps(list) {
  return (Array.isArray(list) ? list : []).slice(0, 40).map(function (a, i) {
    if (!a || typeof a !== 'object') return null;
    return {
      id: String(a.id || ('ca-' + i)).slice(0, 64),
      name: String(a.name || '').slice(0, 120) || '未命名程序',
      path: String(a.path || '').slice(0, 1024),
      args: String(a.args || '').slice(0, 512)
    };
  }).filter(function (a) { return a && a.path; });
}

function defaultState() {
  return {
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    bookmarks: JSON.parse(JSON.stringify(DEFAULT_BOOKMARKS)),
    history: [],
    downloads: [],
    passwords: [],
    vaultCheck: null,
    extensions: [],
    userscripts: [],
    userscriptValues: {},
    favicons: {},
    scenes: [],
    containers: JSON.parse(JSON.stringify(DEFAULT_CONTAINERS)),
    containerRules: []
  };
}

const dataFile = path.join(app.getPath('userData'), 'wbrowser-data.json');
const dataTmpFile = dataFile + '.tmp';
const dataBackupFile = dataFile + '.bak';

function parseState(raw) {
  const fallback = defaultState();
  const settings = Object.assign({}, fallback.settings, raw.settings || {});
  delete settings.blockBaiduHotsearch;
  // 广告过滤开关已从设置界面移除，这里显式关掉，避免旧数据里的 true 产生「看不见的行为」
  settings.blockAds = false;
  settings.allowPrivateRequests = !!settings.allowPrivateRequests;
  settings.theme = THEMES.indexOf(settings.theme) !== -1 ? settings.theme : 'light';
  settings.language = settings.language === 'en' ? 'en' : 'zh';
  settings.privacyMode = !!settings.privacyMode;
  settings.customApps = sanitizeCustomApps(settings.customApps);
  // 兼容旧版只有 customSearchUrl 的数据：迁移成一条自定义引擎
  let engines = sanitizeSearchEngines(settings.searchEngines);
  const legacy = String(settings.customSearchUrl || '').trim();
  if (engines.length === 2 && engines[0].id === 'baidu' && engines[1].id === 'bing' &&
      legacy && legacy !== DEFAULT_SEARCH_ENGINES[0].url && legacy.indexOf('%s') !== -1) {
    engines = engines.concat([{ id: 'custom', name: '自定义搜索', short: '自定义', url: legacy }]);
  }
  settings.searchEngines = engines;
  // 老版本只有百度/必应，升级时补上两个国际引擎（只补一次，用户之后删掉不再加回来）
  if (!settings.intlEnginesMigrated) {
    DEFAULT_SEARCH_ENGINES.slice(2).forEach(function (def) {
      if (engines.length >= 12) return;
      if (!engines.some(function (e) { return e.id === def.id; })) engines.push(JSON.parse(JSON.stringify(def)));
    });
    settings.intlEnginesMigrated = true;
  }
  if (!engines.some(function (e) { return e.id === settings.searchEngine; })) settings.searchEngine = engines[0].id;
  const containers = (Array.isArray(raw.containers) && raw.containers.length)
    ? raw.containers.slice(0, 20).map(function (c, i) {
        return {
          id: String(c.id || ('ct-' + i)).slice(0, 40),
          name: String(c.name || ('容器' + (i + 1))).slice(0, 40),
          color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#4c8dff'
        };
      })
    : JSON.parse(JSON.stringify(DEFAULT_CONTAINERS));
  const containerRules = sanitizeContainerRules(raw.containerRules).filter(function (r) {
    return containers.some(function (c) { return c.id === r.containerId; });
  });
  return {
    settings: settings,
    bookmarks: normalizeBookmarks(raw.bookmarks),
    history: Array.isArray(raw.history) ? raw.history : [],
    downloads: Array.isArray(raw.downloads) ? raw.downloads : [],
    passwords: Array.isArray(raw.passwords) ? raw.passwords : [],
    vaultCheck: raw.vaultCheck && raw.vaultCheck.data ? raw.vaultCheck : null,
    extensions: Array.isArray(raw.extensions) ? raw.extensions : [],
    userscripts: Array.isArray(raw.userscripts) ? raw.userscripts : [],
    userscriptValues: (raw.userscriptValues && typeof raw.userscriptValues === 'object') ? raw.userscriptValues : {},
    favicons: (raw.favicons && typeof raw.favicons === 'object' && !Array.isArray(raw.favicons)) ? raw.favicons : {},
    session: (raw.session && typeof raw.session === 'object') ? raw.session : null,
    faviconFailures: (raw.faviconFailures && typeof raw.faviconFailures === 'object') ? raw.faviconFailures : {},
    scenes: Array.isArray(raw.scenes) ? raw.scenes.slice(0, 40) : [],
    containers: containers,
    containerRules: containerRules
  };
}

function loadState() {
  // 主文件损坏（断电/崩溃写了一半）时自动回退到上一版备份
  for (const f of [dataFile, dataBackupFile]) {
    try {
      if (!fs.existsSync(f)) continue;
      const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (!raw || typeof raw !== 'object') continue;
      return parseState(raw);
    } catch (err) {
      console.error('读取浏览器数据失败，尝试备份：', f, err.message);
    }
  }
  return parseState(defaultState());
}
let state = loadState();

// 主进程原生 UI（托盘 / 右键菜单 / 系统对话框 / 通知）的界面语言切换
function t(zh, en) {
  return state && state.settings && state.settings.language === 'en' ? en : zh;
}

let lastBackupAt = 0;
function saveState() {
  try {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const text = JSON.stringify(state, null, 2);
    // 先写临时文件再原子替换，避免写入中途崩溃留下半截 JSON
    fs.writeFileSync(dataTmpFile, text, 'utf8');
    const now = Date.now();
    if (now - lastBackupAt > 30000) {
      try { if (fs.existsSync(dataFile)) fs.copyFileSync(dataFile, dataBackupFile); }
      catch (err) { /* 备份失败不影响主写入 */ }
      lastBackupAt = now;
    }
    fs.renameSync(dataTmpFile, dataFile);
  } catch (err) {
    console.error('保存浏览器数据失败：', err);
  }
}

function uid(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

/* ---------------- 密码加密（用户 key + AES-256-GCM，可逆） ---------------- */

// 从用户录入的 key 派生 32 字节密钥（scrypt，带固定盐）
const VAULT_SALT = 'jianwang-vault-salt-v3';
function deriveVaultCipherKey() {
  return crypto.scryptSync(String(vaultKey || ''), VAULT_SALT, 32);
}

// 生成一个校验条目：用于验证用户录入的 key 是否正确
function makeVaultCheck() {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveVaultCipherKey(), iv);
  const enc = Buffer.concat([cipher.update(VAULT_CHECK_PLAIN, 'utf8'), cipher.final()]);
  return { algo: 'aes-256-gcm', v: 3, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: enc.toString('base64') };
}

// 用当前 key 验证校验条目是否正确
function isVaultKeyValid() {
  if (!state.vaultCheck || !state.vaultCheck.data) return !vaultKey; // 未设置 key 时：空 key 视为有效（首次设置前）
  try {
    const c = state.vaultCheck;
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveVaultCipherKey(), Buffer.from(c.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(c.tag, 'base64'));
    const out = Buffer.concat([decipher.update(Buffer.from(c.data, 'base64')), decipher.final()]).toString('utf8');
    return out === VAULT_CHECK_PLAIN;
  } catch (err) {
    return false;
  }
}

function encryptPassword(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveVaultCipherKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain || ''), 'utf8'), cipher.final()]);
  return { algo: 'aes-256-gcm', v: 3, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: enc.toString('base64') };
}

function decryptPassword(entry) {
  if (!entry) return '';
  // 新格式：用户 key + AES-GCM
  if (entry.algo === 'aes-256-gcm' && entry.data) {
    if (!vaultKey) return '[需密钥]';
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', deriveVaultCipherKey(), Buffer.from(entry.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(entry.tag, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(entry.data, 'base64')), decipher.final()]).toString('utf8');
    } catch (err) {
      return '[密钥错误]';
    }
  }
  // 兼容旧格式：safeStorage 系统加密
  if (entry.encrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
    } catch (err) {
      return '[解密失败]';
    }
  }
  return entry.value || '';
}

// 用「指定 key」派生密钥（不改变全局 vaultKey）
function keyToCipherKey(key) {
  return crypto.scryptSync(String(key || ''), VAULT_SALT, 32);
}

// 校验一个 key 是否与保险库校验串匹配（纯校验，不改状态）
function verifyKeyAgainstCheck(key) {
  const c = state.vaultCheck;
  if (!c || !c.data) return true; // 尚未设置保险库时不做校验
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyToCipherKey(key), Buffer.from(c.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(c.tag, 'base64'));
    const out = Buffer.concat([decipher.update(Buffer.from(c.data, 'base64')), decipher.final()]).toString('utf8');
    return out === VAULT_CHECK_PLAIN;
  } catch (err) {
    return false;
  }
}

// 用「指定 key」解密单条密码（新格式走 AES，旧格式走 safeStorage）
function decryptPasswordWithKey(entry, key) {
  if (!entry) return '';
  if (entry.algo === 'aes-256-gcm' && entry.data) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', keyToCipherKey(key), Buffer.from(entry.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(entry.tag, 'base64'));
      return Buffer.concat([decipher.update(Buffer.from(entry.data, 'base64')), decipher.final()]).toString('utf8');
    } catch (err) {
      return '[密钥错误]';
    }
  }
  if (entry.encrypted && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
    } catch (err) {
      return '[解密失败]';
    }
  }
  return entry.value || '';
}

function passwordMeta() {
  return state.passwords.map(function (p) {
    return { id: p.id, site: p.site, username: p.username, date: p.date };
  });
}

// 站点归一化：只保留主机名，忽略协议、www、端口与路径，便于登录页自动匹配
function siteKey(value) {
  try {
    const u = new URL(String(value || ''));
    return (u.hostname || '').toLowerCase().replace(/^www\./, '');
  } catch (err) {
    return String(value || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  }
}

/* ---------------- 网络请求拦截 ---------------- */

function applyRequestBlocker() {
  // 保存设置/导入数据会重复调用，先清除旧监听，避免累积多个 onBeforeRequest
  session.defaultSession.webRequest.onBeforeRequest(null);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, function (details, callback) {
    if (state.settings.blockAds) {
      const url = details.url.toLowerCase();
      if (AD_URL_KEYWORDS.some(function (keyword) { return url.indexOf(keyword) !== -1; })) {
        return callback({ cancel: true });
      }
    }
    callback({ cancel: false });
  });
}

/* ---------------- 下载管理 ---------------- */

// 下载目录：优先使用设置里的自定义目录，未设置（或留空）时回退到系统下载文件夹下的「简网」
function getDownloadsDir() {
  const custom = String(state.settings.downloadDir || '').trim();
  return custom || path.join(app.getPath('downloads'), '简网');
}

function ensureDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (err) {
    console.error('创建目录失败：', dir, err);
  }
}

function safeFileName(name) {
  return String(name || 'download').replace(/[\\/:*?"<>|]/g, '_').slice(0, 150);
}

function uniqueFilePath(dir, fileName) {
  let filePath = path.join(dir, fileName);
  if (!fs.existsSync(filePath)) return filePath;
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  let i = 1;
  while (fs.existsSync(filePath)) {
    filePath = path.join(dir, base + ' (' + i + ')' + ext);
    i += 1;
  }
  return filePath;
}

// 下发下载记录时附带 cancelable：仅当前进程内仍持有 DownloadItem 的可取消
function downloadRecords() {
  return state.downloads.slice(0, 100).map(function (d) {
    return Object.assign({}, d, { cancelable: downloadItems.has(d.id) });
  });
}

function broadcastDownloads() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('downloads-updated', downloadRecords());
  }
}

// 页面运行在 persist:wbrowser 分区，下载事件必须同时挂在网页会话上，否则下载不会被记录
const WEB_PARTITION = 'persist:wbrowser';

// 正在下载的 DownloadItem，供下载面板「取消下载」调用 item.cancel()
const downloadItems = new Map();

// 下载开始/结束时给渲染层发通知，用于轻量气泡提示（不用阻塞式弹窗）
function notifyDownload(type, record) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('download-notify', {
      type: type,
      filename: record.filename,
      state: record.state,
      path: record.path
    });
  }
}

function handleWillDownload(event, item) {
  const targetDir = getDownloadsDir();
  ensureDir(targetDir);
  const fileName = safeFileName(item.getFilename());
  const savePath = uniqueFilePath(targetDir, fileName);
  item.setSavePath(savePath);

  const record = {
    id: uid('dl'),
    filename: fileName,
    path: savePath,
    url: item.getURL(),
    total: item.getTotalBytes() || 0,
    received: 0,
    state: 'progress',
    date: Date.now()
  };

  state.downloads.unshift(record);
  state.downloads = state.downloads.slice(0, 100);
  saveState();
  broadcastDownloads();
  downloadItems.set(record.id, item);
  notifyDownload('start', record);

  let lastTick = 0;
  item.on('updated', function (evt, downloadState) {
    record.received = item.getReceivedBytes();
    record.total = item.getTotalBytes() || record.total;
    record.state = downloadState === 'interrupted' ? 'interrupted' : 'progress';
    const now = Date.now();
    if (now - lastTick > 200) {
      lastTick = now;
      saveState();
      broadcastDownloads();
    }
  });

  item.on('done', function (evt, downloadState) {
    record.received = item.getReceivedBytes();
    if (downloadState === 'completed') record.state = 'completed';
    else if (downloadState === 'cancelled') record.state = 'cancelled';
    else record.state = 'interrupted';
    record.end = Date.now();
    downloadItems.delete(record.id);
    saveState();
    broadcastDownloads();
    notifyDownload('done', record);
  });
}

function setupDownloads() {
  ensureDir(getDownloadsDir());
  session.defaultSession.on('will-download', handleWillDownload);
  session.fromPartition(WEB_PARTITION).on('will-download', handleWillDownload);
}

/* ---------------- 收藏夹树形结构 ---------------- */

// 兼容旧数据：把扁平书签数组归一化为树（旧项 {name,url} 视为根级链接）
function normalizeBookmarks(list) {
  if (!Array.isArray(list)) return JSON.parse(JSON.stringify(DEFAULT_BOOKMARKS));
  return list.map(function (node) {
    if (!node || typeof node !== 'object') return node;
    if (node.type === 'folder') {
      return {
        id: node.id || uid('fld'),
        type: 'folder',
        name: node.name || '新建文件夹',
        children: normalizeBookmarks(Array.isArray(node.children) ? node.children : [])
      };
    }
    if (node.type === 'app') {
      return {
        id: node.id || uid('app'),
        type: 'app',
        name: node.name || '未命名程序',
        path: node.path || '',
        args: node.args || '',
        cwd: node.cwd || ''
      };
    }
    return { id: node.id || uid('bm'), name: node.name || node.url, url: node.url };
  });
}

function findBookmarkNode(list, id, parent) {
  for (let i = 0; i < list.length; i++) {
    const node = list[i];
    if (node.id === id) return { node: node, list: list, index: i, parent: parent || null };
    if (node.type === 'folder' && Array.isArray(node.children)) {
      const found = findBookmarkNode(node.children, id, node);
      if (found) return found;
    }
  }
  return null;
}

function collectUrls(node, out) {
  if (!node) return;
  if (node.url) out.push(node.url);
  if (node.type === 'folder' && Array.isArray(node.children)) {
    node.children.forEach(function (child) { collectUrls(child, out); });
  }
}

function bookmarkExists(list, url) {
  const urls = [];
  list.forEach(function (node) { collectUrls(node, urls); });
  return urls.indexOf(url) !== -1;
}

// 判断某个 id 是否位于 node 的子树内（防止把文件夹拖进自己或自己的后代）
function containsNode(node, id) {
  if (!node || node.type !== 'folder') return false;
  const children = Array.isArray(node.children) ? node.children : [];
  for (let i = 0; i < children.length; i++) {
    if (children[i].id === id) return true;
    if (containsNode(children[i], id)) return true;
  }
  return false;
}

function insertBookmark(list, folderId, entry) {
  if (folderId) {
    const found = findBookmarkNode(list, folderId);
    if (found && found.node.type === 'folder') {
      if (!Array.isArray(found.node.children)) found.node.children = [];
      found.node.children.unshift(entry);
      return true;
    }
  }
  list.unshift(entry);
  return true;
}

/* ---------------- 本地程序收藏：启动 ---------------- */

// 支持引号的参数串拆解（不用 shell，避免命令注入），可处理 --opt="C:\Program Files\x"
function parseLaunchArgs(text) {
  const out = [];
  const s = String(text || '');
  let cur = '';
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) quote = '';
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) { out.push(cur); cur = ''; }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function launchApp(entry) {
  if (!entry || !entry.path) return { ok: false, error: '未设置程序路径' };
  if (!fs.existsSync(entry.path)) return { ok: false, error: '程序文件不存在：' + entry.path };
  const ext = path.extname(entry.path).toLowerCase();
  try {
    // 快捷方式、文档等交给系统默认关联程序打开
    if (['.exe', '.com', '.bat', '.cmd'].indexOf(ext) === -1) {
      Promise.resolve(shell.openPath(entry.path)).catch(function (err) {
        console.error('[app] openPath failed:', err && err.message);
      });
      return { ok: true };
    }
    const child = spawn(entry.path, parseLaunchArgs(entry.args), {
      cwd: entry.cwd && fs.existsSync(entry.cwd) ? entry.cwd : path.dirname(entry.path),
      detached: true,
      stdio: 'ignore'
    });
    child.on('error', function (err) { console.error('[app] launch failed:', err && err.message); });
    child.unref();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

/* ---------------- 密码保险库：key 校验 + UI 交互协调 ---------------- */

const pendingAsks = {}; // requestId -> resolve

// 向渲染层发起一次交互（确认框/密钥输入），等待其 answer-ask 回复
function askRenderer(channel, payload) {
  return new Promise(function (resolve) {
    const requestId = uid('ask');
    pendingAsks[requestId] = resolve;
    console.log('[vault] ask -> ' + channel + ' id=' + requestId + ' ' + JSON.stringify(payload || {}));
    if (mainWindow && !mainWindow.isDestroyed()) {
      // 网页 webview 可能持有焦点，弹窗前置顶主窗口，避免用户看不到交互框
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.webContents.send(channel, Object.assign({ requestId: requestId }, payload || {}));
    } else {
      delete pendingAsks[requestId];
      resolve({ confirmed: false });
    }
    setTimeout(function () {
      if (pendingAsks[requestId]) {
        delete pendingAsks[requestId];
        resolve({ confirmed: false });
      }
    }, 180000);
  });
}

// 应用用户录入的密钥：首次则建立校验串，已有则必须匹配
function applyVaultKey(key) {
  if (!key) return { ok: false, error: 'need-key' };
  if (!state.vaultCheck) {
    vaultKey = String(key);
    state.vaultCheck = makeVaultCheck();
    saveState();
    return { ok: true, first: true };
  }
  const prev = vaultKey;
  vaultKey = String(key);
  if (!isVaultKeyValid()) {
    vaultKey = prev;
    return { ok: false, error: 'wrong-key' };
  }
  return { ok: true, first: false };
}

/* ---------------- 默认浏览器：Windows 注册 + 外部链接传入 ---------------- */

const APP_CLIENT_KEY = 'SimpleWeb';
const APP_CLIENT_NAME = '简网';
const APP_URL_PROGID = 'SimpleWebURL';

function appLaunchCommand() {
  const appArg = isPackagedApp() ? '' : '"' + __dirname + '" ';
  return '"' + process.execPath + '" ' + appArg + '"%1"';
}

// 写 HKCU 注册表（不需要管理员），让 SimpleWeb 出现在 Windows 默认应用列表
function regAdd(key, valueName, value, type) {
  const args = ['add', key];
  if (valueName === null) args.push('/ve');
  else args.push('/v', valueName);
  if (type) args.push('/t', type);
  args.push('/d', String(value), '/f');
  execFileSync('reg.exe', args, { windowsHide: true, stdio: 'ignore' });
}

function registerDefaultBrowserCapabilities() {
  if (process.platform !== 'win32') return false;
  const base = 'HKCU\\Software\\Clients\\StartMenuInternet\\' + APP_CLIENT_KEY;
  const cap = base + '\\Capabilities';
  const cmd = appLaunchCommand();
  try {
    regAdd(base, null, APP_CLIENT_NAME);
    regAdd(cap, 'ApplicationName', APP_CLIENT_NAME);
    regAdd(cap, 'ApplicationDescription', 'SimpleWeb Browser');
    regAdd(cap, 'ApplicationIcon', process.execPath + ',0');
    regAdd(cap + '\\URLAssociations', 'http', APP_URL_PROGID);
    regAdd(cap + '\\URLAssociations', 'https', APP_URL_PROGID);
    regAdd(cap + '\\FileAssociations', '.htm', APP_URL_PROGID);
    regAdd(cap + '\\FileAssociations', '.html', APP_URL_PROGID);
    regAdd(base + '\\shell\\open\\command', null, cmd);
    regAdd(base + '\\InstallInfo', 'IconsVisible', '1', 'REG_DWORD');
    regAdd('HKCU\\Software\\RegisteredApplications', APP_CLIENT_NAME,
      'Software\\Clients\\StartMenuInternet\\' + APP_CLIENT_KEY + '\\Capabilities');
    regAdd('HKCU\\Software\\Classes\\' + APP_URL_PROGID, null, 'SimpleWeb 网页文档');
    regAdd('HKCU\\Software\\Classes\\' + APP_URL_PROGID + '\\shell\\open\\command', null, cmd);
    return true;
  } catch (err) {
    console.error('[default-browser] 注册失败：', err.message);
    return false;
  }
}

function isDefaultBrowser() {
  try {
    return app.isDefaultProtocolClient('http') && app.isDefaultProtocolClient('https');
  } catch (err) { return false; }
}

// 外部调用（默认浏览器 / 命令行 / second-instance）传入的网址
function httpUrlFromArgv(argv) {
  const list = Array.isArray(argv) ? argv : process.argv;
  for (let i = 0; i < list.length; i++) {
    const v = String(list[i] || '');
    if (/^https?:\/\//i.test(v)) return v;
  }
  return '';
}
let pendingExternalUrl = httpUrlFromArgv(process.argv);

function flushExternalUrl() {
  if (!pendingExternalUrl) return;
  const url = pendingExternalUrl;
  pendingExternalUrl = '';
  console.log('[external-url] flush ->', url, 'window=', !!(mainWindow && !mainWindow.isDestroyed()));
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('open-url-in-new-tab', url);
  }
}

/* ---------------- 扩展：本地 unpacked Chrome 扩展 ---------------- */

function extensionSession() {
  return session.fromPartition(WEB_PARTITION);
}

function loadedExtensionIds() {
  try {
    return extensionSession().getAllExtensions().map(function (e) { return e.id; });
  } catch (err) { return []; }
}

// Electron 只实现了部分 chrome.* / MV3 能力，用户脚本管理器类扩展的弹页与后台脚本无法运行
function isIncompatibleExtension(e) {
  const text = String((e && (e.name || '')) + ' ' + (e && (e.path || '')) || '').toLowerCase();
  return /tampermonkey|篡改猴|油猴|violentmonkey|暴力猴|greasemonkey|userscript/i.test(text);
}

function extensionList() {
  const loaded = loadedExtensionIds();
  return (state.extensions || []).map(function (e) {
    return {
      id: e.id, name: e.name, version: e.version,
      path: e.path, loaded: loaded.indexOf(e.id) !== -1,
      showInBar: !!e.showInBar, popup: e.popup || '', icon: e.icon || '',
      incompatible: isIncompatibleExtension(e)
    };
  });
}

// 解析 __MSG_xxx__ 国际化名称（优先中文，再 default_locale / en）
function localizeManifestName(dir, mf) {
  const raw = String(mf.name || '');
  const m = /^__MSG_(\w+)__$/.exec(raw);
  if (!m) return raw;
  const key = m[1];
  const locales = ['zh_CN', 'zh-CN', mf.default_locale || '', 'en'];
  for (const loc of locales) {
    if (!loc) continue;
    try {
      const f = path.join(dir, '_locales', loc, 'messages.json');
      if (fs.existsSync(f)) {
        const j = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (j[key] && j[key].message) return j[key].message;
      }
    } catch (err) { /* 尝试下一个语言 */ }
  }
  const action = mf.action || mf.browser_action || {};
  return action.default_title || raw;
}

// 从 manifest 取第一个真实存在的图标，转成 data URI（避免 file:// / chrome-extension:// 跨域限制）
function pickIconDataUrl(dir, mf) {
  const action = mf.action || mf.browser_action || {};
  const candidates = [];
  [action.default_icon, mf.icons].forEach(function (g) {
    if (!g) return;
    if (typeof g === 'string') { candidates.push(g); return; }
    if (typeof g === 'object') {
      Object.keys(g).sort(function (a, b) { return (Number(b) || 0) - (Number(a) || 0); })
        .forEach(function (k) { candidates.push(g[k]); });
    }
  });
  for (const c of candidates) {
    try {
      const f = path.join(dir, String(c).replace(/^\/+/, ''));
      if (!fs.existsSync(f)) continue;
      const ext = path.extname(f).toLowerCase();
      const mime = ext === '.svg' ? 'image/svg+xml' : (ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png');
      return 'data:' + mime + ';base64,' + fs.readFileSync(f).toString('base64');
    } catch (err) { /* 试下一个候选 */ }
  }
  return '';
}

function readExtensionMeta(dir, mf, extId) {
  const action = mf.action || mf.browser_action || {};
  let popup = action.default_popup || '';
  if (popup) popup = 'chrome-extension://' + extId + '/' + String(popup).replace(/^\/+/, '');
  return {
    name: localizeManifestName(dir, mf),
    popup: popup,
    icon: pickIconDataUrl(dir, mf)
  };
}

// 兼容升级：早期安装的扩展记录没有 name/popup/icon/showInBar，从磁盘 manifest 补齐
function upgradeInstalledExtensions() {
  let changed = false;
  (state.extensions || []).forEach(function (e) {
    try {
      const mf = JSON.parse(fs.readFileSync(path.join(e.path, 'manifest.json'), 'utf8'));
      const meta = readExtensionMeta(e.path, mf, e.id);
      if (meta.name && (!e.name || String(e.name).indexOf('__MSG_') === 0)) { e.name = meta.name; changed = true; }
      if (meta.popup && !e.popup) { e.popup = meta.popup; changed = true; }
      if (meta.icon && !e.icon) { e.icon = meta.icon; changed = true; }
      // 早期安装的扩展没有标签栏入口，升级时默认给它一个，避免装了却找不到
      if (typeof e.showInBar !== 'boolean') { e.showInBar = true; changed = true; }
    } catch (err) { /* 目录已失效则跳过 */ }
  });
  if (changed) saveState();
}

async function loadSavedExtensions() {
  const ses = extensionSession();
  for (const ext of (state.extensions || [])) {
    // 已知不兼容的用户脚本管理器：保留安装记录但不加载，避免启动时刷屏的 MV3 权限警告
    if (isIncompatibleExtension(ext)) {
      console.log('[extension] 已跳过不兼容扩展：' + ext.name + '（请改用 设置 → 用户脚本）');
      continue;
    }
    try {
      await ses.loadExtension(ext.path, { allowFileAccess: true });
    } catch (err) {
      console.error('[extension] 自动加载失败：' + ext.name + ' - ' + err.message);
    }
  }
}

/* ---------------- 用户脚本（userscript）：解析 / 匹配 / 存储 ---------------- */

const USERSCRIPT_MAX_SIZE = 512 * 1024;

function escapeRegexText(s) {
  return String(s).replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

// 简单 glob（@include / @exclude），* 匹配任意字符
function globToRegex(pattern) {
  return new RegExp('^' + escapeRegexText(pattern).replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
}

// Chrome 风格 @match：<scheme>://<host><path>，支持 *.example.com 与 *
function matchPatternToRegex(pattern) {
  const p = String(pattern || '').trim();
  const m = /^(\*|https?|ftp|file):\/\/([^/]*)(\/.*)?$/i.exec(p);
  if (!m) return globToRegex(p);
  const scheme = m[1] === '*' ? '(?:https?|ftp)' : escapeRegexText(m[1]);
  let host = m[2];
  let hostRe;
  if (host === '*') hostRe = '[^/]+';
  else if (host.indexOf('*.') === 0) hostRe = '(?:[^.]+\\.)*' + escapeRegexText(host.slice(2));
  else hostRe = escapeRegexText(host).replace(/\*/g, '[^.]*');
  const pathRe = (m[3] || '/*').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + scheme + ':\\/\\/' + hostRe + pathRe + '$', 'i');
}

function safeRegexTest(re, value) {
  try { return re.test(value); } catch (e) { return false; }
}

// 解析 // ==UserScript== ... // ==/UserScript== 元数据块
function parseUserscriptMeta(source) {
  const meta = {
    name: '', description: '', version: '', namespace: '',
    matches: [], includes: [], excludes: [], excludeMatches: [],
    runAt: 'document-end', grants: [], metaStr: ''
  };
  const src = String(source || '');
  const block = /\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/i.exec(src);
  if (!block) return meta;
  meta.metaStr = block[0];
  block[1].split(/\r?\n/).forEach(function (line) {
    const m = /^\s*\/\/\s*@([\w-]+)\s+(.+?)\s*$/.exec(line);
    if (!m) return;
    const key = m[1].toLowerCase();
    const val = m[2];
    if (key === 'name' && !meta.name) meta.name = val;
    else if (key === 'description' && !meta.description) meta.description = val;
    else if (key === 'version' && !meta.version) meta.version = val;
    else if (key === 'namespace' && !meta.namespace) meta.namespace = val;
    else if (key === 'match' || key === 'exclude-match') {
      (key === 'match' ? meta.matches : meta.excludeMatches).push(val);
    } else if (key === 'include') meta.includes.push(val);
    else if (key === 'exclude') meta.excludes.push(val);
    else if (key === 'run-at') meta.runAt = val;
    else if (key === 'grant') meta.grants.push(val);
  });
  return meta;
}

function userscriptMatchesUrl(script, url) {
  const u = String(url || '');
  const excludes = (script.excludes || []).map(globToRegex)
    .concat((script.excludeMatches || []).map(matchPatternToRegex));
  for (const re of excludes) if (safeRegexTest(re, u)) return false;
  const includes = (script.matches || []).map(matchPatternToRegex)
    .concat((script.includes || []).map(globToRegex));
  if (!includes.length) return /^https?:\/\//i.test(u); // 未声明规则时对所有网页生效
  for (const re of includes) if (safeRegexTest(re, u)) return true;
  return false;
}

function userscriptMeta(e) {
  return {
    id: e.id, name: e.name, description: e.description || '',
    version: e.version || '', namespace: e.namespace || '',
    enabled: e.enabled !== false, manual: !!e.manual, runAt: e.runAt || 'document-end',
    matches: e.matches || [], includes: e.includes || [],
    excludes: e.excludes || [], excludeMatches: e.excludeMatches || [],
    grants: e.grants || [], sourceLength: (e.source || '').length,
    createdAt: e.createdAt || 0
  };
}

function userscriptList() {
  return (state.userscripts || []).map(userscriptMeta);
}

function userscriptsForUrl(url, opts) {
  // includeDisabled：用户点「立即执行」时，即使脚本处于停用状态也允许临时跑一次
  const includeDisabled = !!(opts && opts.includeDisabled);
  return (state.userscripts || []).filter(function (e) {
    return (includeDisabled || e.enabled !== false) && userscriptMatchesUrl(e, url);
  }).map(function (e) {
    return {
      id: e.id, name: e.name, version: e.version || '',
      namespace: e.namespace || '', description: e.description || '',
      enabled: e.enabled !== false,
      runAt: e.runAt || 'document-end', grants: e.grants || [],
      manual: !!e.manual, metaStr: e.metaStr || '', source: e.source || ''
    };
  });
}

function addUserscriptFromSource(source) {
  if (typeof source !== 'string' || !source.trim()) return { ok: false, error: '脚本内容为空' };
  if (Buffer.byteLength(source, 'utf8') > USERSCRIPT_MAX_SIZE) {
    return { ok: false, error: '脚本超过 512KB 限制' };
  }
  const meta = parseUserscriptMeta(source);
  const entry = {
    id: uid('us'),
    name: meta.name || '未命名脚本',
    description: meta.description,
    version: meta.version,
    namespace: meta.namespace,
    matches: meta.matches,
    includes: meta.includes,
    excludes: meta.excludes,
    excludeMatches: meta.excludeMatches,
    runAt: meta.runAt,
    grants: meta.grants,
    metaStr: meta.metaStr,
    source: source,
    enabled: true,
    manual: false,
    createdAt: Date.now()
  };
  state.userscripts.push(entry);
  saveState();
  console.log('[userscript] 已安装：' + entry.name + ' (' + entry.id + ')');
  return { ok: true, name: entry.name, items: userscriptList() };
}

// GM_setValue / getValue 等：按脚本 id 分命名空间持久化
function userscriptStore(id) {
  if (!state.userscriptValues[id] || typeof state.userscriptValues[id] !== 'object') {
    state.userscriptValues[id] = {};
  }
  return state.userscriptValues[id];
}

// GM_xmlhttpRequest：走主进程 Node 网络栈，绕开页面 CORS
function isPrivateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.localhost') ||
      h.endsWith('.local') || h.endsWith('.internal')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127);
}

function userscriptHttpRequest(options) {
  return new Promise(function (resolve) {
    const http = require('http');
    const https = require('https');
    const { URL } = require('url');
    let target;
    try { target = new URL(String(options.url || '')); } catch (e) {
      resolve({ ok: false, error: 'URL 无效' }); return;
    }
    if (!/^https?:$/.test(target.protocol)) {
      resolve({ ok: false, error: '仅支持 http/https' }); return;
    }
    // 用户脚本的 GM 请求由主进程代发，默认禁止访问本机/内网，避免脚本借浏览器权限做 SSRF
    if (isPrivateHost(target.hostname) && !(state.settings && state.settings.allowPrivateRequests)) {
      resolve({ ok: false, error: '已阻止访问本机或内网地址；如需请在「设置 → 隐私与安全」开启允许内网请求' });
      return;
    }
    const mod = target.protocol === 'https:' ? https : http;
    const headers = Object.assign({}, options.headers || {});
    const body = (options.data !== undefined && options.data !== null) ? String(options.data) : null;
    if (body && !headers['Content-Length'] && !headers['content-length']) {
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const req = mod.request({
      hostname: target.hostname,
      port: target.port || undefined,
      path: target.pathname + target.search,
      method: String(options.method || (body ? 'POST' : 'GET')).toUpperCase(),
      headers: headers,
      timeout: Number(options.timeout) || 20000
    }, function (res) {
      const chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        resolve({
          ok: true, status: res.statusCode, statusText: res.statusMessage || '',
          responseText: Buffer.concat(chunks).toString('utf8'),
          responseHeaders: res.headers
        });
      });
    });
    req.on('timeout', function () { req.destroy(); resolve({ ok: false, error: '请求超时' }); });
    req.on('error', function (e) { resolve({ ok: false, error: e.message }); });
    if (body) req.write(body);
    req.end();
  });
}

/* ---------------- 网站图标主动探测 ---------------- */

const FAVICON_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

// 主进程 Node 网络栈抓取，带重定向、大小上限与超时，避免阻塞界面
function faviconFetch(url, maxBytes, timeoutMs, redirects, allowTruncate) {
  return new Promise(function (resolve) {
    const http = require('http');
    const https = require('https');
    let target;
    try { target = new URL(String(url)); } catch (err) { resolve({ ok: false }); return; }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') { resolve({ ok: false }); return; }
    const mod = target.protocol === 'https:' ? https : http;
    let done = false;
    function finish(v) { if (!done) { done = true; resolve(v); } }
    const req = mod.request({
      hostname: target.hostname,
      port: target.port || undefined,
      path: target.pathname + target.search,
      method: 'GET',
      headers: {
        'User-Agent': FAVICON_UA,
        'Accept': 'text/html,application/xhtml+xml,image/avif,image/webp,image/*,*/*;q=0.8'
      },
      timeout: timeoutMs || 8000
    }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if ((redirects || 0) >= 3) { finish({ ok: false }); return; }
        let next;
        try { next = new URL(res.headers.location, url).href; } catch (err) { finish({ ok: false }); return; }
        faviconFetch(next, maxBytes, timeoutMs, (redirects || 0) + 1, allowTruncate).then(finish);
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', function (c) {
        size += c.length;
        if (size <= maxBytes) { chunks.push(c); return; }
        if (allowTruncate) {
          // HTML 只需 <head> 里的 <link rel=icon>，读够就停，不必等整页
          finish({ ok: true, truncated: true, status: res.statusCode, type: res.headers['content-type'] || '', buffer: Buffer.concat(chunks), finalUrl: url });
          req.destroy();
        } else {
          req.destroy();
          finish({ ok: false, tooLarge: true });
        }
      });
      res.on('end', function () {
        finish({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          type: res.headers['content-type'] || '',
          buffer: Buffer.concat(chunks),
          finalUrl: url
        });
      });
    });
    req.on('timeout', function () { req.destroy(); finish({ ok: false }); });
    req.on('error', function () { finish({ ok: false }); });
    req.end();
  });
}

// 站点根目录没有 favicon.ico（或返回 HTML）时，读取首页 <link rel=icon> 并把图标内嵌缓存
async function probeFavicon(pageUrl) {
  let target;
  try { target = new URL(String(pageUrl)); } catch (err) { return state.favicons || {}; }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') return state.favicons || {};
  const host = target.hostname.toLowerCase();
  if (!host) return state.favicons || {};
  if (!state.favicons) state.favicons = {};
  if (state.favicons[host]) return state.favicons;
  // 探测失败的域名 24 小时内不重复请求，避免每次启动都去撞一次超时
  if (!state.faviconFailures) state.faviconFailures = {};
  if (Date.now() - (state.faviconFailures[host] || 0) < 24 * 3600 * 1000) return state.favicons;
  function fail() {
    state.faviconFailures[host] = Date.now();
    saveState();
    return state.favicons;
  }

  const html = await faviconFetch(pageUrl, 320 * 1024, 9000, 0, true);
  if (!html.ok || !html.buffer || !html.buffer.length) return fail();
  const text = html.buffer.toString('utf8');
  const tags = [];
  const re = /<link\b[^>]*>/gi;
  let m;
  while ((m = re.exec(text)) !== null && tags.length < 60) tags.push(m[0]);

  const candidates = [];
  tags.forEach(function (tag) {
    const rel = (tag.match(/\brel\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    if (!/icon/i.test(rel)) return;
    const media = (tag.match(/\bmedia\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    if (/dark/i.test(media)) return;           // 跳过深色模式专用图标
    const href = (tag.match(/\bhref\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    if (!href) return;
    let abs;
    try { abs = new URL(href, html.finalUrl || pageUrl).href; } catch (err) { return; }
    if (!/^https?:/i.test(abs)) return;
    // 优先 rel=icon / shortcut icon，apple-touch-icon 与 mask-icon 作兜底
    const score = /mask-icon/i.test(rel) ? 2 : (/apple-touch/i.test(rel) ? 1 : 0);
    candidates.push({ url: abs, score: score });
  });
  candidates.sort(function (a, b) { return a.score - b.score; });

  for (const c of candidates.slice(0, 6)) {
    const img = await faviconFetch(c.url, 256 * 1024, 8000, 0);
    if (!img.ok || !img.buffer || !img.buffer.length) continue;
    const mime = String(img.type || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon|svg\+xml)$/i.test(mime)) continue;
    // 内嵌成 data URI：不受 CDN 防盗链、页面 CSP 与离线状态影响
    const dataUri = 'data:' + mime + ';base64,' + img.buffer.toString('base64');
    state.favicons[host] = dataUri.length <= 200000 ? dataUri : c.url;
    delete state.faviconFailures[host];
    saveState();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('favicons-updated', state.favicons);
    }
    return state.favicons;
  }
  return fail();
}

/* ---------------- IPC ---------------- */

function registerIpc() {
  // 网页区域内拖入本地文件（图片/视频/PDF 等）：不弹新窗口，改为应用内新标签打开
  // 本地文件浏览页的工具按钮：只允许 file:// 来源，避免网页滥用 shell
  function viewerLocalPath(src) {
    if (typeof src !== 'string' || !/^file:\/\//i.test(src)) return '';
    try { return fileURLToPath(src); } catch (err) { return ''; }
  }
  ipcMain.on('viewer-open-external', function (evt, src) {
    const p = viewerLocalPath(src);
    if (p) shell.openPath(p).catch(function () {});
  });
  ipcMain.on('viewer-show-in-folder', function (evt, src) {
    const p = viewerLocalPath(src);
    if (p) shell.showItemInFolder(p);
  });
  ipcMain.on('viewer-copy-text', function (evt, text) {
    if (typeof text === 'string' && text.length < 4096) clipboard.writeText(text);
  });

  // 当前活动 webview：由渲染层在切换标签时上报，供右键/命令面板的导出与录制定位目标页面
  ipcMain.on('set-active-guest', function (evt, id) {
    const n = Number(id);
    if (Number.isInteger(n) && n > 0) {
      const c = webContents.fromId(n);
      if (c && c.getType() === 'webview') activeGuestId = n;
    }
  });
  ipcMain.handle('export-page-image', async function (evt, full) {
    const c = activeGuestContents();
    if (!c) { notifyStatus(t('请先打开一个网页标签', 'Open a web page tab first')); return false; }
    await savePageAsImage(c, !!full);
    return true;
  });
  ipcMain.handle('export-page-video', async function () {
    const c = activeGuestContents();
    if (!c) { notifyStatus(t('请先打开一个网页标签', 'Open a web page tab first')); return false; }
    await savePageVideo(c);
    return true;
  });
  ipcMain.handle('print-page', function () {
    const c = activeGuestContents();
    if (!c) return { ok: false, error: '请先打开一个网页标签' };
    try {
      c.print({ printBackground: true }, function (ok, reason) {
        if (!ok) notifyStatus(t('打印未完成：', 'Printing did not complete: ') + String(reason || t('已取消', 'cancelled')));
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
  ipcMain.handle('record-page-video', async function () {
    if (recording) { await stopPageRecording(); return true; }
    const c = activeGuestContents();
    if (!c) { notifyStatus(t('请先打开一个网页标签', 'Open a web page tab first')); return false; }
    try { await startPageRecording(c, 15); } catch (err) { notifyStatus(t('录制启动失败：', 'Failed to start recording: ') + (err && err.message ? err.message : err)); }
    return true;
  });

  ipcMain.on('drop-files-to-tabs', function (evt, paths) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    (Array.isArray(paths) ? paths : []).slice(0, 10).forEach(function (p) {
      if (typeof p !== 'string' || !p) return;
      try { mainWindow.webContents.send('open-url-in-new-tab', pathToFileURL(p).href); }
      catch (err) { /* 忽略无效路径 */ }
    });
  });

  ipcMain.handle('get-data', function () {
    return {
      settings: state.settings,
      bookmarks: state.bookmarks,
      history: state.history.slice(0, 200),
      downloads: downloadRecords(),
      passwordMeta: passwordMeta(),
      downloadsDir: getDownloadsDir(),
      webviewPreload: pathToFileURL(path.join(__dirname, 'webview-preload.js')).href,
      viewerUrl: pathToFileURL(path.join(__dirname, 'assets', 'viewer.html')).href,
      favicons: state.favicons || {},
      session: state.session || null,
      scenes: state.scenes || [],
      containers: state.containers || [],
      containerRules: state.containerRules || []
    };
  });

  // 标签会话：由渲染层在标签变化时上报，写入数据文件供下次启动恢复
  ipcMain.handle('save-session', function (evt, sess) {
    if (!sess || typeof sess !== 'object' || !Array.isArray(sess.tabs)) return false;
    state.session = {
      tabs: sess.tabs.slice(0, 40).map(function (t) {
        return {
          id: String(t.id || '').slice(0, 64),
          title: String(t.title || '').slice(0, 300),
          url: String(t.url || '').slice(0, 2048),
          pinned: !!t.pinned,
          partition: String(t.partition || '').slice(0, 64),
          incognito: !!t.incognito,
          containerId: String(t.containerId || '').slice(0, 40)
        };
      }),
      activeId: String(sess.activeId || '').slice(0, 64),
      savedAt: Date.now()
    };
    saveState();
    return true;
  });

  // 网页图标：webview 的 page-favicon-updated 上报后按域名缓存，供标签/收藏/首页显示
  ipcMain.handle('set-favicon', function (evt, pageUrl, iconUrl) {
    if (!pageUrl || !iconUrl || typeof iconUrl !== 'string' || iconUrl.length > 32768) return state.favicons || {};
    let host = '';
    try { host = new URL(String(pageUrl)).hostname.toLowerCase(); } catch (err) { return state.favicons || {}; }
    if (!host || !/^(https?:|data:image\/)/i.test(iconUrl)) return state.favicons || {};
    if (!state.favicons) state.favicons = {};
    // 主动探测得到的内嵌图标更可靠，不被页面后续上报的（可能 404 的）URL 覆盖
    const existing = state.favicons[host];
    if (existing && /^data:image\//i.test(existing)) return state.favicons;
    if (state.favicons[host] === iconUrl) return state.favicons;
    state.favicons[host] = iconUrl;
    saveState();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('favicons-updated', state.favicons);
    }
    return state.favicons;
  });

  ipcMain.handle('probe-favicon', async function (evt, pageUrl) { return probeFavicon(pageUrl); });

  // 默认浏览器状态与设置入口（Win10/11 必须由用户在系统设置里点选）
  ipcMain.handle('default-browser-status', function () {
    return { isDefault: isDefaultBrowser(), windows: process.platform === 'win32' };
  });
  ipcMain.handle('set-default-browser', async function () {
    const registered = registerDefaultBrowserCapabilities();
    try {
      // Win11 可直接定位到 SimpleWeb 的默认关联设置页；Win10 会回退到默认应用页
      await shell.openExternal('ms-settings:defaultapps?registeredAppUser=' + encodeURIComponent(APP_CLIENT_NAME));
    } catch (err) {
      console.error('[default-browser] 打开系统设置失败：', err.message);
    }
    return { registered: registered, isDefault: isDefaultBrowser() };
  });

  // 扩展（插件）管理：从本地文件夹安装 unpacked Chrome 扩展
  ipcMain.handle('list-extensions', function () { return extensionList(); });
  ipcMain.handle('add-extension', async function () {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t('选择扩展文件夹（含 manifest.json）', 'Choose extension folder (with manifest.json)'),
      properties: ['openDirectory']
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) {
      return { ok: false, canceled: true, items: extensionList() };
    }
    const dir = res.filePaths[0];
    const manifestFile = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manifestFile)) {
      return { ok: false, error: '所选文件夹里没有 manifest.json', items: extensionList() };
    }
    let mf;
    try {
      mf = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    } catch (err) {
      return { ok: false, error: 'manifest.json 无法解析：' + err.message, items: extensionList() };
    }
    if ((state.extensions || []).some(function (e) { return e.path === dir; })) {
      return { ok: false, error: '该扩展已经安装', items: extensionList() };
    }
    if (isIncompatibleExtension({ name: (mf.name || '') + ' ' + path.basename(dir), path: dir })) {
      return {
        ok: false,
        error: '用户脚本管理器类扩展（篡改猴等）与 Electron 内核不兼容，请用「设置 → 用户脚本」',
        items: extensionList()
      };
    }
    try {
      const ext = await extensionSession().loadExtension(dir, { allowFileAccess: true });
      const meta = readExtensionMeta(dir, mf, ext.id);
      state.extensions.push({
        id: ext.id,
        name: meta.name || ext.name || path.basename(dir),
        version: mf.version || '',
        path: dir,
        showInBar: false,
        popup: meta.popup,
        icon: meta.icon
      });
      saveState();
      console.log('[extension] 已安装：' + meta.name + ' (' + ext.id + ')');
      return { ok: true, name: meta.name || path.basename(dir), items: extensionList() };
    } catch (err) {
      return { ok: false, error: '加载失败：' + err.message, items: extensionList() };
    }
  });
  ipcMain.handle('set-extension-bar', function (evt, id, show) {
    const ext = (state.extensions || []).find(function (e) { return e.id === id; });
    if (ext) { ext.showInBar = !!show; saveState(); }
    return extensionList();
  });
  ipcMain.handle('remove-extension', function (evt, id) {
    try { extensionSession().removeExtension(id); }
    catch (err) { console.error('[extension] 卸载失败：', err.message); }
    state.extensions = (state.extensions || []).filter(function (e) { return e.id !== id; });
    saveState();
    return extensionList();
  });

  /* 内置用户脚本：管理 + 注入 + GM_* 兼容层后端 */
  ipcMain.handle('list-userscripts', function () { return userscriptList(); });
  ipcMain.handle('get-userscript-source', function (evt, id) {
    const e = (state.userscripts || []).find(function (x) { return x.id === id; });
    return e ? { id: e.id, name: e.name, source: e.source } : null;
  });
  ipcMain.handle('install-userscript-file', async function () {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t('选择用户脚本（.user.js）', 'Choose userscript (.user.js)'),
      properties: ['openFile'],
      filters: [
        { name: t('用户脚本', 'Userscripts'), extensions: ['user.js', 'js'] },
        { name: t('所有文件', 'All files'), extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) {
      return { ok: false, canceled: true, items: userscriptList() };
    }
    const file = res.filePaths[0];
    let source;
    try { source = fs.readFileSync(file, 'utf8'); }
    catch (err) { return { ok: false, error: '读取失败：' + err.message, items: userscriptList() }; }
    return Object.assign(addUserscriptFromSource(source), { file: file });
  });
  ipcMain.handle('add-userscript', function (evt, source) {
    return addUserscriptFromSource(source);
  });
  ipcMain.handle('set-userscript-enabled', function (evt, id, enabled) {
    const e = (state.userscripts || []).find(function (x) { return x.id === id; });
    if (e) { e.enabled = !!enabled; saveState(); }
    return userscriptList();
  });
  // 仅手动执行：不随网页自动注入，只在标签栏 JS 菜单或脚本面板点「执行」时运行
  ipcMain.handle('set-userscript-manual', function (evt, id, manual) {
    const e = (state.userscripts || []).find(function (x) { return x.id === id; });
    if (e) { e.manual = !!manual; saveState(); }
    return userscriptList();
  });
  ipcMain.handle('update-userscript', function (evt, spec) {
    const e = (state.userscripts || []).find(function (x) { return x.id === spec.id; });
    if (!e) return userscriptList();
    if (typeof spec.source === 'string' && spec.source.trim()) {
      if (Buffer.byteLength(spec.source, 'utf8') > USERSCRIPT_MAX_SIZE) return userscriptList();
      const meta = parseUserscriptMeta(spec.source);
      e.source = spec.source;
      e.description = meta.description; e.version = meta.version;
      e.namespace = meta.namespace; e.matches = meta.matches;
      e.includes = meta.includes; e.excludes = meta.excludes;
      e.excludeMatches = meta.excludeMatches; e.runAt = meta.runAt;
      e.grants = meta.grants; e.metaStr = meta.metaStr;
      if (meta.name) e.name = meta.name;
    }
    if (typeof spec.name === 'string' && spec.name.trim()) e.name = spec.name.trim();
    saveState();
    return userscriptList();
  });
  ipcMain.handle('remove-userscript', function (evt, id) {
    state.userscripts = (state.userscripts || []).filter(function (e) { return e.id !== id; });
    delete state.userscriptValues[id];
    saveState();
    return userscriptList();
  });
  ipcMain.handle('get-userscripts-for', function (evt, url, opts) { return userscriptsForUrl(url, opts); });
  // GM_* 数据持久化
  ipcMain.handle('us-value-get', function (evt, id, key, def) {
    const store = userscriptStore(id);
    return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : def;
  });
  ipcMain.handle('us-value-set', function (evt, id, key, value) {
    userscriptStore(id)[key] = value; saveState(); return true;
  });
  ipcMain.handle('us-value-delete', function (evt, id, key) {
    delete userscriptStore(id)[key]; saveState(); return true;
  });
  ipcMain.handle('us-value-list', function (evt, id) {
    return Object.keys(userscriptStore(id));
  });
  ipcMain.handle('us-value-all', function (evt, id) {
    return Object.assign({}, userscriptStore(id));
  });
  ipcMain.handle('us-request', function (evt, options) { return userscriptHttpRequest(options || {}); });
  ipcMain.handle('us-open-tab', function (evt, url) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('open-url-in-new-tab', url);
      return true;
    }
    return false;
  });
  ipcMain.handle('us-notify', function (evt, text, title) {
    notifyStatus((title ? title + '：' : '') + String(text || ''));
    return true;
  });
  ipcMain.handle('us-clipboard', function (evt, text) {
    try { clipboard.writeText(String(text == null ? '' : text)); return true; }
    catch (err) { return false; }
  });

  // 密码保险库：查询是否已设置密钥、当前是否已解锁
  ipcMain.handle('vault-status', function () {
    return {
      initialized: !!(state.vaultCheck && state.vaultCheck.data),
      unlocked: !!vaultKey && isVaultKeyValid()
    };
  });

  // 保险库密钥在渲染层的持久化：用系统级加密（Windows DPAPI / macOS Keychain）包一层，
  // 避免把用户 key 明文留在 localStorage（旧版本明文值仍可读取并自动迁移）
  ipcMain.handle('vault-protect-key', function (evt, key) {
    const k = String(key || '');
    if (!k) return '';
    if (!safeStorage.isEncryptionAvailable()) return k;
    try { return 'jwv1:' + safeStorage.encryptString(k).toString('base64'); }
    catch (err) { return k; }
  });

  ipcMain.handle('vault-unprotect-key', function (evt, stored) {
    const v = String(stored || '');
    if (!v) return '';
    if (v.indexOf('jwv1:') !== 0) return v; // 兼容旧版明文
    try {
      if (!safeStorage.isEncryptionAvailable()) return '';
      return safeStorage.decryptString(Buffer.from(v.slice(5), 'base64'));
    } catch (err) { return ''; }
  });

  // 应用密钥（首次设置或解锁），成功与否由 result 表达，不抛异常
  ipcMain.handle('vault-set-key', function (evt, key) {
    return applyVaultKey(key);
  });

  // 锁定（清空内存中的密钥）
  ipcMain.handle('vault-lock', function () {
    vaultKey = '';
    return true;
  });

  // 渲染层回复 askRenderer 发起的交互
  ipcMain.handle('answer-ask', function (evt, requestId, payload) {
    console.log('[vault] answer <- id=' + requestId + ' ' + JSON.stringify(payload || {}));
    const resolve = pendingAsks[requestId];
    if (resolve) {
      delete pendingAsks[requestId];
      resolve(payload || { confirmed: false });
    }
    return true;
  });

  ipcMain.handle('save-settings', function (evt, settings) {
    state.settings = Object.assign({}, state.settings, settings || {});
    if (Object.prototype.hasOwnProperty.call(settings || {}, 'customApps')) {
      state.settings.customApps = sanitizeCustomApps(state.settings.customApps);
    }
    if (Object.prototype.hasOwnProperty.call(settings || {}, 'searchEngines')) {
      state.settings.searchEngines = sanitizeSearchEngines(state.settings.searchEngines);
      const custom = state.settings.searchEngines.find(function (e) { return e.id === 'custom'; });
      if (custom) state.settings.customSearchUrl = custom.url;
    }
    if (!state.settings.searchEngines.some(function (e) { return e.id === state.settings.searchEngine; })) {
      state.settings.searchEngine = state.settings.searchEngines[0].id;
    }
    state.settings.theme = THEMES.indexOf(state.settings.theme) !== -1 ? state.settings.theme : 'light';
    state.settings.language = state.settings.language === 'en' ? 'en' : 'zh';
    saveState();
    applyRequestBlocker();
    ensureDir(getDownloadsDir());
    applyLoginItem();
    if (tray && !tray.isDestroyed()) tray.setContextMenu(buildTrayMenu());
    return state.settings;
  });

  // 数据管理：导出为单文件 JSON / 从备份导入 / 清除浏览数据
  ipcMain.handle('export-data', async function () {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '窗口不可用' };
    const res = await dialog.showSaveDialog(mainWindow, {
      title: t('导出简网数据', 'Export SimpleWeb data'),
      defaultPath: path.join(getDownloadsDir(), t('简网数据-', 'SimpleWeb-data-') + new Date().toISOString().slice(0, 10) + '.json'),
      filters: [{ name: t('JSON 数据文件', 'JSON data file'), extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
    try {
      const payload = { app: 'SimpleWeb', version: 1, exportedAt: Date.now(), data: state };
      fs.mkdirSync(path.dirname(res.filePath), { recursive: true });
      fs.writeFileSync(res.filePath, JSON.stringify(payload, null, 2), 'utf8');
      notifySaved(t('数据已导出', 'Data exported'), res.filePath, t('（含收藏、历史、脚本、图标与加密后的密码）', '(includes bookmarks, history, scripts, favicons and encrypted passwords)'));
      return { ok: true, filePath: res.filePath };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  ipcMain.handle('import-data', async function () {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, error: '窗口不可用' };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t('导入简网数据', 'Import SimpleWeb data'), properties: ['openFile'],
      filters: [{ name: t('JSON 数据文件', 'JSON data file'), extensions: ['json'] }]
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) return { ok: false, cancelled: true };
    try {
      const raw = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
      const incoming = raw && raw.data ? raw.data : raw;
      if (!incoming || typeof incoming !== 'object' || !Array.isArray(incoming.bookmarks)) {
        return { ok: false, error: '不是有效的简网数据文件' };
      }
      // 导入前强制留下当前数据的备份，便于误操作后回滚
      try { fs.copyFileSync(dataFile, dataFile + '.before-import'); } catch (err) { /* 忽略 */ }
      state = parseState(incoming);
      saveState();
      applyRequestBlocker();
      ensureDir(getDownloadsDir());
      broadcastVaultStatus();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('favicons-updated', state.favicons || {});
        mainWindow.webContents.send('downloads-updated', downloadRecords());
      }
      return { ok: true };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  ipcMain.handle('clear-browsing-data', async function (evt, opts) {
    const o = opts || {};
    if (o.history) state.history = [];
    if (o.downloads) state.downloads = [];
    if (o.favicons) { state.favicons = {}; state.faviconFailures = {}; }
    if (o.session) state.session = null;
    if (o.cache) {
      try { await extensionSession().clearCache(); } catch (err) { /* 忽略 */ }
      try { await extensionSession().clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'cachestorage'] }); }
      catch (err) { /* 忽略 */ }
    }
    saveState();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('downloads-updated', downloadRecords());
      mainWindow.webContents.send('favicons-updated', state.favicons || {});
    }
    return { ok: true };
  });

  ipcMain.handle('choose-download-dir', async function () {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t('选择下载目录', 'Choose download folder'),
      defaultPath: getDownloadsDir(),
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });

  // 添加网址收藏：bookmark = { name, url, folderId? }，folderId 为空表示根目录
  ipcMain.handle('add-bookmark', function (evt, bookmark) {
    if (!bookmark || !bookmark.url) return state.bookmarks;
    if (!bookmarkExists(state.bookmarks, bookmark.url)) {
      insertBookmark(state.bookmarks, bookmark.folderId || '', {
        id: uid('bm'),
        name: bookmark.name || bookmark.url,
        url: bookmark.url
      });
      saveState();
    }
    return state.bookmarks;
  });

  // 新建文件夹：folder = { name, parentId? }，parentId 为空表示根目录
  ipcMain.handle('add-folder', function (evt, folder) {
    const name = folder && String(folder.name || '').trim();
    if (!name) return state.bookmarks;
    insertBookmark(state.bookmarks, folder.parentId || '', {
      id: uid('fld'),
      type: 'folder',
      name: name,
      children: []
    });
    saveState();
    return state.bookmarks;
  });

  // 选择本地程序文件（用于「程序收藏」）
  ipcMain.handle('choose-app-file', async function () {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: t('选择本地程序', 'Choose local app'),
      properties: ['openFile'],
      filters: [
        { name: t('程序 / 快捷方式', 'Programs / shortcuts'), extensions: ['exe', 'bat', 'cmd', 'com', 'lnk'] },
        { name: t('所有文件', 'All files'), extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths || !res.filePaths[0]) return null;
    return res.filePaths[0];
  });

  // 新增程序收藏：spec = { name, path, args, cwd, folderId }
  ipcMain.handle('add-app', function (evt, spec) {
    if (!spec || !String(spec.path || '').trim()) return state.bookmarks;
    const p = String(spec.path).trim();
    insertBookmark(state.bookmarks, spec.folderId || '', {
      id: uid('app'),
      type: 'app',
      name: String(spec.name || '').trim() || path.basename(p),
      path: p,
      args: String(spec.args || '').trim(),
      cwd: String(spec.cwd || '').trim()
    });
    saveState();
    return state.bookmarks;
  });

  // 编辑程序收藏的名称 / 路径 / 参数 / 工作目录
  ipcMain.handle('update-app', function (evt, spec) {
    if (!spec || !spec.id) return state.bookmarks;
    const found = findBookmarkNode(state.bookmarks, spec.id);
    if (!found || found.node.type !== 'app') return state.bookmarks;
    if (String(spec.name || '').trim()) found.node.name = String(spec.name).trim();
    if (String(spec.path || '').trim()) found.node.path = String(spec.path).trim();
    found.node.args = String(spec.args || '').trim();
    found.node.cwd = String(spec.cwd || '').trim();
    saveState();
    return state.bookmarks;
  });

  ipcMain.handle('launch-app', function (evt, id) {
    const found = id && findBookmarkNode(state.bookmarks, id);
    if (!found || found.node.type !== 'app') return { ok: false, error: '未找到该程序收藏' };
    return launchApp(found.node);
  });

  /* ---------------- 常用程序 / 场景工作台 / 容器标签 ---------------- */

  ipcMain.handle('list-common-apps', function () {
    const APP_EN = { 'sys-notepad': 'Notepad', 'sys-calc': 'Calculator', 'sys-explorer': 'File Explorer', 'sys-cmd': 'Command Prompt', 'sys-powershell': 'PowerShell', 'sys-taskmgr': 'Task Manager', 'sys-mspaint': 'Paint', 'sys-regedit': 'Registry Editor' };
    const sys = COMMON_APPS.map(function (a) { return { id: a.id, name: t(a.name, APP_EN[a.id] || a.name), cmd: a.cmd }; });
    const custom = sanitizeCustomApps(state.settings.customApps).map(function (a) {
      return { id: 'custom:' + a.id, name: a.name, cmd: a.path, custom: true };
    });
    // 自定义程序排在前面：统一搜索默认只展示前 4 个常用程序，用户自己的程序优先
    return custom.concat(sys);
  });
  ipcMain.handle('launch-common-app', function (evt, id) {
    const key = String(id || '');
    if (key.indexOf('custom:') === 0) {
      const a = sanitizeCustomApps(state.settings.customApps).find(function (x) { return x.id === key.slice(7); });
      if (!a) return { ok: false, error: '未找到该程序' };
      return launchApp({ path: a.path, args: a.args });
    }
    const a = COMMON_APPS.find(function (x) { return x.id === key; });
    if (!a) return { ok: false, error: '未找到该程序' };
    try {
      const child = spawn(a.cmd, [], { detached: true, stdio: 'ignore', shell: true });
      child.on('error', function (err) { console.error('[app] launch failed:', err && err.message); });
      child.unref();
      return { ok: true };
    } catch (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; }
  });
  ipcMain.handle('launch-app-path', function (evt, spec) {
    if (!spec || typeof spec.path !== 'string' || spec.path.length > 1024) return { ok: false, error: '无效的程序路径' };
    return launchApp({ path: spec.path, args: String(spec.args || ''), cwd: String(spec.cwd || '') });
  });
  ipcMain.handle('save-scenes', function (evt, scenes) {
    state.scenes = (Array.isArray(scenes) ? scenes : []).slice(0, 40).map(function (s, i) {
      return {
        id: String(s.id || ('sc-' + i)).slice(0, 40),
        name: String(s.name || ('场景' + (i + 1))).slice(0, 60),
        color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#4c8dff',
        urls: (Array.isArray(s.urls) ? s.urls : []).slice(0, 40).map(function (u) {
          return { name: String(u.name || '').slice(0, 120), url: String(u.url || '').slice(0, 2048) };
        }).filter(function (u) { return u.url; }),
        apps: (Array.isArray(s.apps) ? s.apps : []).slice(0, 40).map(function (a) {
          return { id: String(a.id || '').slice(0, 64), name: String(a.name || '').slice(0, 120),
                   path: String(a.path || '').slice(0, 1024), args: String(a.args || '').slice(0, 512) };
        }),
        scripts: (Array.isArray(s.scripts) ? s.scripts : []).slice(0, 60).map(function (x) { return String(x).slice(0, 64); }),
        containerId: String(s.containerId || '').slice(0, 40)
      };
    });
    saveState();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('scenes-updated', state.scenes);
    return state.scenes;
  });
  ipcMain.handle('save-containers', function (evt, list) {
    state.containers = (Array.isArray(list) ? list : []).slice(0, 20).map(function (c, i) {
      return {
        id: String(c.id || ('ct-' + i)).slice(0, 40),
        name: String(c.name || ('容器' + (i + 1))).slice(0, 40),
        color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#4c8dff'
      };
    });
    // 删除容器时，清掉指向它的域名规则，避免下次打开又被分进不存在的容器
    state.containerRules = (state.containerRules || []).filter(function (r) {
      return state.containers.some(function (c) { return c.id === r.containerId; });
    });
    saveState();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('containers-updated', state.containers);
      mainWindow.webContents.send('container-rules-updated', state.containerRules);
    }
    return state.containers;
  });
  ipcMain.handle('save-container-rules', function (evt, list) {
    state.containerRules = sanitizeContainerRules(list).filter(function (r) {
      return (state.containers || []).some(function (c) { return c.id === r.containerId; });
    });
    saveState();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('container-rules-updated', state.containerRules);
    return state.containerRules;
  });

  // 重命名网址或文件夹
  ipcMain.handle('rename-bookmark', function (evt, id, name) {
    const value = String(name || '').trim();
    const found = id && findBookmarkNode(state.bookmarks, id);
    if (found && value) {
      found.node.name = value;
      saveState();
    }
    return state.bookmarks;
  });

  // 拖拽调整位置：spec = { id, parentId（'' 为根目录）, beforeId（插到该节点前，空则追加末尾） }
  ipcMain.handle('move-bookmark', function (evt, spec) {
    if (!spec || !spec.id) return state.bookmarks;
    const found = findBookmarkNode(state.bookmarks, spec.id);
    if (!found) return state.bookmarks;

    let targetList = state.bookmarks;
    if (spec.parentId) {
      const target = findBookmarkNode(state.bookmarks, spec.parentId);
      if (!target || target.node.type !== 'folder') return state.bookmarks;
      if (found.node.type === 'folder' && (spec.parentId === spec.id || containsNode(found.node, spec.parentId))) {
        return state.bookmarks; // 禁止移入自身或后代
      }
      if (!Array.isArray(target.node.children)) target.node.children = [];
      targetList = target.node.children;
    }

    const node = found.list.splice(found.index, 1)[0];
    let idx = targetList.length;
    if (spec.beforeId) {
      const bi = targetList.findIndex(function (n) { return n.id === spec.beforeId; });
      if (bi !== -1) idx = bi;
    }
    targetList.splice(Math.min(idx, targetList.length), 0, node);
    saveState();
    return state.bookmarks;
  });

  // 删除：传入 id（网址或文件夹，文件夹递归删除）；兼容旧调用传入 url
  ipcMain.handle('remove-bookmark', function (evt, idOrUrl) {
    const found = findBookmarkNode(state.bookmarks, idOrUrl);
    if (found) {
      found.list.splice(found.index, 1);
      saveState();
      return state.bookmarks;
    }
    // 兼容旧数据：按 url 在树中删除
    function removeByUrl(list) {
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (n.url === idOrUrl) { list.splice(i, 1); return true; }
        if (n.type === 'folder' && Array.isArray(n.children) && removeByUrl(n.children)) return true;
      }
      return false;
    }
    if (removeByUrl(state.bookmarks)) saveState();
    return state.bookmarks;
  });

  ipcMain.handle('add-history', function (evt, entry) {
    if (!entry || !entry.url || !/^https?:\/\//i.test(entry.url)) return state.history;
    const last = state.history[0];
    if (last && last.url === entry.url && last.title === entry.title) return state.history;
    state.history.unshift({
      id: uid('hi'),
      title: entry.title || entry.url,
      url: entry.url,
      date: Date.now()
    });
    state.history = state.history.slice(0, 300);
    saveState();
    return state.history.slice(0, 200);
  });

  ipcMain.handle('clear-history', function () {
    state.history = [];
    saveState();
    return true;
  });

  // 列表只返回元信息，明文绝不预先下发；查看时须用 key 经 reveal-password 解密
  ipcMain.handle('get-passwords', function () {
    return state.passwords.map(function (p) {
      return {
        id: p.id,
        site: p.site,
        username: p.username,
        date: p.date
      };
    });
  });

  // 用用户录入的 key 解密单条密码（显示/复制时调用）
  ipcMain.handle('reveal-password', function (evt, id, key) {
    const rec = state.passwords.find(function (p) { return p.id === id; });
    if (!rec) return { ok: false, error: 'not-found' };
    if (!verifyKeyAgainstCheck(key)) return { ok: false, error: 'wrong-key' };
    const plain = decryptPasswordWithKey(rec.password, key);
    if (plain === '[密钥错误]') return { ok: false, error: 'wrong-key' };
    return { ok: true, password: plain };
  });

  ipcMain.handle('add-password', function (evt, entry) {
    if (!entry || !entry.site) return passwordMeta();
    state.passwords.unshift({
      id: uid('pw'),
      site: String(entry.site),
      username: String(entry.username || ''),
      password: encryptPassword(entry.password),
      date: Date.now()
    });
    saveState();
    return passwordMeta();
  });

  ipcMain.handle('remove-password', function (evt, id) {
    state.passwords = state.passwords.filter(function (p) { return p.id !== id; });
    saveState();
    return passwordMeta();
  });

  // 登录凭据统一处理：send 与 invoke 两个通道共用，保证 webview 上报不丢
  // - 已有记录且已解锁：静默覆盖更新
  // - 新站点：一律询问「是否保存」；已解锁时不再要求录入密钥
  async function processCredentials(entry) {
    if (!entry || !entry.password) return { ok: false, reason: 'empty' };
    const key = siteKey(entry.site);
    if (!key) return { ok: false, reason: 'no-site' };
    const username = String(entry.username || '').trim();
    const password = String(entry.password);
    console.log('[vault] credential report site=' + key + ' user=' + (username || '(empty)') + ' reason=' + (entry.reason || ''));
    const existing = state.passwords.find(function (p) {
      return siteKey(p.site) === key && String(p.username || '') === username;
    });
    const unlocked = !!(vaultKey && isVaultKeyValid());

    if (existing && unlocked) {
      if (decryptPassword(existing.password) !== password) {
        existing.password = encryptPassword(password);
        existing.date = Date.now();
        saveState();
        console.log('[vault] credential updated site=' + key);
      }
      return { ok: true, mode: 'updated' };
    }
    // 已有记录但未解锁：无法解密比对，跳过以免反复打扰
    if (existing) { console.log('[vault] skip: existing-locked'); return { ok: false, reason: 'existing-locked' }; }

    const dedup = key + '|' + username;
    const now = Date.now();
    const rec = saveAskedAt[dedup];
    const cooldown = rec && rec.refused ? ASK_REFUSE_COOLDOWN : ASK_COOLDOWN;
    if (rec && now - rec.at < cooldown) { console.log('[vault] skip: cooldown'); return { ok: false, reason: 'cooldown' }; }
    saveAskedAt[dedup] = { at: now, refused: false };
    console.log('[vault] asking save site=' + key + ' unlocked=' + unlocked);

    const ans = await askRenderer('ask-save-password', { site: key, username: username, unlocked: unlocked });
    if (!ans || !ans.confirmed) {
      saveAskedAt[dedup] = { at: Date.now(), refused: true };
      console.log('[vault] save declined/timeout');
      return { ok: false, reason: 'declined' };
    }
    // key 可能已由渲染层通过 vault-set-key 解锁；仅在明确传入时才应用（双保险）
    if (ans.key) {
      const res = applyVaultKey(ans.key);
      if (!res.ok) { console.log('[vault] key rejected via ask'); return { ok: false, reason: 'key' }; }
      console.log('[vault] key applied via ask');
    }
    if (!(vaultKey && isVaultKeyValid())) { console.log('[vault] still locked, abort save'); return { ok: false, reason: 'locked' }; }
    state.passwords.unshift({ id: uid('pw'), site: key, username: username, password: encryptPassword(password), date: Date.now() });
    saveState();
    broadcastVaultStatus();
    console.log('[vault] credential saved site=' + key);
    return { ok: true, mode: 'saved' };
  }

  ipcMain.on('save-credentials', function (evt, entry) { processCredentials(entry); });
  ipcMain.handle('report-credentials', function (evt, entry) { return processCredentials(entry); });

  // 网页登录界面查询凭据：
  // - 已解锁：直接返回（自动填入，不提示录入 key）
  // - 未解锁且该站有记录：询问是否使用，同意后录入 key 解锁再填入
  ipcMain.handle('find-credentials', async function (evt, site) {
    const key = siteKey(site);
    if (!key) return [];
    const matches = state.passwords.filter(function (p) { return siteKey(p.site) === key; });
    if (!matches.length) return [];
    if (vaultKey && isVaultKeyValid()) {
      return matches.map(function (p) {
        return { username: String(p.username || ''), password: decryptPassword(p.password) };
      });
    }
    if (fillAskedAt[key] && Date.now() - fillAskedAt[key] < ASK_COOLDOWN) return [];
    fillAskedAt[key] = Date.now();
    const ans = await askRenderer('ask-use-password', { site: key, count: matches.length });
    if (!ans || !ans.confirmed) return [];
    if (ans.key) {
      const res = applyVaultKey(ans.key);
      if (!res.ok) return [];
    }
    if (!(vaultKey && isVaultKeyValid())) return [];
    broadcastVaultStatus();
    return matches.map(function (p) {
      return { username: String(p.username || ''), password: decryptPassword(p.password) };
    });
  });

  ipcMain.handle('show-item-in-folder', function (evt, filePath) {
    if (!filePath) return false;
    try {
      if (fs.existsSync(filePath)) {
        if (fs.statSync(filePath).isDirectory()) shell.openPath(filePath);
        else shell.showItemInFolder(filePath);
      }
    } catch (err) {
      console.error('打开文件位置失败：', err);
    }
    return true;
  });

  ipcMain.handle('open-external', function (evt, url) {
    if (/^https?:\/\//i.test(url || '')) shell.openExternal(url);
    return true;
  });

  ipcMain.handle('app-info', function () {
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      platform: process.platform
    };
  });

  ipcMain.handle('clear-downloads', function () {
    state.downloads = [];
    saveState();
    broadcastDownloads();
    return true;
  });

  // 下载面板取消下载：仅对仍在进行中的 DownloadItem 有效
  ipcMain.handle('cancel-download', function (evt, id) {
    const item = downloadItems.get(id);
    if (!item) return false;
    try {
      item.cancel();
      const record = state.downloads.find(function (d) { return d.id === id; });
      if (record) {
        record.state = 'cancelled';
        record.end = Date.now();
        saveState();
        broadcastDownloads();
      }
      return true;
    } catch (err) {
      return false;
    }
  });

  // 无边框窗口的标题栏控制
  ipcMain.on('win-minimize', function () {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });
  ipcMain.on('win-maximize', function () {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('win-close', function () {
    // close 事件里统一按「关闭时最小化到托盘」设置拦截，Alt+F4 与任务栏关闭同样生效
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  });
}

/* ---------------- 开发者工具 & 弹窗转新标签 ---------------- */

/* ---------------- 网页 JS 弹窗：接管原生 dialog，改用应用内带 × 的弹窗 ---------------- */

const jsDialogDebuggers = new Map(); // webContents.id -> { dbg, onMessage }

function hostOfUrl(u) {
  try { return new URL(String(u || '')).hostname || '网页'; } catch (err) { return '网页'; }
}

function attachJsDialogHandler(contents) {
  if (jsDialogDebuggers.has(contents.id)) return;
  try {
    const dbg = contents.debugger;
    const onMessage = function (evt, method, params) {
      if (method !== 'Page.javascriptDialogOpening') return;
      const p = params || {};
      askRenderer('js-dialog', {
        type: String(p.type || 'alert'),
        message: String(p.message || ''),
        defaultValue: String(p.defaultPrompt || ''),
        site: hostOfUrl(p.url)
      }).then(function (ans) {
        try {
          if (!dbg.isAttached()) return;
          dbg.sendCommand('Page.handleJavaScriptDialog', {
            accept: !!(ans && ans.confirmed),
            promptText: (ans && typeof ans.value === 'string') ? ans.value : ''
          });
        } catch (err) { /* dialog 已被页面关闭 */ }
      });
    };
    dbg.attach('1.3');
    // CDP 的 Page 域事件必须先 enable，否则 javascriptDialogOpening 不会上报
    dbg.sendCommand('Page.enable').catch(function () {});
    dbg.on('message', onMessage);
    jsDialogDebuggers.set(contents.id, { dbg: dbg, onMessage: onMessage });
    contents.once('destroyed', function () {
      const rec = jsDialogDebuggers.get(contents.id);
      if (rec) { try { if (rec.dbg.isAttached()) rec.dbg.detach(); } catch (err) { /* 忽略 */ } }
      jsDialogDebuggers.delete(contents.id);
    });
  } catch (err) {
    // 调试端口已被 DevTools 占用时跳过，仍使用 Chromium 原生弹窗
  }
}

// DevTools 需要独占调试通道，打开前释放、关闭后恢复 JS 弹窗接管
function suspendJsDialogHandler(contents) {
  const rec = jsDialogDebuggers.get(contents.id);
  if (rec) { try { if (rec.dbg.isAttached()) rec.dbg.detach(); } catch (err) { /* 忽略 */ } }
}
function resumeJsDialogHandler(contents) {
  const rec = jsDialogDebuggers.get(contents.id);
  if (rec && !rec.dbg.isAttached()) {
    try { rec.dbg.attach('1.3'); rec.dbg.sendCommand('Page.enable').catch(function () {}); }
    catch (err) { /* 忽略 */ }
  }
}

function toggleDevTools(contents) {
  if (!contents || contents.isDestroyed()) return;
  if (contents.isDevToolsOpened()) contents.closeDevTools();
  else { suspendJsDialogHandler(contents); contents.openDevTools({ mode: 'detach' }); }
}

/* ---------------- 网页右键菜单：保存网页 / 网页保存为图片 ---------------- */

function notifyStatus(text) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('status-message', text);
  }
}

// 保存完成/失败的统一提示：状态栏文字 + 可点击「打开文件夹」的气泡
function notifySaved(title, filePath, extra) {
  const text = title + '：' + filePath + (extra ? ' ' + extra : '');
  notifyStatus(text);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('save-notify', { ok: true, title: title, filePath: filePath, extra: extra || '' });
  }
}

function notifySaveFailed(title, error) {
  const text = title + t('失败：', ' failed: ') + (error && error.message ? error.message : String(error || t('未知错误', 'Unknown error')));
  notifyStatus(text);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('save-notify', { ok: false, title: title + t('失败', ' failed'), filePath: '', extra: text });
  }
}

// 用网页标题（或域名）作为保存文件的默认文件名
function defaultPageBaseName(contents) {
  let base = '';
  try { base = (contents.getTitle() || '').replace(/\s+/g, ' ').trim(); } catch (err) { base = ''; }
  base = safeFileName(base).replace(/^\.+$/, '').slice(0, 60).trim();
  if (!base) {
    try { base = safeFileName(new URL(contents.getURL()).hostname) || 'page'; } catch (err) { base = 'page'; }
  }
  return base;
}

async function savePageAsHtml(contents) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  ensureDir(getDownloadsDir());
  const res = await dialog.showSaveDialog(mainWindow, {
    title: t('保存网页', 'Save page'),
    defaultPath: path.join(getDownloadsDir(), defaultPageBaseName(contents) + '.html'),
    filters: [
      { name: t('完整网页（HTML + 资源文件夹）', 'Complete web page (HTML + resources folder)'), extensions: ['html', 'htm'] },
      { name: t('单文件网页（MHTML）', 'Single-file web page (MHTML)'), extensions: ['mhtml'] }
    ]
  });
  if (res.canceled || !res.filePath) return;
  try {
    const ext = path.extname(res.filePath).toLowerCase();
    const saveType = ext === '.mhtml' ? 'MHTML' : 'HTMLComplete';
    // Electron 33 的 savePage 返回 Promise<void>（并无布尔结果），早期代码按返回值判断
    // 会把「已成功写入」误报成「浏览器未写入文件」。以目标文件是否真正落盘为准。
    await contents.savePage(res.filePath, saveType);
    let written = false;
    // 写入是异步的，给最多 ~2.5s 让 Chromium 完成 flush / 资源目录生成
    for (let i = 0; i < 10 && !written; i++) {
      try {
        const st = fs.statSync(res.filePath);
        written = st.isFile() && st.size > 0;
      } catch (err) { /* 尚未生成 */ }
      if (!written) await new Promise(function (r) { setTimeout(r, 250); });
    }
    if (written) notifySaved(t('网页已保存', 'Web page saved'), res.filePath, t(saveType === 'MHTML' ? '（单文件 MHTML）' : '（HTML + 资源文件夹）', saveType === 'MHTML' ? '(single-file MHTML)' : '(HTML + resources folder)'));
    else notifySaveFailed(t('网页保存', 'Save page'), t('浏览器未写入文件', 'Browser did not write the file'));
  } catch (err) {
    console.error('保存网页失败：', err);
    notifySaveFailed(t('网页保存', 'Save page'), err);
  }
}

// Chromium 单次截图尺寸有上限，超长页面只截前 16000 像素并提示
const MAX_FULL_PAGE_HEIGHT = 16000;
const MAX_STITCH_SHOTS = 40;
const waitMs = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

/*
 * 一级方案：真正按滚动位置逐屏截图再拼接（滚动长图），不依赖 CDP / DevTools 端口。
 * Page.captureScreenshot 的 captureBeyondViewport 是 Chromium 按视口分块渲染后内部拼接，
 * fixed/sticky 元素会在每一块重复，看起来像「多个当前页面拼接」；这里改为自己控制滚动，
 * 第一屏保留悬浮导航，之后隐藏 fixed、降级 sticky，得到连续且不重复的整页长图。
 */
async function captureStitchedFullPage(contents, onProgress) {
  const info = await contents.executeJavaScript(
    '(function(){var d=document.documentElement,b=document.body;' +
    'return {total:Math.max(d.scrollHeight,b?b.scrollHeight:0,d.clientHeight),' +
    'vh:window.innerHeight,vw:window.innerWidth,' +
    'x:window.scrollX||window.pageXOffset||0,y:window.scrollY||window.pageYOffset||0};})()'
  );
  if (!info || !info.vh || !info.vw || !info.total) throw new Error('无法获取页面尺寸');

  let cssKey = '';
  const shots = [];
  try {
    cssKey = await contents.insertCSS(
      '.jw-stitch-fixed{visibility:hidden!important}' +
      '.jw-stitch-sticky{position:static!important}'
    );
    await contents.executeJavaScript('(function(){window.scrollTo(0,0);return true})()');
    await waitMs(260);

    // 第一张截图用于确定物理像素 / CSS 像素的缩放比（系统 DPI 缩放）
    const firstImg = await contents.capturePage();
    if (!firstImg || firstImg.isEmpty()) throw new Error('页面内容为空');
    const first = decodePng(firstImg.toPNG());
    const scale = first.width / info.vw;
    if (!scale || !isFinite(scale) || scale <= 0) throw new Error('无法确定截图缩放比');
    const stepPx = Math.max(1, Math.round(info.vh * scale));
    const totalPx = Math.ceil(info.total * scale);
    const height = Math.min(MAX_FULL_PAGE_HEIGHT, totalPx);
    const steps = Math.min(MAX_STITCH_SHOTS, Math.ceil(height / stepPx));

    for (let i = 0; i < steps; i++) {
      if (i > 0) {
        await contents.executeJavaScript(
          '(function(){document.querySelectorAll("*").forEach(function(el){' +
          'var p;try{p=getComputedStyle(el).position}catch(e){return}' +
          'if(p==="fixed")el.classList.add("jw-stitch-fixed");' +
          'else if(p==="sticky"||p==="-webkit-sticky")el.classList.add("jw-stitch-sticky");});return true})()'
        );
        await contents.executeJavaScript(
          '(function(){window.scrollTo(0,' + (i * info.vh) + ');' +
          'window.dispatchEvent(new Event("scroll"));return true})()'
        );
        await waitMs(340); // 等重排 + 懒加载
      }
      const img = await contents.capturePage();
      if (!img || img.isEmpty()) throw new Error('截图内容为空');
      shots.push(decodePng(img.toPNG()));
      if (onProgress) {
        try { onProgress(i + 1, steps); } catch (err) { /* 忽略提示失败 */ }
      }
    }
    return {
      png: stitchVertical(shots, first.width, height, stepPx),
      width: first.width,
      height: height,
      truncated: totalPx > MAX_FULL_PAGE_HEIGHT || steps < Math.ceil(totalPx / stepPx)
    };
  } finally {
    // 必须恢复原滚动位置和注入样式，避免污染用户当前正在浏览的页面
    try {
      await contents.executeJavaScript(
        '(function(){window.scrollTo(' + Number(info.x || 0) + ',' + Number(info.y || 0) + ');' +
        'document.querySelectorAll(".jw-stitch-fixed,.jw-stitch-sticky").forEach(function(el){' +
        'el.classList.remove("jw-stitch-fixed","jw-stitch-sticky")});return true})()'
      );
    } catch (err) { /* 忽略 */ }
    if (cssKey) {
      try { await contents.removeInsertedCSS(cssKey); } catch (err) { /* 忽略 */ }
    }
  }
}

// 二级回退：CDP 临时把设备视口放大到整页内容尺寸，再一次性截图；结束后务必恢复视口与调试连接
async function captureFullPagePng(contents) {
  const dbg = contents.debugger;
  let attached = false;
  let overridden = false;
  try {
    // JS 弹窗接管可能已长期占用调试通道，此时复用它，结束时也不能 detach
    if (!dbg.isAttached()) { await dbg.attach('1.3'); attached = true; }
    const metrics = await dbg.sendCommand('Page.getLayoutMetrics');
    const cs = metrics && metrics.cssContentSize;
    if (!cs || !cs.width || !cs.height) throw new Error('无法获取页面尺寸');
    const width = Math.max(1, Math.ceil(cs.width));
    const height = Math.min(MAX_FULL_PAGE_HEIGHT, Math.ceil(cs.height));
    await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: width, height: height, deviceScaleFactor: 1, mobile: false
    });
    overridden = true;
    // 给页面重排、懒加载一点时间
    await new Promise(function (r) { setTimeout(r, 350); });
    let res;
    try {
      res = await dbg.sendCommand('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: false
      });
    } catch (err) {
      res = await dbg.sendCommand('Page.captureScreenshot', {
        format: 'png', fromSurface: false, captureBeyondViewport: false
      });
    }
    return {
      png: Buffer.from(res.data, 'base64'),
      width: width,
      height: height,
      truncated: cs.height > MAX_FULL_PAGE_HEIGHT
    };
  } finally {
    if (overridden) {
      try { await dbg.sendCommand('Emulation.clearDeviceMetricsOverride'); } catch (err) { /* 忽略 */ }
    }
    if (attached) {
      try { await dbg.detach(); } catch (err) { /* 忽略 */ }
    }
  }
}

async function savePageAsImage(contents, full) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  ensureDir(getDownloadsDir());
  const res = await dialog.showSaveDialog(mainWindow, {
    title: t(full ? '网页保存为图片（滚动长图）' : '网页保存为图片（可见区域）', full ? 'Save page as image (full page)' : 'Save page as image (visible area)'),
    defaultPath: path.join(getDownloadsDir(), defaultPageBaseName(contents) + t(full ? '-滚动长图' : '-截图', full ? '-fullpage' : '-screenshot') + '.png'),
    filters: [
      { name: t('PNG 图片（无损）', 'PNG image (lossless)'), extensions: ['png'] },
      { name: t('JPEG 图片（体积更小）', 'JPEG image (smaller file)'), extensions: ['jpg', 'jpeg'] }
    ]
  });
  if (res.canceled || !res.filePath) return;
  try {
    let png;
    let extra = '';
    let targetPath = res.filePath;
    if (full) {
      try {
        // 优先：逐屏滚动拼接，固定元素不会重复
        const cap = await captureStitchedFullPage(contents, function (cur, total) {
          notifyStatus(t('正在截取滚动长图 ', 'Capturing full page ') + cur + ' / ' + total + t(' 屏…', ' screens…'));
        });
        png = cap.png;
        extra = cap.truncated
          ? t('（页面过长，已截取前 ', '(page too long, captured first ') + cap.height + t(' 像素）', ' pixels)')
          : t('（滚动长图 ', '(full page ') + cap.width + '×' + cap.height + '）';
      } catch (err) {
        console.error('滚动长图失败，尝试 CDP 整页截图：', err && err.message);
        try {
          const cap = await captureFullPagePng(contents);
          png = cap.png;
          extra = cap.truncated ? t('（页面过长，已截取前 ', '(page too long, captured first ') + cap.height + t(' 像素）', ' pixels)') : t('（完整网页 ', '(full page ') + cap.width + '×' + cap.height + '）';
        } catch (err2) {
          // 调试端口被占用等情况下退化为可见区域截图，不让功能完全失效
          console.error('CDP 整页截图失败，回退可见区域：', err2 && err2.message);
          const image = await contents.capturePage();
          if (!image || image.isEmpty()) throw new Error('页面内容为空');
          png = image.toPNG();
          extra = t('（完整长图不可用，已改为可见区域）', '(full-page capture unavailable, saved visible area)');
        }
      }
    } else {
      const image = await contents.capturePage();
      if (!image || image.isEmpty()) throw new Error('页面内容为空');
      png = image.toPNG();
      extra = t('（可见区域）', '(visible area)');
    }
    let out = png;
    if (/\.jpe?g$/i.test(targetPath)) {
      try {
        out = nativeImage.createFromBuffer(png).toJPEG(85);
        extra += t('（JPEG 质量 85）', '(JPEG quality 85)');
      } catch (err) {
        targetPath = targetPath.replace(/\.jpe?g$/i, '.png');
        extra += t('（JPEG 转换失败，已存为 PNG）', '(JPEG conversion failed, saved as PNG)');
      }
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, out);
    notifySaved(t('截图已保存', 'Screenshot saved'), targetPath, extra);
  } catch (err) {
    console.error('截图保存失败：', err);
    notifySaveFailed(t('截图保存', 'Save screenshot'), err);
  }
}

/* ---------------- 网页视频：直链导出 + 标签页录制（MJPEG AVI） ---------------- */

let activeGuestId = 0;     // 渲染层上报的当前活动 webview 的 webContents id
let recording = null;      // 当前录制会话

function activeGuestContents() {
  try {
    const c = webContents.fromId(activeGuestId);
    return (c && !c.isDestroyed() && c.getType() === 'webview') ? c : null;
  } catch (err) { return null; }
}

// 页面里的 <video> 若是 http(s)/file 直链可直接下载；blob:/MSE/HLS 只能录制
async function savePageVideo(contents) {
  if (!contents || contents.isDestroyed()) return;
  let info = null;
  try {
    info = await contents.executeJavaScript(
      '(function(){var v=document.querySelector("video");if(!v)return null;' +
      'var s=v.currentSrc||v.src||((v.querySelector("source")||{}).src)||"";' +
      'return {src:String(s),duration:isFinite(v.duration)?v.duration:0};})()'
    );
  } catch (err) { /* 页面不可执行脚本 */ }
  if (!info || !info.src) {
    notifyStatus('当前网页没有可导出的 <video> 直链；如需保存画面请用「录制当前网页视频」');
    return;
  }
  const src = String(info.src);
  if (/^https?:\/\//i.test(src)) {
    try { contents.downloadURL(src); notifyStatus(t('已开始下载视频：', 'Started downloading video: ') + src); }
    catch (err) { notifyStatus(t('视频下载失败：', 'Video download failed: ') + (err && err.message ? err.message : err)); }
    return;
  }
  if (/^file:\/\//i.test(src)) {
    try {
      const p = fileURLToPath(src);
      if (!fs.existsSync(p)) throw new Error('文件不存在');
      ensureDir(getDownloadsDir());
      const out = path.join(getDownloadsDir(), path.basename(p));
      fs.copyFileSync(p, out);
      notifySaved(t('视频已导出', 'Video exported'), out, t('（本地视频文件）', '(local video file)'));
    } catch (err) { notifySaveFailed(t('视频导出', 'Export video'), err); }
    return;
  }
  notifyStatus('该视频使用 blob:/MSE 流或加密播放，无法直接导出文件；请用「录制当前网页视频」录屏');
}

async function startPageRecording(contents, seconds) {
  const rec = jsDialogDebuggers.get(contents.id);
  let dbg = rec ? rec.dbg : contents.debugger;
  if (!dbg.isAttached()) {
    try { dbg.attach('1.3'); } catch (err) { throw new Error('调试通道被开发者工具占用，请先关闭 F12 再录制'); }
  }
  const frames = [];
  const onMessage = function (evt, method, params) {
    if (method !== 'Page.screencastFrame' || !params || !params.data) return;
    if (frames.length < 1200) frames.push(Buffer.from(params.data, 'base64'));
    try { dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }); } catch (err) { /* 忽略 */ }
  };
  dbg.on('message', onMessage);
  try {
    await dbg.sendCommand('Page.startScreencast', {
      format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1
    });
  } catch (err) {
    dbg.removeListener('message', onMessage);
    throw err;
  }
  const total = Math.max(3, Math.min(120, Number(seconds) || 15));
  const startedAt = Date.now();
  const tick = setInterval(function () {
    const s = Math.floor((Date.now() - startedAt) / 1000);
    notifyStatus(t('正在录制当前网页… ', 'Recording page… ') + s + '/' + total + t(' 秒（再次点击可提前停止，已捕获 ', 's (click again to stop early, ') + frames.length + t(' 帧）', ' frames captured)'));
  }, 1000);
  recording = { contents: contents, dbg: dbg, onMessage: onMessage, frames: frames, tick: tick, startedAt: startedAt };
  setTimeout(function () { if (recording && recording.startedAt === startedAt) stopPageRecording(); }, total * 1000);
  notifyStatus(t('开始录制当前网页，最多 ', 'Started recording page, up to ') + total + t(' 秒', ' seconds'));
}

async function stopPageRecording() {
  const r = recording;
  if (!r) return;
  recording = null;
  clearInterval(r.tick);
  try { await r.dbg.sendCommand('Page.stopScreencast'); } catch (err) { /* 忽略 */ }
  try { r.dbg.removeListener('message', r.onMessage); } catch (err) { /* 忽略 */ }
  try {
    const secs = Math.max(1, (Date.now() - r.startedAt) / 1000);
    const out = writeMjpegAvi(r.frames, Math.max(2, Math.min(30, Math.round(r.frames.length / secs))));
    ensureDir(getDownloadsDir());
    const base = defaultPageBaseName(r.contents).replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s*·\s*简网\s*$/, '').slice(0, 80);
    const file = path.join(getDownloadsDir(), base + t('-录制-', '-recording-') +
      new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.avi');
    fs.writeFileSync(file, out.buffer);
    notifySaved(t('网页录制已保存', 'Page recording saved'), file,
      t('（MJPEG AVI · ', '(MJPEG AVI · ') + out.frames + t(' 帧 · ', ' frames · ') + out.width + '×' + out.height + ' · ' + out.fps + ' fps）');
  } catch (err) {
    console.error('录制保存失败：', err);
    notifySaveFailed(t('网页录制', 'Page recording'), err);
  }
}

function attachContextMenu(contents) {
  contents.on('context-menu', function (event, params) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const template = [];

    if (params.isEditable) {
      template.push({ label: t('剪切', 'Cut'), role: 'cut', enabled: params.editFlags.canCut });
      template.push({ label: t('复制', 'Copy'), role: 'copy', enabled: params.editFlags.canCopy });
      template.push({ label: t('粘贴', 'Paste'), role: 'paste', enabled: params.editFlags.canPaste });
      template.push({ label: t('全选', 'Select all'), role: 'selectAll' });
      template.push({ type: 'separator' });
    } else if (params.selectionText && params.selectionText.trim()) {
      template.push({ label: t('复制', 'Copy'), role: 'copy' });
      template.push({ type: 'separator' });
    }

    if (params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
      template.push({
        label: t('在新标签页中打开链接', 'Open link in new tab'),
        click: function () {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('open-url-in-new-tab', params.linkURL);
          }
        }
      });
      template.push({
        label: t('复制链接地址', 'Copy link address'),
        click: function () { clipboard.writeText(params.linkURL); notifyStatus(t('链接地址已复制', 'Link address copied')); }
      });
      template.push({ type: 'separator' });
    }

    template.push({ type: 'separator' });
    template.push({
      label: t('🔍 统一搜索（Ctrl+F）', '🔍 Quick search (Ctrl+F)'),
      click: function () { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shortcut', 'command-palette'); }
    });
    template.push({
      label: t('🕶 新建无痕标签', '🕶 New incognito tab'),
      click: function () { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('shortcut', 'incognito-tab'); }
    });
    template.push({ type: 'separator' });
    template.push({
      label: t('保存网页…', 'Save page…'),
      click: function () { savePageAsHtml(contents); }
    });
    template.push({
      label: t('导出当前网页图片（滚动长图）…', 'Export page image (full page)…'),
      click: function () { savePageAsImage(contents, true); }
    });
    template.push({
      label: t('导出当前网页图片（仅可见区域）…', 'Export page image (visible area)…'),
      click: function () { savePageAsImage(contents, false); }
    });
    template.push({
      label: t('导出当前网页视频…', 'Export page video…'),
      click: function () { savePageVideo(contents); }
    });
    template.push({
      label: recording ? t('⏹ 停止录制并保存', '⏹ Stop recording and save') : t('⏺ 录制当前网页视频（15 秒）', '⏺ Record page video (15s)'),
      click: function () {
        if (recording) stopPageRecording();
        else startPageRecording(contents, 15).catch(function (err) { notifyStatus(t('录制启动失败：', 'Failed to start recording: ') + (err && err.message ? err.message : err)); });
      }
    });

    Menu.buildFromTemplate(template).popup({ window: mainWindow });
  });
}

app.on('web-contents-created', function (event, contents) {
  // F12 / Ctrl+Shift+I：对当前焦点所在的界面（主窗口或网页）开关开发者工具，行为与常见浏览器一致
  contents.on('before-input-event', function (evt, input) {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    const isF12 = key === 'f12';
    const isInspect = (input.control || input.meta) && input.shift && key === 'i';
    if (isF12 || isInspect) {
      evt.preventDefault();
      toggleDevTools(contents);
      return;
    }
    // 网页获得焦点时，父窗口收不到 keydown；在这里把常用快捷键转发给界面层统一处理
    const ctrl = input.control || input.meta;
    if (ctrl && contents.getType() === 'webview' && mainWindow && !mainWindow.isDestroyed()) {
      const map = { t: 'new-tab', w: 'close-tab', r: 'reload', l: 'focus-address', f: 'command-palette', n: 'incognito-tab', p: 'print' };
      if (key === 'tab') {
        evt.preventDefault();
        mainWindow.webContents.send('shortcut', input.shift ? 'prev-tab' : 'next-tab');
      } else if (input.shift && key === 'f') {
        evt.preventDefault();
        mainWindow.webContents.send('shortcut', 'find-page');
      } else if (!input.shift && map[key]) {
        evt.preventDefault();
        mainWindow.webContents.send('shortcut', map[key]);
      }
    }
    // F3 / Shift+F3：网页内查找的下一个 / 上一个（网页聚焦时主窗口收不到 keydown）
    if (key === 'f3' && contents.getType() === 'webview' && mainWindow && !mainWindow.isDestroyed()) {
      evt.preventDefault();
      mainWindow.webContents.send('shortcut', input.shift ? 'find-prev' : 'find-next');
    }
  });

  // 网页里 target=_blank / window.open 的链接：不弹新窗口，改为应用内新标签打开
  if (contents.getType() === 'webview') {
    contents.on('will-navigate', function (evt, url) {
      const u = String(url || '');
      if (/^(https?|file):\/\//i.test(u)) return;
      // mailto/tel 等交给系统默认程序，不再被静默丢弃
      if (/^(mailto|tel|callto|sms|geo):/i.test(u)) {
        evt.preventDefault();
        try { shell.openExternal(u); } catch (err) { /* 忽略 */ }
      }
    });

    contents.setWindowOpenHandler(function (details) {
      const url = details && details.url;
      // file:// 也走应用内新标签（拖入视频/图片等本地文件时 Chromium 可能以 window.open 方式处理）
      if (url && /^(https?|file):\/\//i.test(url) && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('open-url-in-new-tab', url);
      } else if (url && /^(mailto|tel|callto|sms|geo):/i.test(url)) {
        try { shell.openExternal(url); } catch (err) { /* 忽略 */ }
      }
      return { action: 'deny' };
    });

    attachContextMenu(contents);
    attachJsDialogHandler(contents);
    contents.on('devtools-closed', function () { resumeJsDialogHandler(contents); });
  }
});

/* ---------------- 系统托盘 / 任务栏常驻 ---------------- */

function traySetting(key, def) {
  const v = state.settings && state.settings[key];
  return (v === undefined || v === null) ? def : !!v;
}
function shouldCloseToTray() { return traySetting('closeToTray', true); }
function shouldAutoLaunch() { return traySetting('autoLaunch', false); }

function appIconPath() {
  return path.join(__dirname, 'assets', process.platform === 'win32' ? 'app.ico' : 'app.png');
}

function applyLoginItem() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  try {
    app.setLoginItemSettings({
      openAtLogin: shouldAutoLaunch(),
      path: process.execPath,
      // 开发模式下 electron.exe 需要显式传入应用目录，否则开机启动只会打开空白 Electron；
      // 独立发行版自带 resources\app，无需参数
      args: isPackagedApp() ? [] : [app.getAppPath()]
    });
  } catch (err) { console.error('[tray] 开机自启设置失败：' + err.message); }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) { createWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: t('显示简网', 'Show SimpleWeb'), click: showMainWindow },
    { type: 'separator' },
    {
      label: t('关闭时最小化到托盘（常驻后台）', 'Minimize to tray on close (stay in background)'), type: 'checkbox',
      checked: shouldCloseToTray(),
      click: function (item) { setTraySetting('closeToTray', item.checked); }
    },
    {
      label: t('开机自动启动', 'Start at login'), type: 'checkbox',
      checked: shouldAutoLaunch(),
      click: function (item) { setTraySetting('autoLaunch', item.checked); }
    },
    { type: 'separator' },
    { label: t('退出简网', 'Quit SimpleWeb'), click: quitApp }
  ]);
}

// 托盘菜单与设置页共用同一份状态，任意一侧改动都双向同步
function setTraySetting(key, value) {
  state.settings = state.settings || {};
  state.settings[key] = !!value;
  saveState();
  applyLoginItem();
  if (tray && !tray.isDestroyed()) tray.setContextMenu(buildTrayMenu());
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('tray-settings-changed', {
      closeToTray: shouldCloseToTray(), autoLaunch: shouldAutoLaunch()
    });
  }
}

function createTray() {
  if (tray && !tray.isDestroyed()) return;
  let image = nativeImage.createFromPath(appIconPath());
  if (image.isEmpty()) image = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  try {
    tray = new Tray(image);
  } catch (err) { console.error('[tray] 创建托盘图标失败：' + err.message); return; }
  tray.setToolTip(t('简网 · 浏览器', 'SimpleWeb · Browser'));
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
  applyLoginItem();
  console.log('[tray] 已创建托盘图标，closeToTray=' + shouldCloseToTray() + ' autoLaunch=' + shouldAutoLaunch());
}

function hintTrayOnce() {
  if (trayHintShown || !tray || tray.isDestroyed()) return;
  trayHintShown = true;
  try {
    tray.displayBalloon({
      title: t('简网仍在后台运行', 'SimpleWeb is still running in the background'),
      content: t('点托盘图标可恢复窗口；想彻底退出请右键图标选择「退出简网」。', 'Click the tray icon to restore the window; to quit completely, right-click the icon and choose "Quit SimpleWeb".'),
      icon: nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'))
    });
  } catch (err) { /* 部分系统不支持气泡提示 */ }
}

/* ---------------- 窗口 ---------------- */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 940,
    minHeight: 620,
    title: t('简网', 'SimpleWeb'),
    icon: appIconPath(),
    backgroundColor: '#f5f6f8',
    // 无系统标题栏：标签栏置顶，节省一条标题栏的高度
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: false
    }
  });

  mainWindow.setMenu(null);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  // 作为默认浏览器被唤起时，等界面加载完再把网址开成新标签
  mainWindow.webContents.on('did-finish-load', flushExternalUrl);
  // 仅转发带 [jw] 前缀的渲染层调试日志，避免网页噪声
  mainWindow.webContents.on('console-message', function (evt, level, message) {
    if (String(message).indexOf('[jw]') !== -1) console.log('[renderer]', message);
  });

  // 点 × / Alt+F4 / 任务栏关闭时：按设置隐藏到托盘而不是销毁窗口，进程常驻后台。
  // 托盘「退出简网」或系统关机才真正退出（isQuitting 由 before-quit / 托盘菜单置位）。
  mainWindow.on('close', function (evt) {
    if (isQuitting || !shouldCloseToTray() || !tray || tray.isDestroyed()) return;
    evt.preventDefault();
    mainWindow.hide();
    hintTrayOnce();
  });

  mainWindow.on('closed', function () { mainWindow = null; });
}

app.on('second-instance', function (evt, argv) {
  console.log('[external-url] second-instance argv=', JSON.stringify(argv));
  const url = httpUrlFromArgv(argv);
  if (url) {
    // 外部程序（如默认浏览器调用）带网址唤起：直接开新标签，不重载界面
    pendingExternalUrl = url;
    if (mainWindow) {
      showMainWindow();
      flushExternalUrl();
    }
    return;
  }
  if (mainWindow) {
    // 窗口隐藏在托盘时只恢复；已可见时同样不重载界面（标签会话已持久化，reload 会丢状态）
    showMainWindow();
  }
});

if (gotSingleInstanceLock) {
  app.whenReady().then(async function () {
    registerIpc();
    applyRequestBlocker();
    setupDownloads();
    // 注册到 Windows 默认应用列表 + 恢复上次安装的扩展（在窗口创建前加载）
    registerDefaultBrowserCapabilities();
    upgradeInstalledExtensions();
    await loadSavedExtensions();
    createWindow();
    createTray();

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  // 托盘常驻时窗口只是 hide，不会触发此事件；若确实所有窗口都关闭了（关闭了托盘常驻
  // 或托盘创建失败），则正常退出，避免留下无窗口的幽灵进程。
  app.on('window-all-closed', function () {
    if (process.platform === 'darwin') return;
    app.quit();
  });

  app.on('before-quit', function () { isQuitting = true; });
}
