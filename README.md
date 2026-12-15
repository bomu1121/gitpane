# GitPane

GitPane 是文溯（yebian）的多仓库 Git 工作台插件，用来替代“为了看提交记录和执行拉取而打开 Cursor”的日常动作。它是独立仓库，通过文溯插件协议加载，不修改文溯自身的 Git 数据。

## 功能

- 左侧入口 + 右侧工作区：GitPane 是文溯左侧导航栏里的独立入口，内容直接占据右侧主区域，不再以弹窗覆盖笔记。
- 多仓库同窗：GitPane 内部左侧仓库栏同时挂多个项目，分别显示分支、ahead/behind 与暂存状态。
- 可调分栏：改动列表默认收窄到 **380px**，拖动列表与 diff 之间的分隔线可自由调整；双击恢复默认，方向键微调，宽度会持久化到下次打开。
- 源码管理式改动列表：按文件暂存、取消暂存、暂存全部，`Ctrl+Enter` 提交。
- 文件类型图标：直接使用 VS Code / Cursor 同源的 Seti 图标字体，按扩展名与文件名映射（JS / TS / Vue / CSS / JSON / Markdown / 图片 / Rust 等），并按明暗模式切换 Seti 的 light 色值。
- 提交历史：读取全部引用（`--all --date-order`），带多泳道分支图、引用标签、作者与相对时间。
- 提交详情：查看某次提交的文件列表，再点单个文件查看该提交的 diff。
- 双栏 diff 编辑器：左右两侧各自带行号，删除与新增按块对齐；未改动区域折叠成「N 个隐藏的行」，点开可展开。顶部显示文件路径与当前 CSS / 函数作用域，代码带低饱和语法着色；增删底色只做轻量染色，字符与底色都跟随宿主主题。超长行不会再被单元格裁掉：两列按同一网格一起撑宽，由外层滚动容器同步横向滚动，行号槽随内容移动，滚到最右能看到完整末尾。
- 同步：标准 `fetch` 与 `pull`（当前分支上游），以及“拉取自…”（先 fetch，再 `merge --no-edit` 指定远端分支到当前分支）。
- 切换分支：点击仓库标题旁的分支胶囊打开选择器，列表来自宿主 `branches`，按「本地 / 远程 · origin」分组；本地分支默认展开，远程分组默认折叠并显示数量，搜索时自动展开匹配项，当前分支单独标记。确认后走宿主 `gitAction` 的 `checkout`，与 SCM 菜单的“签出到…”共用同一条路径；插件不自己拼 `checkout -b/--track`，工作区有冲突时按 git 的失败结果返回中文提示，不自动储藏或强切。
- SCM 菜单：标题栏的 `…` 按 VS Code Git 扩展 `contributes.menus["scm/title"]` 的原始分组实现：拉取 / 推送 / 克隆 / 签出到… / 抓取，随后是提交、更改、拉取，推送、分支、远程、存储、标记、工作树，最后是“显示 GIT 输出”。文案取自 VS Code 官方简体中文语言包，没有自行改写。

视觉跟随文溯外壳，而不是把 Cursor 的整套工作台 CSS 搬进来。面板使用文溯 `workbench` 协议：宿主在 iframe 加载完成后通过 `pane:theme` 注入当前主题**计算后的** CSS 变量（`--shell-*`、`--blue`、`--serif`、`--sans`、`--mono` 等），插件用 `pane:rpc` 按 `git.read` / `git.write` 能力请求宿主执行 Git 命令；静态主题 token 只作为无头预览和首屏回退。SCM 的行高、菜单几何、hover 才显操作等行为按 VS Code 源码对齐，文件图标直接使用 VS Code `theme-seti` 的图标字体与映射（MIT，见 `src/assets/fonts/LICENSE-Seti.txt`），但颜色仍由宿主 token 控制。界面字体跟随外壳的 Segoe UI Variable Text，标题使用 Newsreader + Noto Serif SC，代码使用 Bricolage Grotesque。只参考 GitDeck 的 Git 操作逻辑，没有沿用它的样式。

## 按需运行边界

- 插件不注册常驻命令；左栏入口只在进入 `/gitpane` 时加载工作区，不注册后台任务、不监听文件、不轮询。
- 所有 Git 操作都在文溯宿主 Rust 端执行，iframe 只通过 RPC 请求，不能直接访问文件系统。
- 离开 GitPane 路由后宿主保活 iframe，但停止刷新与时钟；不会后台轮询或监听工作区。仓库列表仅持久化在 `%APPDATA%\com.yebian.notes\gitpane\repos.json`。
- 宿主用参数数组调用系统 `git`，不经 shell；单次输出上限 4 MiB，diff 上限 42 万字符，最多 40 个仓库、默认 160 条提交。双栏模式按需读取两侧全文，每侧上限 **600 KB / 4,000 行**，超出时自动退回 patch 视图，不把大文件塞进 iframe。

## 构建

```powershell
npm install
npm run verify
```

