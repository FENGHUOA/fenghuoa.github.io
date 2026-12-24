/* ==========================================================================
   作者模式（/zx/）脚本
   - 通过 fine-grained PAT 直接调用 GitHub Contents API 提交 Markdown / 配置
   - 提交后由 GitHub Actions 自动重建并部署到 GitHub Pages
   ========================================================================== */

import { GitHubRepo, toBase64 } from './github.js';
import { renderMarkdown } from './markdown.js';
import { parseFrontMatter, stringifyFrontMatter } from './frontmatter.js';

const SITE = window.__SITE__ || {};
const BASE = window.__BASE__ || '';
const STORE_KEY = 'ideablog.author.conn';
const POSTS_DIR = 'content/posts';
const CONFIG_PATH = 'config/site.json';

const $ = (id) => document.getElementById(id);

let lastAutoSlug = ''; // slug 最近一次由标题自动生成的值

const state = {
  token: '',
  owner: (SITE.repo && SITE.repo.owner) || '',
  repo: (SITE.repo && SITE.repo.name) || '',
  branch: (SITE.repo && SITE.repo.branch) || 'main',
  client: null,
  connected: false,
  posts: [],
  editingSlug: null,
  background: Object.assign(
    { mode: 'single', interval: 10, overlay: 0.55, blur: 0, images: [] },
    SITE.background || {}
  ),
  configSha: null,
  imageRefs: [],
  pickIndex: null,
};

/* --------------------------------- 小工具 --------------------------------- */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function setMsg(el, text, kind) {
  if (!el) return;
  el.textContent = text || '';
  el.className = 'msg' + (kind ? ' is-' + kind : '');
}

function setPill(text, kind) {
  const pill = $('conn-pill');
  if (!pill) return;
  pill.textContent = text;
  pill.className = 'pill ' + (kind === 'on' ? 'pill-on' : kind === 'busy' ? 'pill-busy' : 'pill-off');
}

function logLine(text) {
  const el = $('log');
  if (!el) return;
  el.hidden = false;
  const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  el.textContent += `[${time}] ${text}\n`;
  el.scrollTop = el.scrollHeight;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function localDateInputValue() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function ensureConnected() {
  if (!state.client || !state.connected) {
    setMsg($('conn-msg'), '请先在「连接设置」中填写 PAT 并点击「连接并验证」。', 'err');
    const card = $('settings-card');
    if (card) card.open = true;
    return false;
  }
  return true;
}

/* --------------------------------- 连接设置 --------------------------------- */

function loadStoredConn() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.owner) state.owner = saved.owner;
    if (saved.repo) state.repo = saved.repo;
    if (saved.branch) state.branch = saved.branch;
    if (saved.token) state.token = saved.token;
  } catch (err) {
    /* ignore */
  }
}

function persistConn() {
  try {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ owner: state.owner, repo: state.repo, branch: state.branch, token: state.token })
    );
  } catch (err) {
    /* ignore */
  }
}

function fillConnInputs() {
  $('in-owner').value = state.owner;
  $('in-repo').value = state.repo;
  $('in-branch').value = state.branch;
  $('in-token').value = state.token;
}

function readConnInputs() {
  state.owner = $('in-owner').value.trim();
  state.repo = $('in-repo').value.trim();
  state.branch = $('in-branch').value.trim() || 'main';
  state.token = $('in-token').value.trim();
}

async function connect() {
  readConnInputs();
  persistConn();

  if (!state.owner || !state.repo) {
    setMsg($('conn-msg'), '请填写仓库所有者和仓库名。', 'err');
    return;
  }
  if (!state.token) {
    setMsg($('conn-msg'), '请填写 fine-grained PAT。', 'err');
    return;
  }

  setMsg($('conn-msg'), '正在验证…', 'busy');
  setPill('连接中…', 'busy');

  try {
    const client = new GitHubRepo({
      token: state.token,
      owner: state.owner,
      repo: state.repo,
      branch: state.branch,
    });
    const info = await client.getRepoInfo();
    state.client = client;
    state.connected = true;

    const privateTip = info.private ? '（私有仓库：GitHub Pages 需要 Pro 才能发布）' : '';
    setPill(`已连接 ${info.full_name}@${state.branch}`, 'on');
    setMsg($('conn-msg'), `连接成功：${info.full_name}，默认分支 ${info.default_branch}${privateTip}`, 'ok');

    await Promise.all([loadPosts(), loadBackgroundConfig()]);
  } catch (err) {
    state.connected = false;
    state.client = null;
    setPill('未连接', 'off');
    setMsg($('conn-msg'), `连接失败：${err.message}`, 'err');
  }
}

/* --------------------------------- 文章列表 --------------------------------- */

