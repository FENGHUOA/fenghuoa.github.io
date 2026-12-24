/** 页面模板（字符串拼接，零依赖） */
import { escapeHtml as esc } from './markdown.mjs';

export function shell({
  site,
  base,
  title,
  description,
  content,
  bodyClass = '',
  head = '',
  scripts = '',
  noindex = false,
  nav = true,
}) {
  const home = base || './';
  const fullTitle = title ? `${title} · ${site.title}` : site.title;
  const siteJson = JSON.stringify(site).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || site.description || '')}">
<meta name="author" content="${esc(site.author || '')}">
<meta name="robots" content="${noindex ? 'noindex, nofollow' : 'index, follow'}">
<meta name="color-scheme" content="dark">
<link rel="icon" type="image/svg+xml" href="${base}assets/favicon.svg">
<link rel="stylesheet" href="${base}css/style.css">
${head}
<script>window.__BASE__=${JSON.stringify(base)};window.__SITE__=${siteJson};</script>
</head>
<body class="${esc(bodyClass)}">
<div class="bg-root" id="bg-root" aria-hidden="true"></div>
<div class="bg-veil" aria-hidden="true"></div>
${
  nav
    ? `<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="${home}"><span class="brand-dot"></span><span>${esc(site.title)}</span></a>
    <nav class="site-nav"><a href="${home}">文章</a></nav>
  </div>
</header>`
    : ''
}
${content}
<footer class="site-footer">
  <p>© ${new Date().getFullYear()} ${esc(site.author || site.title)} · ${esc(site.footer || 'Just writing.')}</p>
</footer>
${scripts}
</body>
</html>
`;
}

export function indexContent({ site, base, posts, tags }) {
  const cards = posts
    .map(
      (p) => `<article class="post-card" data-tags="${esc(p.tags.join(','))}" data-search="${esc(
        `${p.title} ${p.summary} ${p.tags.join(' ')}`.toLowerCase()
      )}">
  <a class="post-card-link" href="${base}posts/${encodeURIComponent(p.slug)}.html">
    <div class="post-card-meta">
      <time datetime="${esc(p.dateISO)}">${esc(p.dateText || '未标注日期')}</time><span class="dot">·</span><span>${p.readingTime} 分钟阅读</span>
    </div>
    <h2 class="post-card-title">${esc(p.title)}</h2>
    ${p.summary ? `<p class="post-card-summary">${esc(p.summary)}</p>` : ''}
    ${
      p.tags.length
        ? `<div class="post-card-tags">${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>`
        : ''
    }
  </a>
</article>`
    )
    .join('\n');

  return `<main class="page page-index">
  <section class="hero">
    <p class="hero-kicker">${esc(site.kicker || 'PERSONAL BLOG')}</p>
    <h1 class="hero-title">${esc(site.title)}</h1>
    <p class="hero-sub">${esc(site.description || '')}</p>
    <div class="hero-meta"><span>${posts.length} 篇文章</span><span class="dot">·</span><span>${tags.length} 个标签</span></div>
  </section>

  <section class="toolbar">
    <div class="search-box">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M10 4a6 6 0 1 0 3.5 10.9l4.3 4.3 1.4-1.4-4.3-4.3A6 6 0 0 0 10 4Zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z"/></svg>
      <input id="search" type="search" placeholder="搜索标题、摘要或标签…" autocomplete="off" aria-label="搜索文章">
    </div>
    <div class="tag-filter" id="tag-filter">
      <button class="chip is-active" data-tag="" type="button">全部</button>
      ${tags.map((t) => `<button class="chip" data-tag="${esc(t)}" type="button">#${esc(t)}</button>`).join('')}
    </div>
  </section>

  <section class="post-list" id="post-list">
    ${cards || '<p class="hint">还没有文章。</p>'}
  </section>
  <p class="empty" id="empty-hint" hidden>没有匹配的文章，换个关键词试试。</p>
</main>`;
}

export function postContent({ site, base, post, prev, next }) {
  const navBlock =
    prev || next
      ? `<nav class="post-nav">
  ${
    prev
      ? `<a class="post-nav-item" href="${encodeURIComponent(prev.slug)}.html"><span class="post-nav-label">← 上一篇</span><span class="post-nav-title">${esc(prev.title)}</span></a>`
      : '<span></span>'
  }
  ${
    next
      ? `<a class="post-nav-item is-right" href="${encodeURIComponent(next.slug)}.html"><span class="post-nav-label">下一篇 →</span><span class="post-nav-title">${esc(next.title)}</span></a>`
      : '<span></span>'
  }
</nav>`
      : '';

  return `<div class="progress-bar" id="progress-bar"></div>
