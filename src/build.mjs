#!/usr/bin/env node
/**
 * 静态站点构建脚本（零依赖）
 * 输入：config/site.json + content/posts/*.md + src/static/* + assets/*
 * 输出：dist/
 *
 * 用法：
 *   node src/build.mjs          构建
 *   node src/build.mjs --serve  构建后启动本地预览 http://localhost:4173
 */
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

import { parseFrontMatter, normalizeDate } from './lib/frontmatter.mjs';
import { renderMarkdown, escapeHtml, estimateReadingTime } from './lib/markdown.mjs';
import { shell, indexContent, postContent, notFoundContent, authorContent } from './lib/templates.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ARGS = process.argv.slice(2);

main().catch((err) => {
  console.error('[build] 失败:', err);
  process.exit(1);
});

async function main() {
  await build();
  if (ARGS.includes('--serve')) startServer();
}

/* ------------------------------- 构建主流程 ------------------------------- */

async function build() {
  const started = Date.now();
  const site = JSON.parse(await fs.readFile(path.join(ROOT, 'config/site.json'), 'utf8'));
  const authorPath = (site.authorPath || 'zx').replace(/^\/+|\/+$/g, '');

  await fs.rm(DIST, { recursive: true, force: true });
  await fs.mkdir(DIST, { recursive: true });

  const posts = await loadPosts();

  // 1) 静态资源
  await copyDir(path.join(ROOT, 'src/static'), DIST);
  await copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));
  // 作者模式的预览复用同一套 Markdown / Front Matter 解析器
  await copyFile(path.join(ROOT, 'src/lib/markdown.mjs'), path.join(DIST, 'js/markdown.js'));
  await copyFile(path.join(ROOT, 'src/lib/frontmatter.mjs'), path.join(DIST, 'js/frontmatter.js'));
  await fs.writeFile(path.join(DIST, '.nojekyll'), '');

  // 2) 首页
  const tags = collectTags(posts);
  await write(
    'index.html',
    shell({
      site,
      base: '',
      title: '',
      description: site.description,
      content: indexContent({ site, base: '', posts, tags }),
      scripts: '<script src="js/app.js" defer></script>',
      bodyClass: 'is-index',
    })
  );

  // 3) 文章页
  for (let i = 0; i < posts.length; i += 1) {
    const post = posts[i];
    // posts 按时间倒序：i-1 是更新的一篇（下一篇），i+1 是更旧的一篇（上一篇）
    const newer = posts[i - 1] || null;
    const older = posts[i + 1] || null;
    const html = shell({
      site,
      base: '../',
      title: post.title,
      description: post.summary || site.description,
      content: postContent({ site, base: '../', post, prev: older, next: newer }),
      scripts: '<script src="../js/app.js" defer></script>',
      bodyClass: 'is-post',
    });
    await write(`posts/${post.slug}.html`, html);
  }

  // 4) 作者模式（/zx/）
  await write(
    `${authorPath}/index.html`,
    shell({
      site,
      base: '../',
      title: '作者模式',
      description: 'author mode',
      content: authorContent(),
      head: '<link rel="stylesheet" href="../css/author.css">',
      scripts: '<script src="../js/app.js" defer></script>\n<script type="module" src="../js/author.js"></script>',
      noindex: true,
      nav: false,
      bodyClass: 'is-author',
    })
  );

  // 5) 404
  await write(
    '404.html',
    shell({
      site,
      base: '',
      title: '404',
      content: notFoundContent(),
      scripts: '<script src="js/app.js" defer></script>',
      bodyClass: 'is-404',
    })
  );

  // 6) 数据文件（作者模式 / 外部工具读取）
  const sitePublic = {
    title: site.title,
    subtitle: site.subtitle || '',
    description: site.description || '',
    author: site.author || '',
    authorPath,
    repo: site.repo || { owner: '', name: '', branch: 'main' },
    background: site.background || { mode: 'single', interval: 10, overlay: 0.55, blur: 0, images: [] },
  };
  await write('data/site.json', JSON.stringify(sitePublic, null, 2));
  await write(
    'data/posts.json',
    JSON.stringify(
      posts.map((p) => ({
        slug: p.slug,
        title: p.title,
        date: p.dateText,
        dateISO: p.dateISO,
        tags: p.tags,
        summary: p.summary,
        readingTime: p.readingTime,
        url: `posts/${encodeURIComponent(p.slug)}.html`,
      })),
      null,
      2
    )
  );
  await write(
    'data/build.json',
    JSON.stringify({ builtAt: new Date().toISOString(), posts: posts.length, node: process.version }, null, 2)
  );

  const ms = Date.now() - started;
  console.log(`[build] 完成：${posts.length} 篇文章，输出目录 ${path.relative(process.cwd(), DIST) || 'dist'}（${ms} ms）`);
  return posts;
}