async function loadPosts() {
  const listEl = $('post-manage-list');
  if (listEl) listEl.innerHTML = '<p class="hint">加载中…</p>';

  try {
    const files = await state.client.listDir(POSTS_DIR);
    const mdFiles = files.filter((f) => f.type === 'file' && /\.(md|markdown)$/i.test(f.name));

    const items = await Promise.all(
      mdFiles.map(async (f) => {
        try {
          const file = await state.client.getFileText(f.path);
          const parsed = parseFrontMatter(file.text);
          return {
            path: f.path,
            slug: f.name.replace(/\.(md|markdown)$/i, ''),
            title: String(parsed.data.title || f.name),
            date: String(parsed.data.date || ''),
            tags: Array.isArray(parsed.data.tags) ? parsed.data.tags : [],
            sha: file.sha,
            raw: file.text,
          };
        } catch (err) {
          return { path: f.path, slug: f.name, title: f.name, date: '', tags: [], sha: f.sha, raw: '', error: err.message };
        }
      })
    );

    items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    state.posts = items;
    renderPostList();
  } catch (err) {
    if (listEl) listEl.innerHTML = `<p class="hint">加载失败：${escapeHtml(err.message)}</p>`;
  }
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderPostList() {
  const listEl = $('post-manage-list');
  if (!listEl) return;

  if (!state.posts.length) {
    listEl.innerHTML = '<p class="hint">还没有文章，去「写文章」发布第一篇吧。</p>';
    return;
  }

  listEl.innerHTML = state.posts
    .map(
      (p) => `<div class="manage-item" data-slug="${escapeHtml(p.slug)}">
  <div class="manage-item-main">
    <div class="manage-item-title">${escapeHtml(p.title)}</div>
    <div class="manage-item-meta">${escapeHtml(p.date || '未标注日期')} · ${escapeHtml(p.slug)}${
        p.tags && p.tags.length ? ' · #' + escapeHtml(p.tags.join(' #')) : ''
      }</div>
  </div>
  <div class="manage-item-actions">
    <button class="btn btn-sm" data-act="edit" type="button">编辑</button>
    <button class="btn btn-sm" data-act="view" type="button">查看</button>
    <button class="btn btn-sm btn-danger-ghost" data-act="delete" type="button">删除</button>
  </div>
</div>`
    )
    .join('');

  listEl.onclick = async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const item = btn.closest('.manage-item');
    const slug = item && item.getAttribute('data-slug');
    const post = state.posts.find((p) => p.slug === slug);
    if (!post) return;

    const act = btn.getAttribute('data-act');

    if (act === 'edit') {
      loadPostToEditor(post);
    } else if (act === 'view') {
      window.open(`${BASE}posts/${encodeURIComponent(post.slug)}.html`, '_blank');
    } else if (act === 'delete') {
      if (!confirm(`确认删除文章「${post.title}」？该操作会直接删除仓库中的 ${post.path}，无法在页面内撤销。`)) return;
      btn.disabled = true;
      btn.textContent = '删除中…';
      try {
        await state.client.deleteFile(post.path, `post: delete ${post.slug}`);
        await loadPosts();
        setMsg($('publish-msg'), `已删除 ${post.slug}，等待 Actions 重新构建。`, 'ok');
      } catch (err) {
        alert('删除失败：' + err.message);
        btn.disabled = false;
        btn.textContent = '删除';
      }
    }
  };
}

