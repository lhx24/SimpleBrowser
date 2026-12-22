'use strict';

/*
 * 简网 / SimpleWeb 外壳国际化
 * 默认中文：lang='zh' 时 tr() 原样返回，DOM 完全不改动，中文版行为零影响。
 * 英文模式：按词短语替换，并保护「」『』""'' 内的用户数据（网站名、收藏名等）。
 */

const I18N = (function () {
  // 中文 → 英文。短语粒度，便于覆盖带变量的动态提示（如「已切换到『森林』主题」）
  const DICT = {
    // 通用
    '简网': 'SimpleWeb',
    '简网快捷菜单': 'SimpleWeb quick menu',
    '简网已是系统默认浏览器': 'SimpleWeb is already the default browser',
    '把 Web 浏览器选为「简网」': 'choose SimpleWeb as the Web browser',
    '请把 Web 浏览器选为': 'please choose',
    '想彻底退出请右键托盘图标选': 'to quit completely, right-click the tray icon and choose',
    '修改后点右上角的保存图标生效': 'click the save icon at the top right to apply',
    '点右上角的保存图标生效': 'click the save icon at the top right to apply',
    '当前没有可打印的网页': 'No printable page at the moment',
    '已打开打印对话框': 'Print dialog opened',
    '打印失败': 'Print failed',
    '就绪': 'Ready',
    '提示': 'Notice',
    '确认': 'Confirm',
    '确定': 'OK',
    '取消': 'Cancel',
    '关闭': 'Close',
    '保存': 'Save',
    '删除': 'Delete',
    '编辑': 'Edit',
    '重命名': 'Rename',
    '新增': 'Add',
    '添加': 'Add',
    '移除': 'Remove',
    '打开': 'Open',
    '新建': 'New',
    '刷新': 'Refresh',
    '返回': 'Back',
    '前进': 'Forward',
    '前往': 'Go',
    '搜索': 'Search',
    '下载': 'Download',
    '历史': 'History',
    '设置': 'Settings',
    '关闭标签': 'Close tab',
    '关闭标签页': 'Close tab',
    '新建标签': 'New tab',
    '新建标签页': 'New tab',
    '无痕标签页': 'Incognito tab',
    '新建无痕标签': 'New incognito tab',
    '无痕工作区': 'Incognito workspace',
    '常规工作区': 'Regular workspace',
    '最小': 'Minimize',
    '最大化/还原': 'Maximize / Restore',
    '工作区': 'Workspace',
    '按容器分区查看标签（文件夹）': 'View tabs grouped by container',
    '面板': 'Panel',
    '按容器分区': 'Grouped by container',
    '容器分区': 'Container groups',
    ' 个标签': ' tabs',
    ' 个分区': ' groups',
    ' 个容器': ' containers',
    ' 个网址': ' URLs',
    ' 个程序': ' apps',
    ' 个脚本': ' scripts',
    '还没有标签': 'No tabs here yet',
    '该分区还没有标签': 'No tabs in this group yet',
    '全部展开': 'Expand all',
    '管理容器': 'Manage containers',
    '展开全部标签页': 'Show all tabs',
    '展开全部收藏': 'Show all bookmarks',
    '展开全部标签': 'Show all tabs',
    '收藏管理': 'Bookmarks',
    '收藏': 'Bookmarks',
    '＋ 管理': '+ Manage',
    '百度搜索': 'Baidu Search',
    '必应搜索': 'Bing Search',
    '百度': 'Baidu',
    '必应': 'Bing',
    '豆包': 'Doubao',
    '千问': 'Qwen',
    '文心一言': 'Ernie Bot',
    '扩展': 'Extensions',
    '收藏当前网页': 'Bookmark this page',
    '快捷搜索': 'Quick search',
    '快捷菜单': 'Quick menu',
    '在当前网页中查找': 'Find in this page',
    '上一个': 'Previous',
    '下一个': 'Next',
    '关闭（Esc）': 'Close (Esc)',
    '搜索或输入网址': 'Search or enter a URL',
    '搜索命令、程序、网页关键字，或输入网址': 'Search commands, apps, keywords or enter a URL',
    'Ctrl+F 打开': 'Ctrl+F to open',
    '选择': 'Select',
    '打开网址': 'Open URL',
    '搜索「': 'Search for ',
    '暂无': 'None',
    '暂无记录': 'No records',
    '暂无容器': 'No containers',
    '暂无域名规则': 'No domain rules',
    '暂无用户脚本': 'No userscripts',
    '暂无下载记录': 'No downloads yet',
    '没有匹配的记录': 'No matching records',
    '该范围内暂无历史记录': 'No history in this range',
    '读取中': 'Loading',
    '已保存': 'Saved',
    '已复制': 'Copied',
    '已清除': 'Cleared',
    '已完成': 'Done',
    '失败': 'Failed',
    '错误': 'Error',
    '启用': 'Enable',
    '停用': 'Disable',
    '已启用': 'Enabled',
    '已停用': 'Disabled',
    '开始': 'Start',
    '完成': 'Done',
    '取消下载': 'Cancel download',
    '下载完成': 'Download complete',
    '开始下载': 'Download started',
    '下载已取消': 'Download cancelled',
    '下载已中断': 'Download interrupted',
    '打开文件所在位置': 'Show in folder',
    '隐私模式': 'Privacy mode',
    '已开启': 'Enabled',
    '已关闭': 'Disabled',

    // 主题与菜单
    '选择主题': 'Choose theme',
    '🎨 主题': '🎨 Theme',
    '🛡 隐私模式': '🛡 Privacy mode',
    '🖨 打印网页': '🖨 Print page',
    '⚙ 设置': '⚙ Settings',
    'ℹ 关于简网': 'ℹ About SimpleWeb',
    '浅色': 'Light',
    '默认清爽': 'Clean default',
    '深色': 'Dark',
    '午夜蓝': 'Midnight blue',
    '深蓝 + 青蓝': 'Deep blue + cyan',
    '暮光紫': 'Twilight violet',
    '暗紫 + 淡紫': 'Dark violet + lilac',
    '护眼': 'Sepia / eye care',
    '纸张米黄': 'Warm paper tone',
    '森林': 'Forest',
    '低饱和绿': 'Muted green',
    '点一下立即预览，可反复切换；只影响浏览器外壳配色': 'Click to preview; only the browser chrome changes',
    '已切换到': 'Switched to',
    '主题': 'theme',

    // 首页
    '常用程序': 'Favorites / apps',
    '＋ 添加程序': '+ Add app',
    '暂无程序，点': 'No apps yet, click',
    '添加': 'add',
    '搜索引擎': 'Search engine',
    'AI': 'AI',
    '工作': 'Work',
    '首页': 'Home',
    '回到首页': 'Go home',

    // 设置分类
    '常规': 'General',
    '下载': 'Downloads',
    '首页': 'Homepage',
    '安全': 'Security',
    '隐私与数据': 'Privacy & data',
    '常用程序': 'Apps',
    '场景工作台': 'Scenes',
    '容器标签': 'Containers',
    '系统': 'System',
    '脚本与扩展': 'Scripts & extensions',
    '关于': 'About',
    '语言': 'Language',
    '中文（简体）': 'Chinese (Simplified)',
    'English': 'English',
    '界面语言': 'Interface language',
    '切换后外壳界面立即更新，网页内容不受影响；默认中文': 'Applies to the browser UI immediately; web pages are unaffected',

    // 基本设置 / 搜索引擎
    '基本设置': 'Basic settings',
    '自定义首页网址（留空使用内置首页）': 'Custom homepage URL (empty = built-in home)',
    '管理搜索引擎': 'Manage search engines',
    '默认搜索引擎': 'Default search engine',
    '可到': 'You can go to',
    '分类添加自己的搜索地址': 'to add your own search URL',
    '搜索地址必须包含 %s（关键词占位符）。首页引擎按钮、地址栏搜索与默认搜索都使用这里的配置；用 ↑↓ 调整顺序，点「设为默认」指定默认引擎。': 'Search URLs must contain %s (keyword placeholder). Used by home chips, address bar and default search. Use ↑↓ to reorder, "Set default" to choose the default.',
    '名称': 'Name',
    '简称': 'Short name',
    '当前默认': 'Default',
    '设为默认': 'Set default',
    '上移': 'Move up',
    '下移': 'Move down',
    '＋ 新增引擎': '+ Add engine',
    '保存引擎': 'Save engines',
    '至少保留一个含 %s 的搜索地址': 'Keep at least one search URL containing %s',
    '搜索引擎已保存': 'Search engines saved',
    '保存搜索引擎失败': 'Failed to save search engines',

    // 下载
    '下载目录': 'Download folder',
    '留空使用默认目录': 'Empty = default folder',
    '选择目录': 'Choose folder',
    '已选择下载目录，点击右上角保存图标生效': 'Folder selected; click the save icon to apply',
    '打开目录选择框失败': 'Failed to open folder picker',

    // 首页编辑
    '首页分类与网址': 'Home categories & sites',
    '管理内置首页的分类与常用网址，独立页面编辑更宽敞': 'Manage built-in home categories and sites',
    '打开首页分类与网址': 'Open home categories & sites',

    // 安全 / 隐私
    '密码管理': 'Password manager',
    '管理已保存的账号密码与加密密钥': 'Manage saved credentials and the encryption key',
    '打开密码管理': 'Open password manager',
    '脚本与网络权限': 'Scripts & network permissions',
    '允许用户脚本访问本机 / 内网地址': 'Allow userscripts to access local / intranet addresses',
    '默认关闭，防止脚本借浏览器权限访问路由器或内网服务；仅确实需要时开启，修改后点右上角保存图标生效。': 'Off by default to prevent access to routers or intranet services. Enable only when needed.',
    '广告请求过滤已从设置界面移除，当前始终关闭，不会有看不见的拦截行为。': 'Ad request blocking has been removed from settings and is always off.',
    '数据备份': 'Data backup',
    '导出数据': 'Export data',
    '导入数据': 'Import data',
    '导出的 JSON 含收藏、历史、脚本、图标与加密后的密码；导入会覆盖当前数据，导入前自动生成 .before-import 备份。': 'Exported JSON includes bookmarks, history, scripts, icons and encrypted passwords. Import overwrites current data and creates a .before-import backup.',
    '清除浏览数据': 'Clear browsing data',
    '历史记录': 'Browsing history',
    '下载记录': 'Download records',
    '网站图标缓存': 'Favicon cache',
    '标签会话（下次启动不恢复标签）': 'Tab session (do not restore tabs next launch)',
    '网页缓存与 Cookie（会退出已登录网站）': 'Web cache and cookies (will sign you out)',
    '清除所选数据': 'Clear selected data',
    '快捷键': 'Keyboard shortcuts',
    '请先勾选要清除的项目': 'Select at least one item to clear',
    '确定清除所选的浏览数据？此操作不可撤销。': 'Clear the selected browsing data? This cannot be undone.',
    '所选浏览数据已清除': 'Selected browsing data cleared',
    '导入会覆盖当前的收藏、历史、脚本与设置（导入前会自动生成备份文件）。确定继续？': 'Import overwrites current bookmarks, history, scripts and settings (a backup is created first). Continue?',
    '导入简网数据': 'Import SimpleWeb data',
    '数据已导入': 'Data imported',
    '数据导入': 'Data import',
    '导出失败': 'Export failed',
    '数据已导出': 'Data exported',
    '导出简网数据': 'Export SimpleWeb data',

    // 场景
    '把首页网址、收藏程序、用户脚本和容器打包成一个场景，一键切换工作 / 摸鱼 / 开发 / AI 状态；切换会关闭所有非固定标签。统一搜索（Ctrl+F）和标签栏右键菜单也能直接切换。': 'Bundle URLs, apps, userscripts and a container into one scene. Switching closes all unpinned tabs. Also available from the quick search (Ctrl+F) and tab context menu.',
    '＋ 新建场景': '+ New scene',
    '还没有场景，点': 'No scenes yet, click',
    '把常用网址、程序和脚本打包起来': 'to bundle your URLs, apps and scripts',
    '场景名称，如：工作 / 摸鱼 / 开发': 'Scene name, e.g. Work / Focus / Dev',
    '场景颜色': 'Scene color',
    '每行一个网址；可写': 'One URL per line; you can use',
    '场景启动的程序': 'Apps launched by this scene',
    '还没有程序收藏，可在': 'No app favorites yet; add them in',
    '里添加': '',
    '切换后启用的用户脚本（点一下添加/移除，自动读取已安装脚本）': 'Userscripts enabled after switching (click to add/remove; auto-synced with installed scripts)',
    '暂无用户脚本，可到': 'No userscripts yet; install them in',
    '默认容器': 'Default container',
    '不使用容器': 'No container',
    '保存场景': 'Save scene',
    '切换': 'Switch',
    '请填写场景名称': 'Enter a scene name',
    '删除这个场景？': 'Delete this scene?',
    '已就绪': 'is ready',
    '脚本模板库': 'Script templates',
    '安装此脚本': 'Install script',
    '已安装': 'Installed',
    '这里只是可安装的脚本配置。点': 'These are installable script configs. Click',
    '后会变成普通用户脚本，可以启用、停用、编辑或删除；不写死在浏览器代码里。': 'to install as a normal userscript that can be enabled, disabled, edited or removed; nothing is hardcoded in the browser.',
    '当前网页没有匹配的脚本': 'No matching script on this page',

    // 容器
    '容器怎么用': 'How containers work',
    '在标签栏空白处右键，选择新建该容器的标签，即可得到一个独立登录的标签。': 'Right-click an empty area of the tab bar and choose New container tab to get an isolated tab.',
    '建一个分区': 'create a group',
    '这个容器': 'this container',
    '自动归入': 'auto-grouped',
    '，比如': ', e.g.',
    '点': 'Click',
    '每个容器使用独立 session 分区，可以同时登录同一个网站的多个账号。下面是完整用法，照着做一遍就会了。': 'Each container uses an isolated session partition, so you can sign in to multiple accounts on the same site. Follow the steps below.',
    '点「＋ 新建容器」建一个分区，比如': 'Click "+ New container" to create a group, e.g.',
    '在标签栏空白处右键 → 选': 'Right-click an empty area of the tab bar → choose',
    '，就得到一个独立登录的标签。': 'to get an isolated tab.',
    '想让某个网站固定走这个容器：在它的标签上右键 → 「移到容器」，会自动记住域名；以后打开同域名（含子域名）自动归入。': 'To pin a site to a container: right-click its tab → "Move to container". The domain is remembered, including subdomains.',
    '同容器的标签会自动收进标签栏的': 'Tabs in the same container are collected into a container folder in the tab bar (showing the name and color). Click the folder to expand and pick a tab.',
    '点开即可看到各容器标签。': 'Click the folder to see its tabs.',
    '不想再用容器：在标签右键菜单，或点开文件夹后点标签右侧': 'To stop using a container: use the tab context menu, or click the ↩ button next to a tab in the folder.',
    '，同时移除该域名的自动规则。': 'The domain rule is removed too.',
    '容器名称，如：工作 / 个人 / 购物': 'Container name, e.g. Work / Personal / Shopping',
    '容器颜色': 'Container color',
    '新建容器': 'New container',
    '新建该容器标签': 'New tab in this container',
    '＋ 新建容器': '+ New container',
    '删除容器不会清除其已保存的 Cookie，但已有容器标签会退回主分区，指向它的域名规则也会被移除。继续？': 'Deleting a container keeps its cookies, but its tabs return to the main partition and its domain rules are removed. Continue?',
    '删除容器': 'Delete container',
    '域名分区规则': 'Domain grouping rules',
    '标签右键': 'Right-click a tab',
    '即自动记住该域名；下次打开同一域名（含子域名）时自动归入该容器。规则保存在本地，重新启动仍有效。右键': 'to move it to a container — the domain is remembered automatically. The same domain (and subdomains) is grouped on restart. Right-click',
    '会同时移除该域名的规则。': 'removes the domain rule too.',
    '域名，如 baidu.com': 'Domain, e.g. baidu.com',
    '添加规则': 'Add rule',
    '请填写有效域名，如 baidu.com': 'Enter a valid domain, e.g. baidu.com',
    '请先新建一个容器': 'Create a container first',
    '的分区规则': 'domain rule',
    '域名规则保存失败': 'Failed to save domain rules',
    '已移出容器，退回常规分区': 'Removed from container, back to the regular partition',
    '已移出容器，并移除该域名的自动分区规则': 'Removed from container; the domain rule was deleted',
    '已按域名规则自动归入': 'Auto-grouped by domain rule',
    '使用独立登录分区': 'using an isolated login partition',
    '移到容器': 'Move to container',
    '移出容器': 'Remove from container',
    '移出容器，退回常规标签': 'Remove from container (back to regular tab)',
    '在此容器新建标签': 'New tab in this container',
    '容器还没有标签': 'container has no tabs yet',
    '个标签（点击展开）': ' tabs (click to expand)',
    '容器': 'Container',
    '管理域名分区规则': 'Manage domain rules',
    '新建「': 'New ',
    '」容器标签': ' container tab',

    // 系统
    '任务栏与后台常驻': 'Taskbar and background',
    '开启后点关闭按钮只会隐藏窗口，简网继续在后台运行；点右下角托盘图标即可恢复，': 'When enabled, the close button hides the window and SimpleWeb keeps running in the background. Restore it from the tray icon.',
    '要把图标固定在任务栏：运行简网后右键任务栏上的图标 → 「固定到任务栏」。': 'To pin to the taskbar: right-click the running SimpleWeb icon → "Pin to taskbar".',
    '关闭时最小化到系统托盘（常驻后台）': 'Hide to system tray on close (stay in background)',
    '开机自动启动简网': 'Start SimpleWeb at login',
    '默认浏览器': 'Default browser',
    '正在检查默认浏览器状态…': 'Checking default browser status…',
    '设为默认浏览器': 'Set as default browser',
    '当前系统不支持自动注册默认浏览器': 'This system does not support automatic registration',
    '尚未设为默认浏览器': 'Not set as default browser',
    '注册默认应用失败，请以当前用户重试': 'Failed to register the app; retry as the current user',
    '已打开系统默认应用设置': 'System default apps settings opened',

    // 扩展与关于
    '用户脚本': 'Userscripts',
    '原生运行 .user.js 脚本，不依赖篡改猴；安装后标签栏出现 JS 快捷入口': 'Native .user.js support without Tampermonkey; a JS shortcut appears in the tab bar',
    '打开用户脚本': 'Open userscripts',
    '扩展（插件）': 'Extensions',
    '从本地文件夹安装 Chrome 扩展，安装后可像普通浏览器插件一样使用': 'Install Chrome extensions from a local folder',
    '打开扩展管理': 'Open extension manager',
    '产品信息': 'Product info',
    '版本': 'Version',
    '内核': 'Engine',
    '运行平台': 'Platform',
    '作者': 'Author',
    'Git 地址': 'Git repository',
    '打开仓库': 'Open repository',
    '复制地址': 'Copy URL',
    '源码、问题反馈与更新都在该仓库；仓库内不含任何个人数据。': 'Source, issues and updates live there; no personal data is in the repository.',
    '许可证': 'License',
    '查看完整协议': 'View full license',
    '数据与隐私': 'Data & privacy',
    '署名-非商业性使用': 'Attribution-NonCommercial',
    '在保留署名、许可链接与修改说明的前提下，允许为非商业目的复制、修改与分发；不得以商业利益或金钱报酬为主要目的使用。商用须取得作者 linhongxiang 单独书面授权。该协议不属于 OSI 认证的开源许可证。': 'Non-commercial copy, modify and distribute with attribution, license link and change notice. Commercial use requires written permission from linhongxiang. This is not an OSI-approved open-source license.',
    '收藏、历史、下载记录、密码、Cookie、会话与 favicon 缓存均存放在': 'Bookmarks, history, downloads, passwords, cookies, session and favicon cache are stored in',
    '，不在仓库内，也不随软件发布。': '— not in the repository or release.',

    // 脚本面板
    '＋ 安装本地脚本': '+ Install local script',
    '＋ 粘贴脚本': '+ Paste script',
    '▶ 执行': '▶ Run',
    '▶': '▶',
    '改为自动': 'Make automatic',
    '改为仅手动': 'Make manual only',
    '仅手动': 'Manual only',
    '编辑代码': 'Edit code',
    '没有声明规则（对所有 http/https 网页生效）': 'No declared rules (applies to all http/https pages)',
    '匹配：': 'Matches:',
    '脚本内容不能为空': 'Script content cannot be empty',
    '脚本已更新，刷新网页后重新注入': 'Script updated; reload the page to re-inject',
    '安装失败': 'Install failed',
    '已安装': 'installed',
    '脚本已停用': 'Script disabled',
    '脚本已启用，刷新网页后生效': 'Script enabled; reload the page to apply',
    '删除这个用户脚本？它的 GM 存储数据也会一并清除。': 'Delete this userscript? Its GM storage will also be cleared.',
    '已在当前网页执行': 'Executed on the current page',
    ' 个用户脚本': ' userscripts',

    // 提示语
    '设置已保存': 'Settings saved',
    '保存设置失败': 'Failed to save settings',
    '标签已关闭': 'Tab closed',
    '标签已固定': 'Tab pinned',
    '已取消固定': 'Tab unpinned',
    '已关闭其他标签': 'Other tabs closed',
    '已关闭所有非固定标签': 'All unpinned tabs closed',
    '已关闭左侧标签': 'Tabs to the left closed',
    '已关闭右侧标签': 'Tabs to the right closed',
    '已恢复上次打开的': 'Restored',
    '正在加载': 'Loading',
    '无法打开该地址': 'Cannot open this address',
    '已复制 Git 地址': 'Git URL copied',
    '数据已写入': 'Saved to',
    '打开文件夹': 'Open folder',
    '导出失败：': 'Export failed: ',
    '已导出': 'Exported',
    '保存失败：': 'Save failed: ',
    '该网站': 'this site',
    '是否保存': 'Save credentials for',
    '的账号密码？': '?',
    '账号：': 'Account: ',
    '（空）': '(empty)',
    '保存密码': 'Save password',
    '使用已保存的密码': 'Use saved password',
    '密钥已设置': 'Key set',
    '密钥已解锁': 'Key unlocked',
    '密钥已锁定': 'Key locked',
    '尚未设置密钥': 'No key set yet',
    '首次保存密码时设置': 'Set one when saving a password first time',
    '请填写': 'Please enter',
    '不能为空': 'cannot be empty',
    '没有可打印的网页': 'No printable page'
  };

  const pairs = Object.keys(DICT).sort(function (a, b) { return b.length - a.length; })
    .map(function (k) { return [k, DICT[k]]; });
  let lang = 'zh';
  let observer = null;

  function tr(text) {
    if (lang !== 'en' || typeof text !== 'string' || !text) return text;
    // 保护「」『』与引号里的用户数据，避免网站名/收藏名被误翻译
    const held = [];
    let out = text.replace(/「[^」]*」|『[^』]*』|"[^"]*"|'[^']*'/g, function (m) {
      held.push(m);
      return '\u0001' + (held.length - 1) + '\u0001';
    });
    for (let i = 0; i < pairs.length; i++) {
      if (out.indexOf(pairs[i][0]) !== -1) out = out.split(pairs[i][0]).join(pairs[i][1]);
    }
    return out.replace(/\u0001(\d+)\u0001/g, function (m, i) { return held[Number(i)]; });
  }

  const SKIP = { WEBVIEW: 1, SCRIPT: 1, STYLE: 1, SVG: 1 };
  // 用户数据区域：网站标题、收藏名、场景名等不做翻译
  const SKIP_IDS = {
    tabs: 1, 'bm-items': 1, 'home-categories': 1, 'home-apps': 1, 'history-list': 1,
    'cmd-list': 1, 'us-list': 1, 'ctn-list': 1, 'sc-list': 1, 'ct-rules': 1
  };
  const SKIP_CLASSES = {
    'tab-menu-head': 1, 'row-title': 1, 'ws-row-title': 1, 'ct-rule-host': 1,
    'ct-folder-name': 1, 'tabs-dd-name': 1, 'ct-folder-title-name': 1, 'us-tpl-name': 1,
    'ct-rule-ct': 1, 'app-card': 1, 'site-card': 1
  };
  const ATTRS = ['title', 'placeholder', 'aria-label'];

  function walk(root, fn) {
    if (!root) return;
    if (root.nodeType === 1) {
      if (SKIP[root.tagName] || SKIP_IDS[root.id] || root.hasAttribute('data-no-i18n')) return;
      const cls = root.className && typeof root.className === 'string' ? root.className.split(/\s+/) : [];
      for (let c = 0; c < cls.length; c++) if (SKIP_CLASSES[cls[c]]) return;
      for (let i = 0; i < ATTRS.length; i++) {
        const a = root.getAttribute(ATTRS[i]);
        if (a) fn.attr(root, ATTRS[i], a);
      }
      const kids = root.childNodes;
      for (let i = 0; i < kids.length; i++) walk(kids[i], fn);
    } else if (root.nodeType === 3) fn.text(root);
  }

  const TRANSLATE = {
    text: function (n) {
      if (n.__i18nOrig === undefined) n.__i18nOrig = n.nodeValue;
      const v = tr(n.__i18nOrig);
      if (v !== n.nodeValue) n.nodeValue = v;
    },
    attr: function (el, name, value) {
      if (el.__i18nAttrs === undefined) el.__i18nAttrs = {};
      if (el.__i18nAttrs[name] === undefined) el.__i18nAttrs[name] = value;
      const v = tr(el.__i18nAttrs[name]);
      if (v !== el.getAttribute(name)) el.setAttribute(name, v);
    }
  };

  const RESTORE = {
    text: function (n) { if (n.__i18nOrig !== undefined) n.nodeValue = n.__i18nOrig; },
    attr: function (el, name) {
      if (el.__i18nAttrs && el.__i18nAttrs[name] !== undefined) el.setAttribute(name, el.__i18nAttrs[name]);
    }
  };

  function apply(root) { if (lang === 'en') walk(root || document.body, TRANSLATE); }
  function restore(root) { walk(root || document.body, RESTORE); }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(function (records) {
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        for (let j = 0; j < r.addedNodes.length; j++) {
          const n = r.addedNodes[j];
          if (n.nodeType === 1 || n.nodeType === 3) walk(n, TRANSLATE);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function setLang(next, root) {
    lang = next === 'en' ? 'en' : 'zh';
    if (lang === 'zh') {
      if (observer) { observer.disconnect(); observer = null; }
      restore(root || document.body);
    } else {
      apply(root || document.body);
      startObserver();
    }
    return lang;
  }

  return {
    tr: tr, apply: apply, restore: restore, setLang: setLang,
    getLang: function () { return lang; }
  };
})();