<main class="page page-post">
  <article class="article">
    <a class="back-link" href="${base || './'}">← 返回文章列表</a>
    <header class="article-head">
      <h1 class="article-title">${esc(post.title)}</h1>
      <div class="article-meta">
        <time datetime="${esc(post.dateISO)}">${esc(post.dateText || '')}</time>
        <span class="dot">·</span><span>${post.readingTime} 分钟阅读</span>
        ${
          post.tags.length
            ? `<span class="dot">·</span><span class="article-tags">${post.tags
                .map((t) => `<span class="tag">#${esc(t)}</span>`)
                .join('')}</span>`
            : ''
        }
      </div>
    </header>
    <div class="prose">${post.html}</div>
  </article>
  ${navBlock}
</main>`;
}

export function notFoundContent() {
  return `<main class="page page-404">
  <p class="kicker">404</p>
  <h1>页面走丢了</h1>
  <p class="hint">你要找的内容不存在，可能已被移动或删除。</p>
  <a class="btn btn-primary" href="../">回到首页</a>
</main>`;
}

/* ------------------------------ 作者模式页面 ------------------------------ */

export function authorContent() {
  return `<main class="zx">
  <header class="zx-top">
    <div class="zx-top-left">
      <span class="zx-badge">作者模式</span>
      <h1 class="zx-title">内容管理</h1>
    </div>
    <div class="zx-top-right">
      <span id="conn-pill" class="pill pill-off">未连接</span>
      <button id="btn-settings" class="btn btn-ghost btn-sm" type="button">连接设置</button>
    </div>
  </header>

  <details class="card zx-settings" id="settings-card">
    <summary>连接设置</summary>
    <p class="hint">需要 GitHub <b>fine-grained PAT</b>，仓库只选这一个仓库，权限勾选 <b>Contents: Read and write</b>（可选 Actions: Read，用于查看构建进度）。凭证只保存在本机浏览器 localStorage。</p>
    <div class="grid-2">
      <label class="field"><span>仓库所有者</span><input id="in-owner" placeholder="your-name" autocomplete="off"></label>
      <label class="field"><span>仓库名</span><input id="in-repo" placeholder="my-blog" autocomplete="off"></label>
      <label class="field"><span>分支</span><input id="in-branch" placeholder="main" autocomplete="off"></label>
      <label class="field"><span>Fine-grained PAT</span><input id="in-token" type="password" placeholder="github_pat_..." autocomplete="off" spellcheck="false"></label>
    </div>
    <div class="row">
      <button id="btn-connect" class="btn btn-primary" type="button">连接并验证</button>
      <button id="btn-save-conn" class="btn" type="button">仅保存</button>
      <button id="btn-clear-conn" class="btn btn-danger-ghost" type="button">清除凭证</button>
      <span id="conn-msg" class="msg"></span>
    </div>
  </details>

  <nav class="tabs" id="tabs">
    <button class="tab is-active" data-tab="write" type="button">写文章</button>
    <button class="tab" data-tab="manage" type="button">文章管理</button>
    <button class="tab" data-tab="background" type="button">背景设置</button>
  </nav>

  <section class="tab-panel is-active" data-panel="write">
    <div class="card">
      <div class="grid-2">
        <label class="field"><span>标题</span><input id="post-title" placeholder="文章标题"></label>
        <label class="field"><span>slug（URL 短链，字母数字连字符）</span><input id="post-slug" placeholder="my-first-post" spellcheck="false"></label>
        <label class="field"><span>发布时间</span><input id="post-date" type="datetime-local"></label>
        <label class="field"><span>标签（逗号分隔）</span><input id="post-tags" placeholder="技术, 随笔"></label>
        <label class="field field-wide"><span>摘要（可选，列表页展示）</span><input id="post-summary" placeholder="一句话说明这篇文章讲什么"></label>
      </div>

      <div class="editor-wrap">
        <div class="editor-head">
          <span>正文 Markdown</span>
          <div class="editor-tools">
            <label class="btn btn-sm file-btn">导入本地 .md<input id="md-file" type="file" accept=".md,.markdown,.txt" hidden></label>
            <label class="btn btn-sm file-btn">上传图片<input id="md-image-file" type="file" accept="image/*" multiple hidden></label>
            <button id="btn-preview" class="btn btn-sm" type="button">隐藏预览</button>
            <button id="btn-clear" class="btn btn-sm" type="button">清空</button>
          </div>
        </div>

        <div class="md-toolbar" id="md-toolbar">
          <button class="btn btn-sm md-btn" data-md="bold" type="button" title="加粗">B</button>
          <button class="btn btn-sm md-btn" data-md="italic" type="button" title="斜体">I</button>
          <button class="btn btn-sm md-btn" data-md="h2" type="button" title="二级标题">H2</button>
          <button class="btn btn-sm md-btn" data-md="h3" type="button" title="三级标题">H3</button>
          <button class="btn btn-sm md-btn" data-md="quote" type="button">引用</button>
          <button class="btn btn-sm md-btn" data-md="code" type="button">行内代码</button>
          <button class="btn btn-sm md-btn" data-md="codeblock" type="button">代码块</button>
          <button class="btn btn-sm md-btn" data-md="ul" type="button">无序列表</button>
          <button class="btn btn-sm md-btn" data-md="ol" type="button">有序列表</button>
          <button class="btn btn-sm md-btn" data-md="link" type="button">链接</button>
          <button class="btn btn-sm md-btn" data-md="image" type="button">图片链接</button>
          <button class="btn btn-sm md-btn" data-md="table" type="button">表格</button>
          <button class="btn btn-sm md-btn" data-md="hr" type="button">分割线</button>
        </div>

        <div class="md-split" id="md-split">
          <textarea id="post-body" class="editor" spellcheck="false" placeholder="## 小标题&#10;&#10;开始写作……"></textarea>
          <div class="preview-wrap" id="preview-wrap">
            <div class="preview-head"><span>实时预览</span><span class="hint">边写边看，图片直接显示</span></div>
            <div class="prose" id="preview"></div>
          </div>
        </div>
        <p class="hint editor-hint">支持 GFM 常用语法；可以直接把图片<b>拖进编辑器</b>或 <b>Ctrl+V 粘贴截图</b>，会自动上传到 <code>assets/img/</code> 并插入图片链接。</p>

        <div class="img-tasks" id="img-tasks" hidden>
          <div class="editor-head">
            <span>正文图片</span>
            <span class="hint" id="img-tasks-summary"></span>
          </div>
          <div class="img-task-list" id="img-task-list"></div>
          <div class="row">
            <label class="btn btn-sm file-btn">选择本地图片文件<input id="img-task-files" type="file" accept="image/*" multiple hidden></label>
            <button id="btn-img-remote" class="btn btn-sm" type="button">转存远程图片</button>
            <span id="img-task-msg" class="msg"></span>
          </div>
        </div>
      </div>

      <div class="row">
        <button id="btn-publish" class="btn btn-primary" type="button">发布到 GitHub</button>
        <span id="publish-msg" class="msg"></span>
      </div>
      <pre id="log" class="log" hidden></pre>
    </div>
  </section>

  <section class="tab-panel" data-panel="manage">
    <div class="card">
      <div class="row row-between">
        <h2 class="card-title">已有文章</h2>
        <button id="btn-refresh-posts" class="btn btn-sm" type="button">刷新列表</button>
      </div>
      <p class="hint">列表直接读取仓库 <code>content/posts/</code>。编辑会载入到「写文章」面板，删除会直接删除仓库文件。</p>
      <div id="post-manage-list" class="manage-list"><p class="hint">连接后加载…</p></div>
    </div>
  </section>

  <section class="tab-panel" data-panel="background">
    <div class="card">
      <h2 class="card-title">页面背景</h2>
      <p class="hint">上传的图片提交到仓库 <code>assets/bg/</code>，并写入 <code>config/site.json</code>，重新构建后对所有访客生效。</p>

      <div class="row">
        <label class="btn btn-sm file-btn">选择图片<input id="bg-files" type="file" accept="image/*" multiple hidden></label>
        <label class="check"><input id="bg-compress" type="checkbox" checked><span>自动压缩（最长边 2400px）</span></label>
        <span id="bg-upload-msg" class="msg"></span>
      </div>

      <div id="bg-list" class="bg-list"></div>

      <div class="grid-2">
        <label class="field"><span>展示方式</span>
          <select id="bg-mode">
            <option value="single">单张（只用第一张）</option>
            <option value="carousel">轮播（自动切换）</option>
          </select>
        </label>
        <label class="field"><span>轮播间隔（秒）</span><input id="bg-interval" type="number" min="3" max="600" step="1"></label>
        <label class="field"><span>遮罩浓度 <b id="bg-overlay-val">0.55</b></span><input id="bg-overlay" type="range" min="0" max="0.9" step="0.05"></label>
        <label class="field"><span>背景模糊 <b id="bg-blur-val">0</b> px</span><input id="bg-blur" type="range" min="0" max="20" step="1"></label>
      </div>

      <div class="row">
        <button id="btn-save-bg" class="btn btn-primary" type="button">保存背景设置</button>
        <span id="bg-save-msg" class="msg"></span>
      </div>
    </div>
  </section>
</main>`;
}