function loadPostToEditor(post) {
  const parsed = parseFrontMatter(post.raw || '');
  $('post-title').value = parsed.data.title || post.title || '';
  $('post-slug').value = post.slug;
  $('post-date').value = toDateInput(parsed.data.date) || localDateInputValue();
  $('post-tags').value = Array.isArray(parsed.data.tags) ? parsed.data.tags.join(', ') : String(parsed.data.tags || '');
  $('post-summary').value = parsed.data.summary || '';
  $('post-body').value = parsed.body || '';
  state.editingSlug = post.slug;
  lastAutoSlug = '';
  switchTab('write');
  refreshImageTasks();
  renderPreviewNow();
  setMsg($('publish-msg'), `已载入「${post.title}」，修改后点击「发布到 GitHub」即可覆盖更新。`, 'busy');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toDateInput(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* --------------------------------- 发布文章 --------------------------------- */

function guessSlug(title) {
  const ascii = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii) return ascii.slice(0, 60);
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `post-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function buildPostMarkdown() {
  const title = $('post-title').value.trim();
  const slug = $('post-slug').value.trim();
  const dateInput = $('post-date').value;
  const tags = $('post-tags')
    .value.split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean);
  const summary = $('post-summary').value.trim();
  const body = $('post-body').value;

  return {
    title,
    slug,
    tags,
    summary,
    body,
    frontMatter: {
      title,
      date: dateInput ? dateInput.replace('T', ' ') : stamp(),
      tags,
      summary,
      draft: false,
    },
  };
}

async function publishPost() {
  if (!ensureConnected()) return;
  const data = buildPostMarkdown();

  if (!data.title) {
    setMsg($('publish-msg'), '请填写标题。', 'err');
    return;
  }
  if (!data.slug) {
    data.slug = guessSlug(data.title);
    $('post-slug').value = data.slug;
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(data.slug)) {
    setMsg($('publish-msg'), 'slug 只能包含字母、数字、连字符、下划线和点，且以字母数字开头。', 'err');
    return;
  }
  if (!data.body.trim()) {
    setMsg($('publish-msg'), '正文不能为空。', 'err');
    return;
  }

  const path = `${POSTS_DIR}/${data.slug}.md`;
  const content = stringifyFrontMatter(data.frontMatter, data.body);

  const btn = $('btn-publish');
  btn.disabled = true;
  setMsg($('publish-msg'), '正在提交到 GitHub…', 'busy');
  $('log').textContent = '';
  $('log').hidden = false;
  logLine(`准备写入 ${path}（${content.length} 字符）`);

  try {
    const existing = await state.client.getFileTextOrNull(path);
    if (existing) logLine('检测到同名文件，将执行覆盖更新。');

    const res = await state.client.putFile(path, {
      base64: toBase64(content),
      message: `${existing ? 'post: update' : 'post: publish'} ${data.slug}`,
      sha: existing ? existing.sha : undefined,
    });

    const commitSha = res && res.commit ? res.commit.sha : '';
    logLine(`提交成功：${res && res.commit ? res.commit.html_url : '(无返回)'}`);
    setMsg($('publish-msg'), '已提交，等待 GitHub Actions 构建…', 'busy');

    state.editingSlug = data.slug;
    await waitForDeploy(commitSha);
    await loadPosts();
  } catch (err) {
    setMsg($('publish-msg'), `发布失败：${err.message}`, 'err');
    logLine(`失败：${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

/** 轮询 Actions 运行状态（PAT 未授予 Actions: Read 权限时会优雅降级） */
async function waitForDeploy(commitSha) {
  if (!commitSha) {
    logLine('未拿到 commit sha，跳过构建状态查询。');
    return;
  }

  const deadline = Date.now() + 6 * 60 * 1000;
  let runFound = null;

  for (let i = 0; i < 40 && Date.now() < deadline; i += 1) {
    await sleep(6000);
    let run = null;
    try {
      run = await state.client.findWorkflowRun(commitSha);
    } catch (err) {
      logLine(`无法查询 Actions 状态（${err.message}）。可能需要给 PAT 增加 Actions: Read 权限。稍后手动刷新站点即可。`);
      setMsg($('publish-msg'), '已提交。构建约需 1 分钟，稍后刷新首页查看。', 'ok');
      return;
    }

    if (!run) {
      logLine('构建任务尚未创建，继续等待…');
      continue;
    }
    if (run !== runFound) {
      runFound = run;
      logLine(`构建任务已创建：${run.html_url}`);
    }

    logLine(`构建状态：${run.status}${run.conclusion ? ' / ' + run.conclusion : ''}`);
    if (run.status === 'completed') {
      if (run.conclusion === 'success') {
        logLine('部署完成。GitHub Pages 有缓存，最长约 1 分钟生效。');
        setMsg($('publish-msg'), '发布成功，部署完成 ✓', 'ok');
      } else {
        logLine(`构建未成功（${run.conclusion}），请查看 Actions 日志：${run.html_url}`);
        setMsg($('publish-msg'), `构建未成功（${run.conclusion}），请查看 Actions 日志。`, 'err');
      }
      return;
    }
  }

  logLine('等待超时，请到仓库 Actions 页面查看构建进度。');
  setMsg($('publish-msg'), '已提交，构建仍在进行中，稍后刷新首页查看。', 'busy');
}

/* --------------------------------- 背景设置 --------------------------------- */

function normalizeBackground(bg) {
  const out = Object.assign({ mode: 'single', interval: 10, overlay: 0.55, blur: 0, images: [] }, bg || {});
  out.images = Array.isArray(out.images) ? out.images.slice() : [];
  out.interval = Number(out.interval) || 10;
  out.overlay = typeof out.overlay === 'number' ? out.overlay : 0.55;
  out.blur = Number(out.blur) || 0;
  out.mode = out.mode === 'carousel' ? 'carousel' : 'single';
  return out;
}

function syncBackgroundForm() {
  state.background = normalizeBackground({
    mode: $('bg-mode').value,
    interval: Number($('bg-interval').value) || 10,
    overlay: Number($('bg-overlay').value),
    blur: Number($('bg-blur').value) || 0,
    images: state.background.images,
  });
}

async function loadBackgroundConfig() {
  try {
    const file = await state.client.getFileTextOrNull(CONFIG_PATH);
    if (file) {
      state.configSha = file.sha;
      const cfg = JSON.parse(file.text);
      state.background = normalizeBackground(cfg.background);
    }
  } catch (err) {
    setMsg($('bg-save-msg'), `读取配置失败：${err.message}`, 'err');
  }
  renderBackgroundEditor();
}

function bgImageUrl(path) {
  return state.client ? state.client.rawUrl(path, true) : BASE + path;
}

function renderBackgroundEditor() {
  const listEl = $('bg-list');
  if (!listEl) return;

  if (!state.background.images.length) {
    listEl.innerHTML = '<div class="bg-empty">还没有背景图，先上传一张试试。</div>';
  } else {
    listEl.innerHTML = state.background.images
      .map(
        (path, i) => `<div class="bg-item" data-index="${i}">
  <span class="bg-item-idx">#${i + 1}</span>
  <img src="${escapeHtml(bgImageUrl(path))}" alt="" loading="lazy" data-fallback="${escapeHtml(BASE + path)}">
  <div class="bg-item-actions">
    <button data-act="up" type="button">前移</button>
    <button data-act="down" type="button">后移</button>
    <button data-act="del" class="danger" type="button">删除</button>
  </div>
</div>`
      )
      .join('');
    Array.prototype.forEach.call(listEl.querySelectorAll('img[data-fallback]'), (img) => {
      img.addEventListener('error', function handler() {
        img.removeEventListener('error', handler);
        img.src = img.getAttribute('data-fallback');
      });
    });
  }

  $('bg-mode').value = state.background.mode;
  $('bg-interval').value = state.background.interval;
  $('bg-overlay').value = state.background.overlay;
  $('bg-blur').value = state.background.blur;
  $('bg-overlay-val').textContent = Number(state.background.overlay).toFixed(2);
  $('bg-blur-val').textContent = String(state.background.blur);
}

function bindBackgroundList() {
  const listEl = $('bg-list');
  if (!listEl) return;

  listEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const item = btn.closest('.bg-item');
    const index = Number(item.getAttribute('data-index'));
    const act = btn.getAttribute('data-act');
    if (!Number.isFinite(index)) return;

    syncBackgroundForm();
    const images = state.background.images;

    if (act === 'up' && index > 0) {
      [images[index - 1], images[index]] = [images[index], images[index - 1]];
      renderBackgroundEditor();
    } else if (act === 'down' && index < images.length - 1) {
      [images[index + 1], images[index]] = [images[index], images[index + 1]];
      renderBackgroundEditor();
    } else if (act === 'del') {
      const path = images[index];
      if (!path) return;
      if (!confirm(`从背景列表移除 ${path}？文件也会从仓库中删除。`)) return;
      images.splice(index, 1);
      renderBackgroundEditor();
      if (!ensureConnected()) return;
      try {
        if (path.indexOf('assets/bg/') === 0) {
          await state.client.deleteFile(path, `bg: delete ${path}`);
        }
        await saveBackgroundSettings(true);
        setMsg($('bg-save-msg'), '已移除并保存。', 'ok');
      } catch (err) {
        setMsg($('bg-save-msg'), `删除失败：${err.message}`, 'err');
      }
    }
  });
}

async function saveBackgroundSettings(silent) {
  if (!ensureConnected()) return false;

  const payload = {
    mode: $('bg-mode').value === 'carousel' ? 'carousel' : 'single',
    interval: Math.max(3, Number($('bg-interval').value) || 10),
    overlay: Number($('bg-overlay').value),
    blur: Number($('bg-blur').value) || 0,
    images: state.background.images.slice(),
  };

  try {
    const file = await state.client.getFileTextOrNull(CONFIG_PATH);
    if (!file) throw new Error('仓库里找不到 config/site.json');

    const cfg = JSON.parse(file.text);
    cfg.background = payload;

    await state.client.putFile(CONFIG_PATH, {
      base64: toBase64(JSON.stringify(cfg, null, 2) + '\n'),
      message: 'config: update background',
      sha: file.sha,
    });

    state.background = normalizeBackground(payload);
    state.configSha = null;

    if (!silent) {
      setMsg($('bg-save-msg'), '已提交，约 1 分钟后对所有访客生效（GitHub Pages 有缓存）。', 'ok');
    }
    applyBackgroundPreview(payload);
    return true;
  } catch (err) {
    setMsg($('bg-save-msg'), `保存失败：${err.message}`, 'err');
    return false;
  }
}

/** 在当前页面立即预览新背景（不等待构建） */
function applyBackgroundPreview(bg) {
  const root = $('bg-root');
  if (!root) return;
  root.innerHTML = '';
  const images = bg.images || [];
  if (!images.length) {
    document.body.classList.add('no-bg');
    return;
  }
  document.body.classList.remove('no-bg');
  document.documentElement.style.setProperty('--bg-overlay', String(bg.overlay));
  document.documentElement.style.setProperty('--bg-blur', (bg.blur || 0) + 'px');

  const layers = images.map((src, i) => {
    const el = document.createElement('div');
    el.className = 'bg-layer' + (i === 0 ? ' is-active' : '');
    el.style.backgroundImage = `url("${bgImageUrl(src)}")`;
    root.appendChild(el);
    return el;
  });

  if (bg.mode === 'carousel' && layers.length > 1) {
    let current = 0;
    const intervalMs = Math.max(3, Number(bg.interval) || 10) * 1000;
    clearInterval(applyBackgroundPreview._timer);
    applyBackgroundPreview._timer = setInterval(() => {
      layers[current].classList.remove('is-active');
      current = (current + 1) % layers.length;
      layers[current].classList.add('is-active');
    }, intervalMs);
  }
}

/* --------------------------------- 图片上传 --------------------------------- */

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
    reader.readAsDataURL(blob);
  });
}

