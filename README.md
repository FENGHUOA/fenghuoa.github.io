# 纯静态个人博客

零依赖、纯静态输出的个人博客模板：Markdown 写文章，GitHub Actions 自动构建并部署到 GitHub Pages，附带一个用 fine-grained PAT 驱动的「作者模式」（`/zx/`），可在线发布文章、上传图片切换页面背景。

- **纯静态**：构建产物只有 HTML / CSS / JS，无后端、无数据库、无 SPA 路由
- **零依赖**：自带 Markdown 解析器与构建脚本，`npm install` 都不用跑
- **阅读模式**：首页文章列表（搜索 + 标签筛选）、文章页（阅读进度、代码块复制、上下篇）
- **作者模式 `/zx/`**：写文章 / 文章管理 / 背景设置（上传图片 + 轮播）
- **背景轮播**：作者模式上传图片后，所有访客都能看到；支持单张或轮播

---

## 一、目录结构

```
.
├── .github/workflows/deploy.yml   # GitHub Actions：构建 + 部署 Pages
├── config/site.json               # 站点配置（标题、作者、仓库信息、背景配置）
├── content/posts/                 # 文章源文件（Markdown），一篇一个 .md
├── assets/
│   ├── bg/                        # 背景图（作者模式上传到这里）
│   ├── img/                       # 文章配图，正文里用 ../assets/img/xxx.png 引用
│   └── favicon.svg
└── src/
    ├── build.mjs                  # 构建脚本（零依赖）
    ├── lib/
    │   ├── markdown.mjs           # 零依赖 Markdown 渲染器
    │   ├── frontmatter.mjs        # Front Matter 解析 / 序列化
    │   └── templates.mjs          # 页面模板
    └── static/                    # 原样拷贝到 dist/ 的静态资源
        ├── css/style.css          # 全站样式
        ├── css/author.css         # 作者模式样式
        └── js/app.js              # 背景轮播 / 搜索筛选 / 进度条 / 代码复制
            js/github.js           # GitHub REST API 封装
            js/author.js           # 作者模式逻辑
```

构建产物输出到 `dist/`（已在 `.gitignore` 里，不需要提交）。

---

## 二、本地预览

需要 Node.js ≥ 18。

```bash
node src/build.mjs --serve
# 阅读模式：http://localhost:4173/
# 作者模式：http://localhost:4173/zx/
```

只构建不启动服务器：

```bash
node src/build.mjs
```

> 本地预览时作者模式也可以正常连接 GitHub（浏览器直接调 GitHub API，无后端）；
> 只是本地 `dist/` 不会被自动重建，发布后要重新跑一次 `node src/build.mjs` 才能看到效果。

---

## 三、部署到 GitHub Pages

1. 在 GitHub 新建一个仓库（**public**，免费版 Pages 只支持公开仓库）。
2. 把本目录所有文件提交并推送到 `main` 分支：

   ```bash
   git init
   git add .
   git commit -m "init blog"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```

3. 修改 `config/site.json` 里的 `repo` 字段，填上你的仓库信息（作者模式会用这个做默认值）：

   ```json
   "repo": { "owner": "<你的用户名>", "name": "<仓库名>", "branch": "main" }
   ```

4. 在仓库页面进入 **Settings → Pages**，把 **Build and deployment → Source** 选为 **GitHub Actions**。
5. 推送代码后，Actions 会自动跑 `Deploy to GitHub Pages`（也可以手动在 Actions 页面 `Run workflow`）。完成后访问：

   - 阅读模式：`https://<用户名>.github.io/<仓库名>/`
   - 作者模式：`https://<用户名>.github.io/<仓库名>/zx/`

> 若之后绑定自定义域名，把 Pages 的 Custom domain 填好即可，站内所有链接都是相对路径，不用改代码。

---

## 四、站点配置 `config/site.json`