/* --------------------------------- 取文章 --------------------------------- */

async function loadPosts() {
  const dir = path.join(ROOT, 'content/posts');
  if (!existsSync(dir)) return [];

  const files = (await fs.readdir(dir)).filter((f) => /\.(md|markdown)$/i.test(f));
  const posts = [];

  for (const file of files) {
    const raw = await fs.readFile(path.join(dir, file), 'utf8');
    const { data, body } = parseFrontMatter(raw);
    if (data.draft === true || data.draft === 'true') continue;

    const fallbackSlug = file.replace(/\.(md|markdown)$/i, '');
    const slug = sanitizeSlug(data.slug || fallbackSlug) || `post-${posts.length + 1}`;
    const date = normalizeDate(data.date);
    const tags = Array.isArray(data.tags)
      ? data.tags.map((t) => String(t).trim()).filter(Boolean)
      : data.tags
        ? String(data.tags)
            .split(/[,，]/)
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

    const html = renderMarkdown(body);

    posts.push({
      slug,
      title: String(data.title || fallbackSlug),
      dateISO: date.iso,
      dateText: date.text,
      dateTime: date.time,
      tags,
      summary: String(data.summary || ''),
      html,
      readingTime: estimateReadingTime(body),
    });
  }

  posts.sort((a, b) => b.dateTime - a.dateTime || a.title.localeCompare(b.title));
  return posts;
}

function sanitizeSlug(input) {
  return String(input)
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5._-]/g, '')
    .replace(/-{2,}/g, '-');
}

function collectTags(posts) {
  const count = new Map();
  for (const p of posts) for (const t of p.tags) count.set(t, (count.get(t) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

/* --------------------------------- 工具 --------------------------------- */

async function write(relPath, content) {
  const full = path.join(DIST, relPath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content, 'utf8');
}

async function copyFile(from, to) {
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(from, to);
}

async function copyDir(from, to) {
  if (!existsSync(from)) return;
  await fs.mkdir(to, { recursive: true });
  const entries = await fs.readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDir(src, dest);
    else if (entry.isFile()) await copyFile(src, dest);
  }
}

/* ------------------------------ 本地预览服务器 ------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function startServer() {
  const port = Number(process.env.PORT || 4173);
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      let filePath = path.join(DIST, urlPath);
      if (!filePath.startsWith(DIST)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      let stat = await fs.stat(filePath).catch(() => null);
      if (stat && stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
        stat = await fs.stat(filePath).catch(() => null);
      }
      if (!stat) {
        const body = await fs.readFile(path.join(DIST, '404.html')).catch(() => '404');
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
        return;
      }
      const buf = await fs.readFile(filePath);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
      res.end(buf);
    } catch (err) {
      res.writeHead(500).end(String(err));
    }
  });
  server.listen(port, () => {
    console.log(`[serve] 本地预览：http://localhost:${port}/`);
    console.log(`[serve] 作者模式：http://localhost:${port}/${siteAuthorPath()}/`);
    console.log('[serve] Ctrl+C 退出');
  });
}

function siteAuthorPath() {
  try {
    const raw = JSON.parse(readFileSync(path.join(ROOT, 'config/site.json'), 'utf8')).authorPath || 'zx';
    return raw.replace(/^\/+|\/+$/g, '');
  } catch {
    return 'zx';
  }
}

// 让 escapeHtml 在模板里可用（避免未使用告警）
void escapeHtml;
