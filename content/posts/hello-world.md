---
title: "你好，世界"
date: 2026-01-01 10:00
tags: [随笔]
summary: "第一篇示例文章：博客怎么用、怎么发布新文章、作者模式在哪。"
---

欢迎来到你的静态博客。这个站点是**纯静态**的：没有后端、没有数据库、没有 SPA 路由，只有一堆构建好的 HTML 文件，托管在 GitHub Pages 上。

## 怎么发布新文章

有两种方式，任选其一：

1. **作者模式**：访问 `/zx/`，填好 GitHub fine-grained PAT，在网页里写完点「发布到 GitHub」。
2. **本地写 Markdown**：在仓库的 `content/posts/` 目录下新建一个 `.md` 文件，提交推送到 `main` 分支。

两种方式都会触发 GitHub Actions 自动重新构建并部署，通常 1 分钟左右生效。

## 文章文件长什么样

```markdown
---
title: "文章标题"
date: 2026-01-01 10:00
tags: [技术, 随笔]
summary: "列表页展示的一句话摘要"
---

这里是正文，用 Markdown 写。
```

> Front Matter 里只有 `title` 和 `date` 是必需的，其余都可以省略。

## 小提示

- 想加图片：把图片文件放到 `assets/img/`，正文里写 `![说明](../assets/img/xxx.png)`。
- 想改站点标题、作者名：编辑 `config/site.json`。
- 想做背景轮播：进作者模式的「背景设置」，上传多张图片并切换到「轮播」即可。

祝写作愉快。
