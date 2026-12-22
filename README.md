# 简网（JianWang）

一个基于 Electron / Chromium 的轻量桌面浏览器，主打「一个窗口里把网页、程序、脚本、场景组织在一起」。

> 项目地址：https://gitee.com/linhx24/simple-viewer.git
> 「简网 / JianWang」是**产品名称**，不是作者姓名；版权方与授权条款见 [LICENSE](LICENSE)。

- 运行环境：Windows（无边框窗口 + 托盘），Node.js 18+，Electron 33 / Chromium 130
- 界面：原生 HTML/CSS/JS，无前端框架；渲染层与主进程通过 `contextBridge` 隔离通信
- 定位：个人效率浏览器，不是通用浏览器内核发行版

## 功能概览

**浏览基础**
- 多标签、固定标签、无痕标签、按颜色分组的容器标签（独立 session 分区，可同时登录同站多账号）
- 地址栏搜索/直达、首页搜索框上方可切换/配置搜索引擎、地址栏右侧快捷搜索、右上角 ⋮ 快捷菜单
- 网页内文本查找（Ctrl+Shift+F）：高亮、匹配计数、上一个/下一个（Enter / Shift+Enter / F3 / Shift+F3）
- 6 套主题（浅色、深色、午夜蓝、暮光紫、护眼、森林），三点菜单可即时预览切换
- 收藏夹（支持命名、子文件夹、拖拽排序、图标）、历史按日期归档
- 下载目录可配置、开始/完成提示与取消、下载记录
- 明暗主题切换、隐私模式（新建标签默认无痕）、打印当前网页（Ctrl+P）
- F12 开发者工具、网页/标签/标签栏右键菜单、外链新标签打开、会话恢复

**效率工具**
- `Ctrl+F` 统一搜索：命令、标签、收藏、历史、首页分类网址与程序、常用程序、场景，并可跳转「在当前网页查找」
- 搜索引擎可在「设置 → 搜索引擎」里增删改、设为默认（地址须含 `%s` 占位符）
- 容器工作区：标签栏 ▦ 按容器分区展示标签，区内标签带编号，容器标签在标签栏也显示编号
- 常用程序：内置 8 个系统程序 + 自定义启动程序（设置 → 常用程序，支持浏览选择、启动参数、从收藏/首页程序导入）
- 场景工作台：一键切换网址集合、启动程序、启停脚本、切换容器
- 内置用户脚本管理（兼容 GM_* 常用 API），支持主动执行
- 收藏/首页/标签可配置启动本地程序
- 密码管理：`safeStorage` 保护密钥 + AES-256-GCM 加密条目

**保存与查看**
- 网页另存为 HTML、滚动长图（PNG/JPEG）、可见区域截图，保存后提示路径并可打开文件夹
- 当前网页导出图片 / 视频（直链下载），或用 CDP 录屏生成 MJPEG AVI
- 拖入 PDF / 视频 / 音频 / 图片，用内置网页控件浏览，地址栏显示文档真实地址
- 站点 favicon 主动探测与缓存

## 快速开始

```bash
# 1. 安装依赖
npm install
npm install --prefix tools/rcedit rcedit   # 构建发行版时需要（改写 exe 图标/版本信息）

# 2. 开发模式启动
npm start

# 3. 构建独立发行版 dist/JianWang/JianWang.exe
npm run build

# 4. 可选：生成桌面快捷方式「简网」
npm run shortcut
```

`npm run build` 会先生成图标资源，再同步源码到 `dist/JianWang/resources/app`；exe 被占用时请从托盘退出简网后重试。

## 目录结构

```
main.js              主进程：窗口/托盘/IPC/会话/下载/截图/录制/密码库/数据持久化
preload.js           渲染层安全桥（browserAPI）
renderer.js          UI 与交互逻辑
webview-preload.js   网页内预加载：表单捕获、GM_* 脚本 API、拖放文件
index.html           界面骨架
styles.css           全部样式
assets/              图标、托盘图、本地文件浏览控件 viewer.html
lib/                 零依赖的 PNG 拼接与 MJPEG AVI 编码
scripts/             示例用户脚本
tools/               图标生成、发行版构建、桌面快捷方式脚本
```

用户数据存放在系统目录，**不在这个仓库里**（见下节）。

## 数据与隐私

| 内容 | 位置 | 是否入库 |
| --- | --- | --- |
| 收藏、历史、下载记录、用户脚本、场景、容器 | `%APPDATA%\w-browser\wbrowser-data.json` | 否 |
| 密码条目、Cookie、缓存、session 分区 | 同上目录 / Electron userData | 否 |
| 网站 favicon 缓存 | 数据文件内的 base64 字段 | 否 |
| 桌面快捷方式、运行日志、构建产物 | 本机 / `dist/` | 否 |

因此本仓库**不含任何真实账号、密码、Cookie、浏览记录、favicon 缓存、本机绝对路径或桌面快捷方式**。仓库中的 `password*` 字样均为功能代码（加密/解密/UI），默认收藏与首页网址都是公开站点。

配套措施：
- `.gitignore` 采用**白名单策略**：默认忽略一切，只显式放行源码与文档。新增源码文件需要在 `.gitignore` 中放行才会被提交。
- `tools/make-shortcut.js` 使用 `USERPROFILE` / `os.homedir()` 动态取桌面路径，不写死用户名。
- 提交前请用 `git ls-files` 复核实际入库清单，并用 `git log -p` 确认历史提交中没有敏感内容。

## 源码上传清单

提交前建议执行：

```bash
git status --short      # 应只出现白名单内的文件
git ls-files            # 实际会被上传的文件
git check-ignore -v <文件>   # 排查某个文件为何被忽略
```

不应出现的名字：`node_modules/`、`dist/`、`*.lnk*`、`*.log`、`*.bak`、`wbrowser-data.json*`、`assets/*.miora`。

## 已知限制

- 界面为无边框窗口，主要面向 Windows；Linux/macOS 未适配。
- Electron 的扩展宿主能力与 Chrome 不同，Chrome 扩展不能直接使用；内置用户脚本是主要扩展方式。
- 视频导出对直链有效；blob / MSE 流媒体请用「录制」功能。
- 滚动长图与录屏依赖 CDP，若页面已占用调试端口会自动回退并提示。

## 许可证

本项目采用 **[PolyForm Noncommercial License 1.0.0](LICENSE)**（非商业许可证），完整法律文本见 [LICENSE](LICENSE)，官方地址 <https://polyformproject.org/licenses/noncommercial/1.0.0>。

| | 说明 |
| --- | --- |
| 允许 | 个人学习/研究/实验/测试、私人娱乐、业余项目；慈善、教育、公共研究、公共安全或健康、环保组织及政府机构的使用；非商业前提下复制、修改、分发 |
| 禁止 | **任何商业用途**：企业内部使用、SaaS 或收费服务、二次售卖、集成进盈利产品、用于公司经营获利 |
| 商用授权 | 商业权利由版权方保留，须另行取得版权方书面授权 |
| 再分发 | 必须完整保留 LICENSE 文件 |

注意：该许可证不属于 OSI 认证的开源许可证，因此本项目是「源码可见、仅供非商业使用」，而非自由开源软件。GPL / MIT / Apache 等常见协议都**允许**商业使用，不能满足本项目的要求，故未选用。