function extOfName(name, mime) {
  const m = String(name || '').match(/\.([a-zA-Z0-9]+)$/);
  if (m) {
    const ext = m[1].toLowerCase();
    if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'].indexOf(ext) !== -1) return ext === 'jpeg' ? 'jpg' : ext;
  }
  if (/png/.test(mime || '')) return 'png';
  if (/webp/.test(mime || '')) return 'webp';
  if (/gif/.test(mime || '')) return 'gif';
  return 'jpg';
}

function safeFileName(name) {
  const base = String(name || 'image').replace(/\.[^.]+$/, '');
  const ascii = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return ascii || 'img';
}

/** 压缩到最长边 2400px 的 JPEG（更小体积，更适合做背景） */
async function prepareImage(file, compress) {
  const maxSide = 2400;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (err) {
    return { blob: file, ext: extOfName(file.name, file.type) };
  }

  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (!compress || (scale === 1 && file.size < 700 * 1024)) {
    return { blob: file, ext: extOfName(file.name, file.type) };
  }

  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  if (blob && blob.size < file.size) {
    return { blob, ext: 'jpg' };
  }
  return { blob: file, ext: extOfName(file.name, file.type) };
}

async function handleBackgroundUpload(fileList) {
  if (!ensureConnected()) return;
  const files = Array.prototype.slice.call(fileList || []).filter((f) => /^image\//.test(f.type));
  if (!files.length) {
    setMsg($('bg-upload-msg'), '请选择图片文件。', 'err');
    return;
  }

  syncBackgroundForm();
  const compress = $('bg-compress').checked;
  const msgEl = $('bg-upload-msg');
  let uploaded = 0;

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    setMsg(msgEl, `(${i + 1}/${files.length}) 正在处理 ${file.name}…`, 'busy');
    try {
      const prepared = await prepareImage(file, compress);
      const name = `${Date.now().toString(36)}-${safeFileName(file.name)}.${prepared.ext}`;
      const path = `assets/bg/${name}`;
      const b64 = await blobToBase64(prepared.blob);

      await state.client.putFile(path, {
        base64: b64,
        message: `bg: upload ${name}`,
      });

      state.background.images.push(path);
      uploaded += 1;
    } catch (err) {
      setMsg(msgEl, `上传 ${file.name} 失败：${err.message}`, 'err');
      renderBackgroundEditor();
      return;
    }
  }

  renderBackgroundEditor();
  const saved = await saveBackgroundSettings(true);
  setMsg(
    msgEl,
    saved ? `已上传 ${uploaded} 张并更新背景配置，约 1 分钟后生效。` : '图片已上传，但更新配置失败，请手动点击「保存背景设置」。',
    saved ? 'ok' : 'err'
  );
  $('bg-files').value = '';
}

/* --------------------------------- 正文图片 --------------------------------- */

const IMG_STATUS = new Map(); // url -> { state: 'busy' | 'err', note }

