'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');
const { pathToFileURL } = require('url');

contextBridge.exposeInMainWorld('browserAPI', {
  // 把拖入的 File 转成 file:// URL（Electron 32+ 已移除 File.path，需用 webUtils）
  fileUrlFor: function (file) {
    try {
      const p = webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : (file && file.path);
      return p ? pathToFileURL(p).href : '';
    } catch (err) { return ''; }
  },
  getData: function () { return ipcRenderer.invoke('get-data'); },
  setFavicon: function (pageUrl, iconUrl) { return ipcRenderer.invoke('set-favicon', pageUrl, iconUrl); },
  probeFavicon: function (pageUrl) { return ipcRenderer.invoke('probe-favicon', pageUrl); },
  saveSettings: function (settings) { return ipcRenderer.invoke('save-settings', settings); },
  saveSession: function (sess) { return ipcRenderer.invoke('save-session', sess); },
  exportData: function () { return ipcRenderer.invoke('export-data'); },
  importData: function () { return ipcRenderer.invoke('import-data'); },
  clearBrowsingData: function (opts) { return ipcRenderer.invoke('clear-browsing-data', opts); },
  // 收藏夹（树形）
  addBookmark: function (bookmark) { return ipcRenderer.invoke('add-bookmark', bookmark); },
  addFolder: function (folder) { return ipcRenderer.invoke('add-folder', folder); },
  renameBookmark: function (id, name) { return ipcRenderer.invoke('rename-bookmark', id, name); },
  moveBookmark: function (spec) { return ipcRenderer.invoke('move-bookmark', spec); },
  removeBookmark: function (idOrUrl) { return ipcRenderer.invoke('remove-bookmark', idOrUrl); },
  // 本地程序收藏
  chooseAppFile: function () { return ipcRenderer.invoke('choose-app-file'); },
  addApp: function (spec) { return ipcRenderer.invoke('add-app', spec); },
  updateApp: function (spec) { return ipcRenderer.invoke('update-app', spec); },
  launchApp: function (id) { return ipcRenderer.invoke('launch-app', id); },
  addHistory: function (entry) { return ipcRenderer.invoke('add-history', entry); },
  clearHistory: function () { return ipcRenderer.invoke('clear-history'); },
  getPasswords: function () { return ipcRenderer.invoke('get-passwords'); },
  addPassword: function (entry) { return ipcRenderer.invoke('add-password', entry); },
  removePassword: function (id) { return ipcRenderer.invoke('remove-password', id); },
  showItemInFolder: function (filePath) { return ipcRenderer.invoke('show-item-in-folder', filePath); },
  openExternal: function (url) { return ipcRenderer.invoke('open-external', url); },
  getAppInfo: function () { return ipcRenderer.invoke('app-info'); },
  clearDownloads: function () { return ipcRenderer.invoke('clear-downloads'); },
  cancelDownload: function (id) { return ipcRenderer.invoke('cancel-download', id); },
  chooseDownloadDir: function () { return ipcRenderer.invoke('choose-download-dir'); },
  // 默认浏览器
  defaultBrowserStatus: function () { return ipcRenderer.invoke('default-browser-status'); },
  setDefaultBrowser: function () { return ipcRenderer.invoke('set-default-browser'); },
  // 扩展（插件）
  listExtensions: function () { return ipcRenderer.invoke('list-extensions'); },
  addExtension: function () { return ipcRenderer.invoke('add-extension'); },
  removeExtension: function (id) { return ipcRenderer.invoke('remove-extension', id); },
  setExtensionBar: function (id, show) { return ipcRenderer.invoke('set-extension-bar', id, show); },
  // 内置用户脚本
  listUserscripts: function () { return ipcRenderer.invoke('list-userscripts'); },
  getUserscriptSource: function (id) { return ipcRenderer.invoke('get-userscript-source', id); },
  installUserscriptFile: function () { return ipcRenderer.invoke('install-userscript-file'); },
  addUserscript: function (source) { return ipcRenderer.invoke('add-userscript', source); },
  setUserscriptEnabled: function (id, enabled) { return ipcRenderer.invoke('set-userscript-enabled', id, enabled); },
  setUserscriptManual: function (id, manual) { return ipcRenderer.invoke('set-userscript-manual', id, manual); },
  updateUserscript: function (spec) { return ipcRenderer.invoke('update-userscript', spec); },
  removeUserscript: function (id) { return ipcRenderer.invoke('remove-userscript', id); },
  getUserscriptsFor: function (url, opts) { return ipcRenderer.invoke('get-userscripts-for', url, opts); },
  getUserscriptValues: function (id) { return ipcRenderer.invoke('us-value-all', id); },
  // 密码保险库（用户 key + AES 加密）
  vaultStatus: function () { return ipcRenderer.invoke('vault-status'); },
  vaultSetKey: function (key) { return ipcRenderer.invoke('vault-set-key', key); },
  vaultProtectKey: function (key) { return ipcRenderer.invoke('vault-protect-key', key); },
  vaultUnprotectKey: function (stored) { return ipcRenderer.invoke('vault-unprotect-key', stored); },
  vaultLock: function () { return ipcRenderer.invoke('vault-lock'); },
  revealPassword: function (id, key) { return ipcRenderer.invoke('reveal-password', id, key); },
  answerAsk: function (requestId, payload) { return ipcRenderer.invoke('answer-ask', requestId, payload); },
  onAskSavePassword: function (callback) {
    ipcRenderer.on('ask-save-password', function (evt, payload) { callback(payload); });
  },
  onAskUsePassword: function (callback) {
    ipcRenderer.on('ask-use-password', function (evt, payload) { callback(payload); });
  },
  onVaultStatusChanged: function (callback) {
    ipcRenderer.on('vault-status-changed', function (evt, status) { callback(status); });
  },
  onFaviconsUpdated: function (callback) {
    ipcRenderer.on('favicons-updated', function (evt, map) { callback(map); });
  },
  onSaveNotify: function (callback) {
    ipcRenderer.on('save-notify', function (evt, payload) { callback(payload); });
  },
  onJsDialog: function (callback) {
    ipcRenderer.on('js-dialog', function (evt, payload) { callback(payload); });
  },
  // 统一搜索 / 场景工作台 / 容器标签
  listCommonApps: function () { return ipcRenderer.invoke('list-common-apps'); },
  launchCommonApp: function (id) { return ipcRenderer.invoke('launch-common-app', id); },
  saveScenes: function (scenes) { return ipcRenderer.invoke('save-scenes', scenes); },
  saveContainers: function (list) { return ipcRenderer.invoke('save-containers', list); },
  saveContainerRules: function (list) { return ipcRenderer.invoke('save-container-rules', list); },
  launchAppPath: function (spec) { return ipcRenderer.invoke('launch-app-path', spec); },
  setActiveGuest: function (id) { ipcRenderer.send('set-active-guest', id); },
  exportPageImage: function (full) { return ipcRenderer.invoke('export-page-image', !!full); },
  exportPageVideo: function () { return ipcRenderer.invoke('export-page-video'); },
  printPage: function () { return ipcRenderer.invoke('print-page'); },
  recordPageVideo: function () { return ipcRenderer.invoke('record-page-video'); },
  onScenesUpdated: function (callback) {
    ipcRenderer.on('scenes-updated', function (evt, scenes) { callback(scenes); });
  },
  onContainersUpdated: function (callback) {
    ipcRenderer.on('containers-updated', function (evt, list) { callback(list); });
  },
  onContainerRulesUpdated: function (callback) {
    ipcRenderer.on('container-rules-updated', function (evt, list) { callback(list); });
  },
  onTraySettingsChanged: function (callback) {
    ipcRenderer.on('tray-settings-changed', function (evt, payload) { callback(payload); });
  },
  // 无边框窗口控制
  winMinimize: function () { ipcRenderer.send('win-minimize'); },
  winMaximize: function () { ipcRenderer.send('win-maximize'); },
  winClose: function () { ipcRenderer.send('win-close'); },
  onDownloadsUpdated: function (callback) {
    ipcRenderer.on('downloads-updated', function (evt, downloads) { callback(downloads); });
  },
  onDownloadNotify: function (callback) {
    ipcRenderer.on('download-notify', function (evt, payload) { callback(payload); });
  },
  onOpenUrlInNewTab: function (callback) {
    ipcRenderer.on('open-url-in-new-tab', function (evt, url) { callback(url); });
  },
  onStatusMessage: function (callback) {
    ipcRenderer.on('status-message', function (evt, text) { callback(text); });
  },
  onToggleDevTools: function (callback) {
    ipcRenderer.on('toggle-devtools-shortcut', function () { callback(); });
  },
  onShortcut: function (callback) {
    ipcRenderer.on('shortcut', function (evt, action) { callback(action); });
  }
});