| 字段 | 说明 |
| --- | --- |
| `title` | 站点标题（页头 / 首页大标题） |
| `kicker` | 首页大标题上方的小字（英文装饰语） |
| `description` | 站点描述，用于首页副标题和 `<meta name="description">` |
| `author` | 作者名，用于页脚版权 |
| `footer` | 页脚一句话 |
| `authorPath` | 作者模式的 URL 路径，默认 `zx`（即 `/zx/`）。改动后旧链接失效 |
| `repo.owner` / `repo.name` / `repo.branch` | 仓库信息，作者模式表单的默认值 |
| `background` | 背景配置，**作者模式会自动回写这里**，一般不用手改 |

`background` 结构：

```json
"background": {
  "mode": "carousel",     // "single" 只用第一张 | "carousel" 自动轮播
  "interval": 10,         // 轮播间隔（秒）
  "overlay": 0.55,        // 背景遮罩浓度 0 ~ 0.9，越大文字越清晰
  "blur": 0,              // 背景模糊（px）
  "images": ["assets/bg/xxx.jpg"]
}
```

---

## 五、写文章

### 方式 A：本地写 Markdown（推荐）

在 `content/posts/` 新建 `my-post.md`，提交推送即可：

```markdown
---
title: "文章标题"          # 必填
date: 2026-01-01 10:00     # 必填，用于排序和展示
tags: [技术, 随笔]          # 可选
summary: "列表页展示的一句话摘要"   # 可选
draft: false               # 可选，true 则不会被构建
---

正文……
```

- 文件名即 URL 短链（`my-post.md` → `/posts/my-post.html`），也可以用 `slug:` 覆盖。
- 配图放到 `assets/img/`，正文里写 `![说明](../assets/img/xxx.png)`。
- 支持的 Markdown 语法见 `content/posts/markdown-guide.md` 示例文章。
- 支持 `draft: true` 隐藏草稿。

### 方式 B：作者模式在线写

访问 `/zx/` → 「写文章」，写完点「发布到 GitHub」，等价于往 `content/posts/` 提交一个 `.md` 文件。
也可以点「导入本地 .md」，把本地文件读进来（会自动解析 Front Matter）再发布。

编辑器能力：

- **实时预览**：写作区右边并排「实时预览」，边写边看，图片直接显示（默认开启，右上角按钮可折叠）
- **格式工具栏**：加粗 / 斜体 / H2 / H3 / 引用 / 行内代码 / 代码块 / 列表 / 链接 / 图片链接 / 表格 / 分割线
- **上传图片**：点「上传图片」选图，或者直接把图片**拖进编辑器**、**Ctrl+V 粘贴截图**，
  会自动压缩（最长边 1800px，>900KB 才压）并提交到 `assets/img/`，同时在光标处插入 `![文件名](../assets/img/xxx.png)`
- **正文图片面板**：正文里出现的图片会自动分类列出
  - `仓库` —— 已经在 `assets/img/` 里，正常
  - `外链` —— `https://...` 远程图片，可直接显示；点「转存到仓库」会下载并提交到 `assets/img/` 后替换链接
  - `本地` —— 相对路径（如 `./images/a.png`），**发布后会裂图**；点「选择文件」按文件名匹配上传并自动替换链接
  - `base64` —— 内嵌 data URL，不处理

> 远程图片「转存」走浏览器 `fetch`，如果对方站点不允许跨域（CORS）会失败并提示，
> 此时保留外链即可（`<img>` 加载不受 CORS 限制，访客照常看到）。
> 本地图片也可以一次多选：按**文件名**与正文里的引用匹配，命中即上传替换。

---

## 六、作者模式 `/zx/`

### 1. 准备 fine-grained PAT

GitHub → Settings → Developer settings → **Personal access tokens → Fine-grained tokens** → Generate new token：

- **Repository access**：只选 `Only select repositories` → 勾选这个博客仓库
- **Permissions → Repository permissions**：
  - `Contents`：**Read and write**（必需，用于提交文章/配置/图片）
  - `Actions`：**Read-only**（可选，用于在页面上显示构建进度）
  - `Metadata`：Read-only（会自动带上）