function classifyImageUrl(url) {
  if (/^data:/i.test(url)) return 'data';
  if (/^https?:\/\//i.test(url)) return 'remote';
  if (/(^|\/)assets\/img\//.test(url)) return 'repo';
  return 'local';
}

function scanImageRefs(body) {
  const re = /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g;
  const out = [];
  let m;
  while ((m = re.exec(String(body || '')))) {
    out.push({ alt: m[1], url: m[2], kind: classifyImageUrl(m[2]) });
  }
  return out;
}

function baseNameOf(path) {
  const parts = String(path || '').split(/[\\/]/);
  return parts[parts.length - 1] || '';
}

function refreshImageTasks() {
  const wrap = $('img-tasks');
  const list = $('img-task-list');
  const bodyEl = $('post-body');
  if (!wrap || !list || !bodyEl) return;

  const refs = scanImageRefs(bodyEl.value);
  state.imageRefs = refs;

  if (!refs.length) {
    wrap.hidden = true;
    list.innerHTML = '';
    return;
  }
  wrap.hidden = false;

  const count = { repo: 0, remote: 0, local: 0, data: 0 };
  refs.forEach((r) => {
    count[r.kind] = (count[r.kind] || 0) + 1;
  });
  $('img-tasks-summary').textContent = `${refs.length} 张 · 仓库内 ${count.repo} · 远程 ${count.remote} · 待上传 ${count.local}`;

  const KIND_LABEL = { repo: '仓库', remote: '外链', local: '本地', data: 'base64' };

  list.innerHTML = refs
    .map((r, i) => {
      const st = IMG_STATUS.get(r.url) || {};
      let status = '';
      let action = '';

      if (r.kind === 'repo') {
        status = '<span class="img-task-status is-ok">仓库内 ✓</span>';
      } else if (r.kind === 'data') {
        status = '<span class="img-task-status">内嵌 data URL</span>';
      } else if (r.kind === 'remote') {
        if (st.state === 'busy') status = '<span class="img-task-status is-busy">转存中…</span>';
        else if (st.state === 'err')
          status = `<span class="img-task-status is-err" title="${escapeHtml(st.note || '')}">转存失败</span>`;
        else status = '<span class="img-task-status">外链，可直接显示</span>';
        action = `<button class="btn btn-sm" data-act="transcode" data-index="${i}" type="button">转存到仓库</button>`;
      } else {
        if (st.state === 'busy') status = '<span class="img-task-status is-busy">上传中…</span>';
        else status = '<span class="img-task-status is-err">本地路径，发布后会裂图</span>';
        action = `<button class="btn btn-sm" data-act="pick" data-index="${i}" type="button">选择文件</button>`;
      }

      return `<div class="img-task">
  <span class="img-task-kind">${KIND_LABEL[r.kind] || r.kind}</span>
  <code class="img-task-url" title="${escapeHtml(r.url)}">${escapeHtml(r.url)}</code>
  ${status}
  ${action}
</div>`;
    })
    .join('');
}

function replaceImageUrl(oldUrl, newUrl) {
  const el = $('post-body');
  if (!el || !oldUrl) return;
  const escaped = String(oldUrl).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(!\\[[^\\]]*\\]\\()\\s*' + escaped, 'g');
  const next = el.value.replace(re, (m, pre) => pre + newUrl);
  if (next === el.value) return;
  el.value = next;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** 文章配图：最长边 1800px，超过 900KB 才压缩；PNG 保持 PNG（避免文字发虚） */
async function preparePostImage(file) {
  const MAX = 1800;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (err) {
    return { blob: file, ext: extOfName(file.name, file.type) };
  }
  const isPng = /png/i.test(file.type || '') || /\.png$/i.test(file.name || '');
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 900 * 1024) {
    return { blob: file, ext: extOfName(file.name, file.type) };
  }

  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);

  const type = isPng ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.88));
  if (blob && blob.size < file.size) return { blob, ext: isPng ? 'png' : 'jpg' };
  return { blob: file, ext: extOfName(file.name, file.type) };
}

/** 上传一批图片到 assets/img/，返回 [{ file, url, alt }]（一次 commit） */
async function uploadImageFiles(files) {
  ensureConnected();
  const prepared = [];

  for (let i = 0; i < files.length; i += 1) {
    const f = files[i];
    const p = await preparePostImage(f);
    const suffix = Math.random().toString(36).slice(2, 6);
    const name = `${Date.now().toString(36)}-${suffix}-${safeFileName(f.name || 'image')}.${p.ext}`;
    prepared.push({
      file: f,
      path: `assets/img/${name}`,
      base64: await blobToBase64(p.blob),
    });
  }

  try {
    await state.client.putFiles(
      prepared.map((x) => ({ path: x.path, base64: x.base64 })),
      `img: upload ${prepared.length} image(s)`
    );
  } catch (err) {
    // 批量提交失败（例如 Git Data API 不可用）→ 回退逐个提交
    for (const x of prepared) {
      await state.client.putFile(x.path, { base64: x.base64, message: `img: upload ${baseNameOf(x.path)}` });
    }
  }

  return prepared.map((x) => ({
    file: x.file,
    url: `../${x.path}`,
    alt: String(x.file.name || 'image').replace(/\.[^.]+$/, ''),
  }));
}

