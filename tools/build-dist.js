'use strict';
/*
 * 构建「独立发行版」：dist/SimpleWeb/SimpleWeb.exe
 *  - 首次运行从 node_modules/electron/dist 复制运行时并把 electron.exe 改名
 *  - 每次运行把应用源码同步到 resources/app
 *  - 用 rcedit 改写 exe 的图标与版本信息（任务管理器「进程」页显示「SimpleWeb 浏览器」）
 *  - 文件名用 ASCII 避免中文路径在快捷方式/工具链里的编码问题；显示名由版本资源提供
 * 用法：node tools/build-dist.js
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist', 'SimpleWeb');
const APP = path.join(DIST, 'resources', 'app');
const EXE = path.join(DIST, 'SimpleWeb.exe');
const RUNTIME = path.join(ROOT, 'node_modules', 'electron', 'dist');

// LICENSE / README 随发行版一起分发，满足非商业许可证「再分发须保留完整协议」的要求
const FILES = ['main.js', 'preload.js', 'renderer.js', 'webview-preload.js', 'i18n.js',
  'index.html', 'styles.css', 'package.json', 'LICENSE', 'README.md'];
const DIRS = ['assets', 'scripts', 'lib'];

const versionStrings = {
  FileDescription: 'SimpleWeb Browser',
  ProductName: 'SimpleWeb',
  CompanyName: 'linhongxiang',
  InternalName: 'SimpleWeb',
  OriginalFilename: 'SimpleWeb.exe',
  FileVersion: '1.0.0.0',
  ProductVersion: '1.0.0.0',
  LegalCopyright: 'Copyright (C) 2026 linhongxiang'
};

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name), d = path.join(dst, name);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

async function main() {
  if (!fs.existsSync(EXE)) {
    if (!fs.existsSync(RUNTIME)) throw new Error('找不到 electron 运行时：' + RUNTIME);
    console.log('[dist] 首次构建，复制 Electron 运行时…');
    fs.mkdirSync(DIST, { recursive: true });
    copyDir(RUNTIME, DIST);
    fs.renameSync(path.join(DIST, 'electron.exe'), path.join(DIST, 'SimpleWeb.exe'));
    const asar = path.join(DIST, 'resources', 'default_app.asar');
    if (fs.existsSync(asar)) fs.unlinkSync(asar);
  }

  fs.mkdirSync(APP, { recursive: true });
  for (const f of FILES) fs.copyFileSync(path.join(ROOT, f), path.join(APP, f));
  for (const d of DIRS) {
    const src = path.join(ROOT, d);
    if (fs.existsSync(src)) copyDir(src, path.join(APP, d));
  }
  console.log('[dist] 已同步应用源码到 resources/app');
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(DIST, 'LICENSE'));

  const rceditModule = path.join(__dirname, 'rcedit', 'node_modules', 'rcedit', 'lib', 'rcedit.js');
  if (!fs.existsSync(rceditModule)) throw new Error('缺少 rcedit，请先运行：npm install --prefix tools/rcedit rcedit');
  const iconFile = path.join(ROOT, 'assets', 'app.ico');
  const stampFile = path.join(DIST, '.rcedit-stamp');
  const stamp = crypto.createHash('sha256')
    .update(fs.readFileSync(iconFile))
    .update(JSON.stringify(versionStrings))
    .digest('hex');
  let stamped = '';
  try { stamped = fs.readFileSync(stampFile, 'utf8').trim(); } catch (err) { /* 尚无标记 */ }
  if (stamped === stamp) {
    console.log('[dist] exe 图标/版本信息未变化，跳过 rcedit');
    console.log('[dist] 完成：' + EXE);
    return;
  }

  const { rcedit } = await import(pathToFileURL(rceditModule).href);
  try {
    await rcedit(EXE, {
      icon: iconFile,
      'file-version': '1.0.0.0',
      'product-version': '1.0.0.0',
      'version-string': versionStrings
    });
  } catch (err) {
    console.error('[dist] 改写 exe 资源失败（源码已同步，不影响本次代码更新）');
    console.error('[dist] 常见原因：简网仍在运行（含托盘常驻）导致 exe 被占用；请从托盘「退出简网」后重跑本脚本。');
    throw err;
  }
  fs.writeFileSync(stampFile, stamp, 'utf8');
  console.log('[dist] 已写入 exe 图标与版本信息');
  console.log('[dist] 完成：' + EXE);
}

main().catch(function (err) {
  console.error('[dist] 构建失败：' + err.message);
  process.exit(1);
});