- **Expiration**：建议设一个较短的有效期

把生成的 `github_pat_xxxx` 填到 `/zx/` 的「连接设置」里，点「连接并验证」。

> 凭证只保存在你自己浏览器的 `localStorage`，不会上传到任何第三方服务器（请求直接发往 `api.github.com`）。
> 建议：只用自己信任的电脑、给 token 设最短有效期、不要勾选无关仓库和无关权限。

### 2. 能做什么

| 面板 | 功能 |
| --- | --- |
| 写文章 | 标题 / slug / 时间 / 标签 / 摘要 + Markdown 正文，实时预览，一键提交 |
| 文章管理 | 列出 `content/posts/` 全部文章，可载入编辑（覆盖更新）、查看、删除 |
| 背景设置 | 上传图片（自动压缩到 2400px）、调整顺序、单张/轮播、间隔、遮罩、模糊 |

提交后由 GitHub Actions 自动重建并部署，通常 1 分钟左右生效（GitHub Pages 有 CDN 缓存）。
如果给了 `Actions: Read` 权限，面板上会实时显示构建状态；没给的话只会提示「已提交」。

### 3. 为什么阅读模式看不到作者入口

`/zx/` 页面没有从任何阅读页面链接过去，并且带了 `noindex`，只能靠知道 URL 访问。
真正的写权限在 PAT 手上——**没有 PAT 的人进了 `/zx/` 也只能看到一个空表单**。

---

## 七、背景与轮播

- 在 `/zx/` → 「背景设置」上传图片，图片会提交到 `assets/bg/`。
- 想用轮播：把「展示方式」切到 **轮播**，设置「轮播间隔（秒）」，点「保存背景设置」。
- 想调整可读性：调「遮罩浓度」（0～0.9）和「背景模糊」（0～20px）。
- 列表里的「前移 / 后移」决定轮播顺序；「删除」会同时删掉仓库里的图片文件。
- 保存后会立即在当前页面预览效果（不等构建）；对其他访客在构建完成后生效。
- 背景配置写在 `config/site.json` 的 `background` 里，构建时会内联进每个页面，不用额外请求。

---

## 八、常见问题

**Q：推送后 Pages 还是旧内容？**
GitHub Pages 有 CDN 缓存，通常 1～2 分钟；如果超过 5 分钟没变，去仓库 Actions 页面确认构建是否成功。

**Q：作者模式提示 403 / 404？**
403 多为 PAT 权限不足（要 `Contents: Read and write`，且仓库要选对）；404 多为仓库名/分支写错，或 token 没有勾选这个仓库。

**Q：构建失败怎么看？**
仓库 Actions 页面点进失败的 run 看日志，一般是某篇 `.md` 的 Front Matter 写错了（比如 `date` 格式不可解析）。

**Q：文章 URL 可以是中文吗？**
可以，但建议用英文短链（作者模式的 slug 只允许字母数字 `-_.`）。本地文件用中文文件名也能构建，链接会被正确编码。

**Q：正文里的图片显示不出来 / 是裂图？**
作者模式「正文图片」面板会把正文里的图片分好类：`本地` 说明是相对路径、仓库里没有这张图，
点「选择文件」把对应的本地图片传上去即可（会自动改写链接）；`外链` 是第三方 URL，能显示但建议转存到仓库。

**Q：远程图片转存失败？**
浏览器 `fetch` 受对方站点 CORS 限制，报错属正常现象；不转存也能正常显示，只是依赖对方图床。
可以先把图片下载到本地再用「上传图片」插入。

**Q：能不能完全不用网页、只用 git 提交？**
可以，作者模式只是方便，所有改动本质上都是仓库里的文件：
文章 `content/posts/*.md`、背景 `assets/bg/*` + `config/site.json`。

---

## 九、License

个人使用随意。示例文章内容归各自作者所有。