function insertAtCursor(text) {
  const el = $('post-body');
  if (!el) return;
  const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
  const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
  const before = el.value.slice(0, start);
  const after = el.value.slice(end);
  const lead = before && !/\n$/.test(before) ? '\n' : '';
  el.value = before + lead + text + after;
  const pos = before.length + lead.length + text.length;
  el.focus();
  el.setSelectionRange(pos, pos);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

async function handleImageUpload(fileList) {
  const files = Array.prototype.slice.call(fileList || []).filter((f) => /^image\//.test(f.type));
  if (!files.length) return;
  if (!ensureConnected()) return;

  setMsg($('publish-msg'), `正在上传 ${files.length} 张图片…`, 'busy');
  try {
    const entries = await uploadImageFiles(files);
    const md = entries.map((e) => `![${e.alt}](${e.url})`).join('\n');
    insertAtCursor('\n' + md + '\n');
    setMsg($('publish-msg'), `已上传 ${entries.length} 张图片到 assets/img/ 并插入正文。`, 'ok');
  } catch (err) {
    setMsg($('publish-msg'), `图片上传失败：${err.message}`, 'err');
  }
  refreshImageTasks();
  refreshPreviewIfOpen();
}

function fileNameFromUrl(url) {
  try {
    const u = new URL(url);
    const name = decodeURIComponent((u.pathname || '').split('/').pop() || '');
    return name || 'image.png';
  } catch (err) {
    return 'image.png';
  }
}

async function transcodeRemoteImage(url) {
  if (!ensureConnected()) return false;
  const bodyText = $('post-body').value;
  if (bodyText.indexOf(url) === -1) return false;

  IMG_STATUS.set(url, { state: 'busy' });
  refreshImageTasks();

  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (!/^image\//.test(blob.type || '')) throw new Error('返回内容不是图片');

    const file = new File([blob], fileNameFromUrl(url), { type: blob.type || 'image/png' });
    const entries = await uploadImageFiles([file]);
    replaceImageUrl(url, entries[0].url);
    IMG_STATUS.delete(url);
    return true;
  } catch (err) {
    IMG_STATUS.set(url, {
      state: 'err',
      note: `${err.message}（对方站点可能不允许跨域；保留外链也能正常显示）`,
    });
    return false;
  } finally {
    refreshImageTasks();
  }
}

async function handleTaskLocalFiles(fileList) {
  const files = Array.prototype.slice.call(fileList || []).filter((f) => /^image\//.test(f.type));
  if (!files.length) return;
  if (!ensureConnected()) return;

  const refs = state.imageRefs || [];
  const localRefs = refs.filter((r) => r.kind === 'local');
  if (!localRefs.length) {
    setMsg($('img-task-msg'), '正文里没有本地路径的图片。', 'err');
    return;
  }

  const pickedTarget =
    state.pickIndex != null && refs[state.pickIndex] && refs[state.pickIndex].kind === 'local'
      ? refs[state.pickIndex]
      : null;
  state.pickIndex = null;

  const pairs = [];
  const unmatched = [];
  const usedRefs = new Set();

  files.forEach((f, i) => {
    const base = baseNameOf(f.name).toLowerCase();
    let hit = localRefs.find((r) => !usedRefs.has(r) && baseNameOf(r.url).toLowerCase() === base);
    if (!hit && i === 0 && pickedTarget && !usedRefs.has(pickedTarget)) hit = pickedTarget;
    if (!hit && localRefs.length === 1 && !usedRefs.has(localRefs[0])) hit = localRefs[0];
    if (hit) {
      usedRefs.add(hit);
      pairs.push({ file: f, ref: hit });
    } else {
      unmatched.push(f.name);
    }
  });

  if (!pairs.length) {
    setMsg($('img-task-msg'), `没有匹配到正文里的图片名：${unmatched.join('、')}`, 'err');
    return;
  }

  setMsg($('img-task-msg'), `正在上传 ${pairs.length} 张…`, 'busy');
  try {
    const entries = await uploadImageFiles(pairs.map((p) => p.file));
    entries.forEach((e, i) => {
      replaceImageUrl(pairs[i].ref.url, e.url);
    });
    setMsg(
      $('img-task-msg'),
      `已上传 ${entries.length} 张并替换正文链接${unmatched.length ? `；未匹配：${unmatched.join('、')}` : ''}。`,
      'ok'
    );
  } catch (err) {
    setMsg($('img-task-msg'), `上传失败：${err.message}`, 'err');
  }
  refreshImageTasks();
}

/* --------------------------------- 预览渲染 --------------------------------- */

function renderPreviewNow() {
  const target = $('preview');
  const bodyEl = $('post-body');
  if (!target || !bodyEl) return;
  if (!bodyEl.value.trim()) {
    target.innerHTML = '<p class="preview-empty">左边输入 Markdown，这里会实时渲染，图片也会直接显示。</p>';
    return;
  }
  target.innerHTML = renderMarkdown(bodyEl.value);

  // 预览里的仓库图片走 raw 地址，避免还没重新构建就加载不到
  Array.prototype.forEach.call(target.querySelectorAll('img'), (img) => {
    const src = img.getAttribute('src') || '';
    if (state.client && /^(\.\.\/)?assets\/img\//.test(src)) {
      img.setAttribute('src', state.client.rawUrl(src.replace(/^\.\.\//, ''), true));
    }
  });
}

/** 预览已打开时刷新内容（导入 / 上传图片后调用） */
function refreshPreviewIfOpen() {
  const wrap = $('preview-wrap');
  if (!wrap || wrap.hidden || wrap.offsetParent === null) return;
  renderPreviewNow();
}

/* --------------------------------- 编辑器辅助 --------------------------------- */

function applyMdFormat(kind) {
  const el = $('post-body');
  if (!el) return;

  const start = el.selectionStart;
  const end = el.selectionEnd;
  const selected = el.value.slice(start, end);

  const fire = () => el.dispatchEvent(new Event('input', { bubbles: true }));

  const replaceRange = (text, selStart, selEnd) => {
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    el.focus();
    el.setSelectionRange(selStart, selEnd == null ? selStart : selEnd);
    fire();
  };

  const wrap = (pre, suf, placeholder) => {
    const inner = selected || placeholder;
    replaceRange(pre + inner + suf, start + pre.length, start + pre.length + inner.length);
  };

  const PREFIX = { h2: '## ', h3: '### ', quote: '> ', ul: '- ', ol: '1. ' };

  if (kind === 'bold') return wrap('**', '**', '加粗文字');
  if (kind === 'italic') return wrap('*', '*', '斜体文字');
  if (kind === 'code') return wrap('`', '`', 'code');
  if (kind === 'codeblock') {
    const inner = selected || '// code';
    replaceRange('```\n' + inner + '\n```', start + 4, start + 4 + inner.length);
    return;
  }
  if (kind === 'link' || kind === 'image') {
    const isImage = kind === 'image';
    const inner = selected || (isImage ? '图片说明' : '链接文字');
    const text = (isImage ? '![' : '[') + inner + '](https://)';
    const urlPos = start + (isImage ? 2 : 1) + inner.length + 2;
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    el.focus();
    el.setSelectionRange(urlPos, urlPos + 8);
    fire();
    return;
  }
  if (kind === 'table') {
    const tpl = '\n| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |\n';
    el.value = el.value.slice(0, start) + tpl + el.value.slice(end);
    el.focus();
    const pos = start + tpl.length;
    el.setSelectionRange(pos, pos);
    fire();
    return;
  }
  if (kind === 'hr') {
    const tpl = '\n---\n';
    el.value = el.value.slice(0, start) + tpl + el.value.slice(end);
    el.focus();
    const pos = start + tpl.length;
    el.setSelectionRange(pos, pos);
    fire();
    return;
  }
  if (PREFIX[kind]) {
    const prefix = PREFIX[kind];
    const lineStart = el.value.lastIndexOf('\n', start - 1) + 1;
    const selEnd = end > start ? end : start;
    const nl = el.value.indexOf('\n', selEnd);
    const lineEnd = nl === -1 ? el.value.length : nl;
    const block = el.value.slice(lineStart, lineEnd);
    const nextBlock = block
      .split('\n')
      .map((l) => prefix + l.replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)?/, ''))
      .join('\n');
    el.value = el.value.slice(0, lineStart) + nextBlock + el.value.slice(lineEnd);
    el.focus();
    const pos = lineStart + nextBlock.length;
    el.setSelectionRange(pos, pos);
    fire();
  }
}

function bindEditor() {
  const bodyEl = $('post-body');

  /* ---- 预览 ---- */
  $('btn-preview').addEventListener('click', () => {
    const split = $('md-split');
    const collapsed = split.classList.toggle('is-collapsed');
    $('btn-preview').textContent = collapsed ? '预览' : '隐藏预览';
    if (!collapsed) {
      renderPreviewNow();
      refreshImageTasks();
    }
  });

  // 拖拽调整编辑区高度时，预览区跟着等高
  const bodyForSize = $('post-body');
  if (window.ResizeObserver && bodyForSize) {
    const ro = new ResizeObserver(() => {
      const wrap = $('preview-wrap');
      if (wrap && window.innerWidth > 900) wrap.style.height = `${bodyForSize.offsetHeight}px`;
    });
    ro.observe(bodyForSize);
  }

  /* ---- 清空 ---- */
  $('btn-clear').addEventListener('click', () => {
    if (!confirm('清空当前编辑内容？')) return;
    $('post-title').value = '';
    $('post-slug').value = '';
    $('post-tags').value = '';
    $('post-summary').value = '';
    bodyEl.value = '';
    lastAutoSlug = '';
    state.editingSlug = null;
    IMG_STATUS.clear();
    state.imageRefs = [];
    setMsg($('publish-msg'), '', '');
    refreshImageTasks();
    renderPreviewNow();
  });

  /* ---- 标题联动 slug ---- */
  const syncSlugFromTitle = () => {
    const el = $('post-slug');
    const current = el.value.trim();
    if (current && current !== lastAutoSlug) return; // 用户手工填写过
    const title = $('post-title').value.trim();
    if (!title) {
      el.value = '';
      lastAutoSlug = '';
      return;
    }
    const next = guessSlug(title);
    lastAutoSlug = next;
    el.value = next;
  };
  $('post-title').addEventListener('input', syncSlugFromTitle);
  $('post-slug').addEventListener('input', () => {
    if ($('post-slug').value.trim() !== lastAutoSlug) lastAutoSlug = '';
  });

  /* ---- 发布 ---- */
  $('btn-publish').addEventListener('click', publishPost);

  /* ---- 导入本地 .md ---- */
  $('md-file').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseFrontMatter(text);
      const data = parsed.data || {};
      if (data.title) $('post-title').value = data.title;
      else $('post-title').value = file.name.replace(/\.(md|markdown)$/i, '');
      if (data.date) $('post-date').value = toDateInput(data.date) || localDateInputValue();
      if (data.tags) $('post-tags').value = Array.isArray(data.tags) ? data.tags.join(', ') : String(data.tags);
      if (data.summary) $('post-summary').value = data.summary;
      if (!$('post-slug').value.trim()) {
        $('post-slug').value = data.slug || file.name.replace(/\.(md|markdown)$/i, '');
        if (!$('post-slug').value.trim()) $('post-slug').value = guessSlug($('post-title').value);
      }
      bodyEl.value = parsed.body || '';
      IMG_STATUS.clear();
      refreshImageTasks();

      const refs = state.imageRefs || [];
      const localCount = refs.filter((r) => r.kind === 'local').length;
      const remoteCount = refs.filter((r) => r.kind === 'remote').length;
      let note = `已导入 ${file.name}`;
      if (localCount) note += `，发现 ${localCount} 张本地图片待上传`;
      if (remoteCount) note += `，发现 ${remoteCount} 张远程图片`;
      note += '。图片可在「正文图片」面板里处理。';
      setMsg($('publish-msg'), note, 'ok');
      refreshPreviewIfOpen();
      e.target.value = '';
    };
    reader.readAsText(file, 'utf-8');
  });

  /* ---- 工具栏 ---- */
  const toolbar = $('md-toolbar');
  if (toolbar) {
    toolbar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-md]');
      if (!btn) return;
      applyMdFormat(btn.getAttribute('data-md'));
    });
  }

  /* ---- 上传图片（按钮 / 粘贴 / 拖拽） ---- */
  $('md-image-file').addEventListener('change', (e) => {
    handleImageUpload(e.target.files);
    e.target.value = '';
  });

  bodyEl.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const files = [];
    Array.prototype.forEach.call(cd.items || [], (it) => {
      if (it.kind === 'file' && /^image\//.test(it.type)) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    });
    if (!files.length) return;
    e.preventDefault();
    handleImageUpload(files);
  });

  bodyEl.addEventListener('dragover', (e) => {
    const types = (e.dataTransfer && e.dataTransfer.types) || [];
    if (Array.prototype.indexOf.call(types, 'Files') !== -1) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });

  bodyEl.addEventListener('drop', (e) => {
    const list = e.dataTransfer && e.dataTransfer.files;
    if (!list || !list.length) return;
    const files = Array.prototype.filter.call(list, (f) => /^image\//.test(f.type));
    if (!files.length) return;
    e.preventDefault();
    handleImageUpload(files);
  });

  /* ---- 正文图片面板 ---- */
  const taskList = $('img-task-list');
  if (taskList) {
    taskList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-index'));
      const ref = (state.imageRefs || [])[idx];
      if (!ref) return;
      const act = btn.getAttribute('data-act');
      if (act === 'pick') {
        state.pickIndex = idx;
        $('img-task-files').click();
      } else if (act === 'transcode') {
        transcodeRemoteImage(ref.url);
      }
    });
  }

  $('img-task-files').addEventListener('change', (e) => {
    handleTaskLocalFiles(e.target.files);
    e.target.value = '';
  });

  $('btn-img-remote').addEventListener('click', async () => {
    if (!ensureConnected()) return;
    const remotes = (state.imageRefs || []).filter((r) => r.kind === 'remote');
    if (!remotes.length) {
      setMsg($('img-task-msg'), '正文里没有远程图片。', 'err');
      return;
    }
    let ok = 0;
    for (const r of remotes) {
      // eslint-disable-next-line no-await-in-loop
      const done = await transcodeRemoteImage(r.url);
      if (done) ok += 1;
    }
    setMsg(
      $('img-task-msg'),
      ok === remotes.length
        ? `已转存 ${ok} 张远程图片。`
        : `已转存 ${ok}/${remotes.length} 张，其余被对方站点跨域限制，保留外链也能正常显示。`,
      ok ? 'ok' : 'err'
    );
  });

  /* ---- 正文变化时（防抖）扫描图片 + 刷新预览 ---- */
  let scanTimer = null;
  let previewTimer = null;
  bodyEl.addEventListener('input', () => {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(refreshImageTasks, 500);
    clearTimeout(previewTimer);
    previewTimer = setTimeout(refreshPreviewIfOpen, 320);
  });

  /* ---- 编辑器内 Tab 缩进 ---- */
  bodyEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const start = bodyEl.selectionStart;
    const end = bodyEl.selectionEnd;
    bodyEl.value = bodyEl.value.slice(0, start) + '  ' + bodyEl.value.slice(end);
    bodyEl.selectionStart = bodyEl.selectionEnd = start + 2;
  });
}

