# SimpleWeb · 简网

> **Minimal by design. Customizable by nature. Extensible by script.**
> 简约 · 自定义 · 可扩展 — a lightweight desktop browser that stays out of your way.

[![License: CC BY-NC 4.0](https://img.shields.io/badge/license-CC%20BY--NC%204.0-blue.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-0078D6.svg)](#quick-start)
[![Electron 33](https://img.shields.io/badge/Electron-33-47848F.svg)](#quick-start)

A small, fast Electron/Chromium browser built with plain HTML/CSS/JS — **no frontend framework, no telemetry, no account**. Tabs, bookmarks, apps, local userscripts and isolated workspaces live together in one clean window, so you can shape the browser around your workflow instead of adapting to someone else's.

**中文简介**：简网是一款基于 Electron / Chromium 的轻量桌面浏览器，坚持「简约、自定义、可扩展」：多标签、容器与场景工作区、统一搜索、本地用户脚本扩展、网页保存与录屏，全部本地存储，无框架、无账号、无追踪。

---

## Screenshots

| | |
| --- | --- |
| ![Home & quick search](assets/1a9c6a6d95e99793aca11b558d929e71.png) | ![Tabs & containers](assets/93c73858a9ba13ee342eb75dcc333643.png) |
| ![Settings & themes](assets/7560d0fef103d9b11128793e53c7de58.png) | ![Userscripts & scenes](assets/cf77d88d00c4f40e4fffadc4643a242a.png) |

---

## Why SimpleWeb?

### 🪶 Minimal
- Frameless, distraction-free chrome; 6 built-in themes (light, midnight, sepia, forest, violet and more)
- No background services, no sign-in prompt, no bundled search ads
- English / 中文 interface switch in **Settings → Interface language**
- Smart address bar: type a URL or keyword, press **Enter** or click **Go**; live suggestions from tabs, bookmarks and history (`↑` `↓` `Esc`)

### 🎛 Customizable
- **Search engines**: add any template containing `%s`, set your default, organize them in homepage categories
- **Homepage & bookmarks**: folders, drag-and-drop reordering, favicons, custom local apps and shortcuts
- **Scenes**: bundle URLs, apps, userscripts and a container into one workspace and switch context in one click
- **Containers**: isolated sessions (`partition`) so you can stay logged into multiple accounts on the same site, with automatic domain rules
- **Quick search (`Ctrl+F`)**: jump to commands, tabs, bookmarks, history, apps and scenes from one box

### 🧩 Extensible
- **Local userscripts (`.user.js`)** — install any script from **Settings → Userscripts** or drag it onto the window, with `GM_*` compatibility (`GM_addStyle`, `GM_getValue`/`setValue`, `GM_setClipboard`, `GM_openInTab`, `GM_notification`, `GM_xmlhttpRequest`, `unsafeWindow`, `GM_info`). No scripts are forced on you: optional examples live in `scripts/` — install only what you need, delete the rest.
- **Selection toolbar** — select text on any page to force-copy, parse full text or search instantly
- **Unpacked Chrome extensions** (`manifest.json`) and manual script execution from the toolbar JS menu

### 🛠 Practical extras
- Save page as HTML (with resources) or MHTML; export full-page scrolling screenshots or visible area as PNG/JPEG
- Export direct `<video>` links or record any page to MJPEG AVI
- Drag local PDF / video / audio / image files into a tab to view them
- DevTools (F12), printing, in-page find (`Ctrl+F` on page / `F3`), session restore, encrypted password vault (`safeStorage` + AES-256-GCM), tray mode & auto-start

---

## Quick start

Requires Windows and Node.js.

```bash
npm install
npm install --prefix tools/rcedit rcedit
npm start              # run in development mode
npm run build          # build dist/SimpleWeb/SimpleWeb.exe
npm run shortcut       # optional: create a desktop shortcut
```

Built output: `dist/SimpleWeb/SimpleWeb.exe` — a portable folder, no installer required.

## Optional scripts

The `scripts/` folder contains plain `.user.js` files you can use as plugins: link redirect, watermark removal, DevTools anti-interceptor, text-copy unlock (universal & site-specific), auto-expand full articles, Iconfont CDN HTTP button, and Baidu hot-search blockers. None of them are baked into the browser — open **Settings → Userscripts → + Install local script** (or drag a `.user.js` file into the window) to add the ones you want, and remove any of them at any time.

## Data & privacy

Everything (bookmarks, history, passwords, cookies, sessions, scripts, favicons) is stored locally in `%APPDATA%\w-browser\wbrowser-data.json`, never in this repository. Export/import your whole profile as a single JSON file from Settings. A whitelist-style `.gitignore` keeps personal data and build artifacts out of git.

## License

**[CC BY-NC 4.0](LICENSE)** · <https://creativecommons.org/licenses/by-nc/4.0/>

Non-commercial use only; attribution and license notice required. Commercial use needs written permission from the author. This is source-available, non-commercial software (not an OSI-approved open-source license).

- Author: **linhongxiang** ([@lhx24](https://github.com/lhx24))
- Repository: <https://github.com/lhx24/SimpleBrowser>
