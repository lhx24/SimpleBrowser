# 简网 SimpleWeb
![输入图片说明](assets/1a9c6a6d95e99793aca11b558d929e71.png)
![输入图片说明](assets/93c73858a9ba13ee342eb75dcc333643.png)
![输入图片说明](assets/7560d0fef103d9b11128793e53c7de58.png)
![输入图片说明](assets/cf77d88d00c4f40e4fffadc4643a242a.png)
一个基于 Electron / Chromium 的轻量桌面浏览器：在一个窗口里把网页、程序、脚本、场景与容器工作区组织在一起。

- 作者：linhongxiang（Gitee: linhx24）
- 仓库：https://gitee.com/linhx24/simple-viewer.git
- 许可：[CC BY-NC 4.0](LICENSE)（署名-非商业性使用，禁止商业使用）
- 环境：Windows · Electron 33 / Chromium 130 · 原生 HTML/CSS/JS，无前端框架

## 功能

- 多标签 / 固定标签 / 无痕标签 / 容器标签（独立会话分区，可同时登录多账号）
- 地址栏搜索与直达、首页可配置搜索引擎、网页内文本查找（上一个/下一个）
- `Ctrl+F` 统一搜索：命令、标签、收藏、历史、首页网址与程序、常用程序、场景
- 6 套主题、隐私模式、容器工作区分区、场景工作台、内置用户脚本（GM_* 兼容）
- 收藏夹（命名 / 子文件夹 / 拖拽 / 图标）、历史按日期归档、可配置下载目录与下载提示
- 网页另存为 HTML / 长图、导出图片与视频、CDP 录屏生成 MJPEG AVI
- 拖入 PDF / 视频 / 音频 / 图片，用内置网页控件浏览
- F12 开发者工具、打印、密码保险库（safeStorage + AES-256-GCM）、会话恢复

## 快速开始

```bash
npm install
npm install --prefix tools/rcedit rcedit
npm start              # 开发模式
npm run build          # 生成 dist/SimpleWeb/SimpleWeb.exe
npm run shortcut       # 可选：生成桌面快捷方式「简网」
```

## 数据与隐私

收藏、历史、密码、Cookie、会话与图标缓存都存放在 `%APPDATA%\w-browser\wbrowser-data.json`，不在仓库内，也不随软件发布。仓库采用白名单式 `.gitignore`，不含任何个人数据、本机路径或构建产物。

## 许可证

**[CC BY-NC 4.0](LICENSE)** · <https://creativecommons.org/licenses/by-nc/4.0/>

| | 说明 |
| --- | --- |
| 允许 | 非商业目的下复制、修改、分发（须保留署名、许可链接与修改说明） |
| 禁止 | 以商业利益或金钱报酬为主要目的的使用；商用须作者书面授权 |
| 再分发 | 必须完整保留 LICENSE 文件并注明开源地址 |

该协议不是 OSI 认证的开源许可证，本项目为「源码可见、仅供非商业使用」。GPL / MIT / Apache 都允许商业使用，故未选用。

---

# SimpleWeb (简网)

A lightweight desktop browser built on Electron / Chromium — organize web pages, apps, userscripts, scenes and container workspaces in one window.

- Author: linhongxiang (Gitee: linhx24)
- Repository: https://gitee.com/linhx24/simple-viewer.git
- License: [CC BY-NC 4.0](LICENSE) — attribution, non-commercial use only
- Stack: Windows · Electron 33 / Chromium 130 · plain HTML/CSS/JS, no frontend framework

## Features

- Tabs, pinned tabs, incognito tabs, container tabs (isolated sessions for multiple logins)
- Address-bar search, configurable search engines, in-page find with next/previous
- `Ctrl+F` unified search across commands, tabs, bookmarks, history, homepage links/apps, apps and scenes
- 6 themes, privacy mode, container workspaces, scenes, built-in userscripts (GM_* compatible)
- Bookmarks with folders / drag-and-drop / favicons, dated history, configurable downloads
- Save page as HTML / full-page image, export images & videos, CDP screencast to MJPEG AVI
- Drag in PDF / video / audio / images to view with the built-in web viewer
- DevTools (F12), printing, encrypted password vault, session restore

## Quick start

```bash
npm install
npm install --prefix tools/rcedit rcedit
npm start              # dev mode
npm run build          # dist/SimpleWeb/SimpleWeb.exe
npm run shortcut       # optional desktop shortcut
```

## Privacy

Bookmarks, history, passwords, cookies, sessions and favicon cache live in `%APPDATA%\w-browser\wbrowser-data.json` — never in this repository. A whitelist-style `.gitignore` keeps personal data, local paths and build artifacts out.

## License

**[CC BY-NC 4.0](LICENSE)** · <https://creativecommons.org/licenses/by-nc/4.0/>
Non-commercial use only; attribution and license notice required. Commercial use needs written permission from the author. Not an OSI-approved open-source license — this is source-available, non-commercial software.