/* --------------------------------- Tab 切换 --------------------------------- */

function switchTab(name) {
  Array.prototype.forEach.call(document.querySelectorAll('#tabs .tab'), (tab) => {
    tab.classList.toggle('is-active', tab.getAttribute('data-tab') === name);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.tab-panel'), (panel) => {
    panel.classList.toggle('is-active', panel.getAttribute('data-panel') === name);
  });
}

function bindTabs() {
  const tabs = $('tabs');
  if (!tabs) return;
  tabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    switchTab(tab.getAttribute('data-tab'));
  });
}

/* --------------------------------- 初始化 --------------------------------- */

function init() {
  loadStoredConn();
  fillConnInputs();

  $('post-date').value = localDateInputValue();

  bindTabs();
  bindEditor();
  bindBackgroundList();
  renderBackgroundEditor();

  $('btn-settings').addEventListener('click', () => {
    const card = $('settings-card');
    card.open = !card.open;
    if (card.open) $('in-token').focus();
  });

  $('btn-connect').addEventListener('click', connect);

  $('btn-save-conn').addEventListener('click', () => {
    readConnInputs();
    persistConn();
    setMsg($('conn-msg'), '已保存到本地浏览器。', 'ok');
  });

  $('btn-clear-conn').addEventListener('click', () => {
    if (!confirm('清除本机保存的 PAT 与仓库信息？')) return;
    state.token = '';
    state.owner = (SITE.repo && SITE.repo.owner) || '';
    state.repo = (SITE.repo && SITE.repo.name) || '';
    state.branch = (SITE.repo && SITE.repo.branch) || 'main';
    state.connected = false;
    state.client = null;
    try {
      localStorage.removeItem(STORE_KEY);
    } catch (err) {
      /* ignore */
    }
    fillConnInputs();
    setPill('未连接', 'off');
    setMsg($('conn-msg'), '已清除本地凭证。', 'ok');
  });

  $('btn-refresh-posts').addEventListener('click', () => {
    if (!ensureConnected()) return;
    loadPosts();
  });

  $('btn-save-bg').addEventListener('click', () => saveBackgroundSettings(false));

  $('bg-files').addEventListener('change', (e) => {
    handleBackgroundUpload(e.target.files);
  });

  $('bg-overlay').addEventListener('input', (e) => {
    $('bg-overlay-val').textContent = Number(e.target.value).toFixed(2);
  });
  $('bg-blur').addEventListener('input', (e) => {
    $('bg-blur-val').textContent = String(e.target.value);
  });

  // 自动连接
  if (state.token && state.owner && state.repo) {
    connect();
  } else {
    setPill('未连接', 'off');
    $('settings-card').open = true;
  }

  // 初始渲染一次预览（空正文会显示占位提示）
  renderPreviewNow();

  // 暴露给调试
  window.__authorState = state;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