`npm run verify` 依次跑类型检查、生产构建和 39 个无头场景；只构建可运行 `npm run build`，产物输出到 `site/`。

## 安装到文溯

插件清单为 `apiVersion: 2`、`minAppVersion: 0.1.0`，面板 `context: "workbench"`，声明 `git.read` / `git.write` 能力，权限为 `git:read` / `git:write`；`plugin/main.js` 不注册命令、定时器或后台监听。

最省事的本地安装方式（构建后整体替换插件目录并保留目录名）：

```powershell
npm run install:local
```

也可以打包成 ZIP，在文溯「插件」页点「从 ZIP 安装」：

```powershell
npm run package
```

产物是 `dist/gitpane.workbench-0.2.0.zip`、对应的 `.sha256` 和 `dist/registry.json`，ZIP 根目录只有一个 `gitpane.workbench/` 文件夹，里面是 `plugin.json`、`main.js` 和 `site/`。

插件安装目录：

```text
%APPDATA%\com.yebian.notes\plugins\gitpane.workbench\
```

手动安装时把 `plugin\plugin.json`、`plugin\main.js` 和构建出的 `site\` 整个放进去，然后在文溯「插件」页点「重新扫描」。首次打开面板时授予 `git:read`、`git:write`。

更新时请整体替换 `site\`，不要只覆盖 `index.html`，否则旧 hash 资源会残留。

## 发布

- `package.json`、`plugin/plugin.json`、`package-lock.json` 三处版本必须一致；当前版本 `0.2.0`。
- `npm run package` 会校验清单、能力、权限、`features`（最多 8 条、每条 ≤120 字符）、仓库地址和旧 `gitpane:` 前缀，然后生成 ZIP、SHA256 与 `registry.json`。
- `registry.json` 包含插件 id、版本、Release ZIP 地址、SHA256 和 `minAppVersion`；文溯插件页「检查更新」只读取它并显示版本差，不会自动下载或安装。
- 推送 `v0.2.0` 标签会触发 GitHub Release：CI 先跑 `npm run verify`，再上传 ZIP、`.sha256` 与 `registry.json`。工作流会额外检出公开的 `bomu1121/margin` 宿主仓库（当前主题源在 `feat/native-production-facts-ui` 分支），把 `YEBIAN_ROOT` 指过去，保证 CI 里的主题 CSS 仍来自真实宿主；宿主合回 `main` 后把 workflow 的 `ref` 改回 `main` 即可。

## 使用

1. 点击文溯左侧导航栏的 GitPane 入口，点仓库栏的加号添加仓库目录。
2. 在「改动」里勾选文件暂存，填写提交信息后 `Ctrl+Enter` 提交。
3. 在「历史」里查看全部引用的提交图；历史列表默认占满整个右侧，点提交才打开右侧提交详情，再点文件看该提交 diff。
4. 顶部「拉取」拉取当前分支上游；点右侧箭头选「拉取自…」，可把任意远端分支合并进当前分支。
5. 点标题栏右侧的 `…` 打开完整 SCM 菜单；不可用的命令会按当前仓库状态禁用，执行过的 git 命令可在「显示 GIT 输出」里查看。


## 交互细节

- 切换左侧仓库时右侧不清空：每个仓库的 status/历史有内存缓存，切回已看过的仓库当帧直出，后台再刷新。
- 首次读取用与列表同几何的骨架占位，内容区高度不跳变；读取失败显示重试，而不是一直骨架。
- 切换文件时旧 diff 会留到新 patch 返回后一次替换；切换文件/仓库不会继承上一个视图的滚动位置；暂存、取消暂存、全部暂存、提交都不再先关右栏。列表与详情使用可拖拽分栏，切换文件/仓库时两边宽度保持不动；状态栏和标签计数也按固定宽度排版。
- 插件不提供标题栏关闭按钮；离开 GitPane 用宿主左侧栏的入口切换。
- 启动期间宿主与插件使用同一套骨架几何（274px 仓库栏、32px 行），`index.html` 在 CSS 到达前先按明暗模式铺底色，重开时不会出现白闪或整屏欢迎页。

## 诚实边界

- 已覆盖 `status` / `diff` / `log` / `show` / `fetch` / `pull` / `push` / `merge` / `rebase` / `commit` / 暂存 / 储藏 / 标记 / 远程 / 工作树等常用命令；仍不做 cherry-pick、冲突编辑器、子模块递归或 rebase 交互式编辑。标准拉取直接执行 `git pull`，遵循仓库已有的 `pull.rebase` / `pull.ff` 配置。
- 合并冲突不会自动解决，也不会替用户写冲突标记；命令失败时会转成中文提示并保留关键 Git 信息，由用户在外部处理。
- 依赖系统 `PATH` 中的 `git`；目前只在 Windows 上验收。
- 插件不再保存任何主题色板副本：`styles.css` 只保留一套中性浅/深兜底，真实颜色全部来自宿主注入的计算值。无头测试直接读取文溯的 `src/styles/shell.css`、`src/styles/themes.css`（可用 `YEBIAN_ROOT` 指定仓库位置），所以文溯改主题时插件不需要同步改色。

## 测试

```powershell
npm run verify
```

`verify` 依次跑类型检查、生产构建和无头截图。`npm run shots` 会启动 Vite、拉起无头 Edge（独立临时用户目录、真实滚动条），用 `?fixture=1` 的 mock 仓库数据跑 40 个场景：8 套主题/模式、历史、提交详情、明暗双栏 diff、展开折叠区、可拖拽分栏、关闭 diff 后的占位、拉取菜单、拉取自弹窗、SCM 主菜单与“拉取，推送”子菜单（逐项比对 VS Code 分组与文案）、Seti 文件图标、SCM 键盘交互契约、分支选择器、分支胶囊切换与签出、分支弹窗稳定性、运行时换主题、窄屏、超长行横向滚动，以及 `neutral-light-long-diff-line` 注入一条超长行，要求外层 `overflow-x: auto`、编辑器被撑宽、滚到最右时长行末尾可见（`tailOverflow <= 1`），且两列宽度差 ≤ 1px；`neutral-light-branch-switch` 从仓库标题的分支胶囊打开选择器，断言本地/远程/当前标记，确认后 chip 跟随真实 checkout 结果，并确认符号引用 `origin/HEAD` 不会作为假分支漏进列表；`neutral-light-branch-stable` 在加载、筛选、清空、展开/折叠远程分组和方向键滚动时逐项比对弹窗、列表与行宽的坐标，要求滚动条出现或消失时都不位移；`neutral-light-history-full-width` 先打开工作区差异再切历史，断言历史占满整宽、右侧 `gp-detail` / 占位容器都不存在；`operation-stability`、`file-switch-stable`、`commit-switch-stable`、`switch-repo-detail-stable`、`operation-race`。`neutral-light-split-diff` / `neutral-dark-split-diff` 断言两列等宽、每行两个行号槽、未改动区折叠、语法 token 与 `style scoped › .security-group-name-input` 面包屑，并计算正文、字符串 token 与新增底色的 WCAG 对比度（均需 ≥ 4.5）；`neutral-light-expanded-fold` 点开折叠条，要求行数增加并保留「N 行未改动」标签；`neutral-light-resizable-split` 断言默认列表宽 380px，模拟拖动 120px 后列表与详情同步改变、分隔线 aria 值一致。`operation-stability` 用 60ms 延迟和超长 diff，逐帧采样切文件、暂存、取消暂存、全部暂存、全部取消、提交和历史详情，硬性断言内容区、列表、详情列、提交框、状态栏、标签和状态项坐标不变，并且切换/暂存阶段不出现骨架；`switch-repo-detail-stable` 在打开 diff 后切仓库，要求详情列几何逐帧不变、标题行不出现「正在切换仓库」或转圈，旧 diff 保持到目标 diff 返回后一次替换；`file-switch-stable` 在慢 diff 下切文件，要求旧 patch 一直被保留、不出现骨架/空占位，也不画转圈；`commit-switch-stable` 在提交详情里切提交，要求哈希区与“更改的文件”标题逐帧不动，加载态只有三点脉冲、没有文字或旧骨架，返回看过的提交命中缓存直接出文件；`operation-race` 在暂存返回前切文件，要求迟到的 status 不抢选择。`neutral-light-file-icons` 会断言每个文件行都有 Seti 图标、字体为 `seti`、宽度 16px，并逐项比对 `.vue` / `.ts` / `.rs` / `.css` / `.md` / `.png` 的 glyph 与 light 色值；`interaction-contract` 锁定 24px 行高、13px 菜单、4px/5px 菜单间距，以及 Home/End、方向键、首字母检索、子菜单进出、Esc 和分支选择器键盘操作。每个场景都会把文溯真实主题 CSS 注入页面、按宿主的变量清单下发 token，然后检查：没有横向/纵向溢出、没有小于 10.5px 的可见文字、界面字体不含 Sora、`--gp-bg`/`--gp-fg`/`--gp-surface` 与 `--shell-*` 一致、语义 token 全部有值（防止引用宿主不下发的变量）、`styles.css` 不再直接读 `--ink`/`--surface` 这类宿主变量。整个过程不打开可见窗口、不抢焦点，也不触碰日常浏览器配置；临时 profile 在结束后删除。

语法着色是内置的轻量正则词法器（注释、字符串、数字、关键字、标签、属性），不是完整语法树；diff 用共享网格渲染：单元格按最长行取宽，编辑器宽度取 `max-content`，横向滚动交给外层 `.gp-diff-code`；因此两列永远等宽、一起移动，长行滚到最右能看到完整末尾。

如果只想在后台复核而不留截图，仍然可以单独跑 `npm run typecheck` 和 `npm run build`；它们不会启动任何窗口。

宿主侧（在文溯仓库）：

```powershell
cd D:\Develop\yebian\src-tauri
cargo test --lib --no-default-features gitpane::tests
```

## 许可证

MIT
