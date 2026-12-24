/**
 * 零依赖 Markdown 渲染器（GFM 常用语法的子集）
 * - 浏览器（作者模式预览，作为 ES Module）与 Node（构建）通用
 * - 支持：标题、段落（单换行即换行）、加粗/斜体/删除线、行内代码、围栏代码块、
 *   引用、有序/无序列表（可嵌套）、任务列表、表格、分割线、图片、链接、自动链接、HTML 块
 * - 行内 HTML 会被转义（防止 XSS）；独占一行的 HTML 块原样输出
 */

const ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function escapeHtml(input) {
  return String(input == null ? '' : input).replace(/[&<>"]/g, (c) => ESCAPE_MAP[c]);
}

export function slugifyHeading(text) {
  return String(text)
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/* ---------------------------------- 行内 ---------------------------------- */

function renderInline(src) {
  const stash = [];
  const keep = (html) => `\u0000${stash.push(html) - 1}\u0000`;
  let s = String(src);

  // 1) 行内代码
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, ticks, code) => {
    const clean = code.length > 1 && /^ .* $/.test(code) ? code.slice(1, -1) : code;
    return keep(`<code>${escapeHtml(clean)}</code>`);
  });

  // 1.5) 反斜杠转义
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, (m, ch) => keep(escapeHtml(ch)));

  // 2) 图片
  s = s.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+["']([^"']*)["'])?\s*\)/g, (m, alt, url, title) => {
    const t = title ? ` title="${escapeHtml(title)}"` : '';
    return keep(
      `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}"${t} loading="lazy" decoding="async">`
    );
  });

  // 3) 链接
  s = s.replace(/\[([^\]]+)\]\(\s*([^)\s]+)(?:\s+["']([^"']*)["'])?\s*\)/g, (m, text, url, title) => {
    const ext = /^https?:\/\//i.test(url);
    const t = title ? ` title="${escapeHtml(title)}"` : '';
    const rel = ext ? ' target="_blank" rel="noopener noreferrer"' : '';
    return keep(`<a href="${escapeHtml(url)}"${rel}${t}>${renderInline(text)}</a>`);
  });

  // 4) 尖括号自动链接 <https://...> / <mailto:...>
  s = s.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g, (m, url) => {
    const label = url.replace(/^mailto:/, '');
    return keep(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`);
  });

  // 5) 转义剩余的 HTML 字符
  s = escapeHtml(s);

  // 6) 裸链接（前缀允许中文标点等非 ASCII 单词字符）
  s = s.replace(/(^|[^A-Za-z0-9_/.:])((?:https?:\/\/)[^\s<>()（）\[\]「」，。；、"'`]+)/g, (m, pre, url) => {
    return pre + keep(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`);
  });

  // 7) 强调
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
  s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>');
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*(?=\S)([^*\n]*?\S)\*/g, '<em>$1</em>');
  s = s.replace(/(^|[^\w_])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>');
  s = s.replace(/(^|[^\w_])_(?=\S)([^\n_]*?\S)_(?!\w)/g, '$1<em>$2</em>');

  // 8) 单个换行 = 换行（写作友好）
  s = s.replace(/[ \t]{2,}\n/g, '<br>\n').replace(/\n/g, '<br>\n');

  // 9) 还原占位符
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => (stash[Number(i)] !== undefined ? stash[Number(i)] : ''));
}

/* ---------------------------------- 块级 ---------------------------------- */

const RE_HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RE_HR = /^ {0,3}((\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const RE_FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)\s*$/;
const RE_UL = /^( *)([*+-])(?:\s+(.*)|\s*)$/;
const RE_OL = /^( *)(\d{1,9})[.)](?:\s+(.*)|\s*)$/;
const RE_QUOTE = /^ {0,3}> ?/;
const RE_HTML_BLOCK = /^ {0,3}<[a-zA-Z!/]/;

function codeBlock(code, lang) {
  const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
  const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
  return `<pre class="code-block"${langAttr}><code${cls}>${escapeHtml(code)}</code></pre>`;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSep(line) {
  if (!line || !line.includes('|') && !/^\s*\|?\s*:?-+:?\s*\|/.test(line)) return false;
  const cells = splitRow(line);
  if (!cells.length) return false;
  return cells.every((c) => /^:?-+:?$/.test(c.replace(/\s/g, '')));
}

function renderTable(header, aligns, rows) {
  const th = header
    .map((c, i) => `<th${aligns[i] ? ` style="text-align:${aligns[i]}"` : ''}>${renderInline(c)}</th>`)
    .join('');
  const body = rows
    .map(
      (r) =>
        `<tr>${header
          .map((_, i) => `<td${aligns[i] ? ` style="text-align:${aligns[i]}"` : ''}>${renderInline(r[i] || '')}</td>`)
          .join('')}</tr>`
    )
    .join('\n');
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>\n${body}\n</tbody></table></div>`;
}

function consumeList(lines, start) {
  const first = lines[start].match(/^( *)([*+-]|\d{1,9}[.)])(?:\s+|$)/) || lines[start].match(RE_UL) || lines[start].match(RE_OL);
  const ordered = /\d/.test(first[2]);
  const baseIndent = first[1].length;

  const markerOf = (line) => {
    const m = line.match(/^( *)([*+-]|\d{1,9}[.)])(?:\s+|$)/);
    if (!m) return null;
    if (/\d/.test(m[2]) !== ordered) return null;
    if (m[1].length < baseIndent || m[1].length > baseIndent + 1) return null;
    return m;
  };

  const items = [];
  let cur = null;
  let i = start;

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      let k = i + 1;
      while (k < lines.length && /^\s*$/.test(lines[k])) k++;
      if (k >= lines.length) break;
      const nxt = lines[k];
      if (markerOf(nxt) || /^ {2,}\S/.test(nxt)) {
        if (cur) cur.lines.push('');
        i++;
        continue;
      }
      break;
    }

    const m = markerOf(line);
    if (m) {
      if (cur) items.push(cur);
      cur = { lines: [(line.slice(m[0].length) || '').trimEnd()], indent: m[0].length };
      i++;
      continue;
    }

    if (!cur) break;
    const leading = line.match(/^ */)[0].length;
    const strip = Math.min(cur.indent, leading);
    cur.lines.push(line.slice(strip));
    i++;
  }
  if (cur) items.push(cur);

  const lis = items.map((item) => {
    let body = item.lines;
    let task = null;
    const tm = (body[0] || '').match(/^\[([ xX])\]\s+(.*)$/);
    if (tm) {
      task = tm[1].toLowerCase() === 'x';
      body = [tm[2], ...body.slice(1)];
    }
    let inner = renderBlocks(body).join('\n').trim();
    // 紧凑列表：首段去掉 <p> 包裹（当它后面直接跟列表/引用/代码块时）
    if (inner.startsWith('<p>')) {
      const close = inner.indexOf('</p>');
      if (close !== -1) {
        const rest = inner.slice(close + 4).trimStart();
        if (!rest || /^<(ul|ol|blockquote|pre|div|table)/.test(rest)) {
          inner = inner.slice(3, close) + (rest ? '\n' + rest : '');
        }
      }
    }
    if (task !== null) {
      inner = `<input type="checkbox" disabled${task ? ' checked' : ''}> ${inner}`;
      return `<li class="task-item">${inner}</li>`;
    }
    return `<li>${inner}</li>`;
  });

  const tag = ordered ? 'ol' : 'ul';
  const startNum = ordered ? parseInt(first[2], 10) : 1;
  const startAttr = ordered && startNum !== 1 ? ` start="${startNum}"` : '';
  return { html: `<${tag}${startAttr}>\n${lis.join('\n')}\n</${tag}>`, next: i };
}

function renderBlocks(lines) {
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // 围栏代码块
    const fence = line.match(RE_FENCE);
    if (fence) {
      const char = fence[1][0];
      const len = fence[1].length;
      const lang = fence[2] || '';
      const closer = new RegExp(`^ {0,3}${char === '`' ? '`' : '~'}{${len},}\\s*$`);
      const buf = [];
      i++;
      while (i < lines.length && !closer.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++; // 跳过结束围栏
      out.push(codeBlock(buf.join('\n'), lang));
      continue;
    }

    // 标题
    const h = line.match(RE_HEADING);
    if (h) {
      const level = h[1].length;
      const raw = h[2].trim();
      const id = slugifyHeading(raw);
      out.push(`<h${level}${id ? ` id="${escapeHtml(id)}"` : ''}>${renderInline(raw)}</h${level}>`);
      i++;
      continue;
    }

    // 分割线
    if (RE_HR.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // 引用
    if (RE_QUOTE.test(line)) {
      const buf = [];
      while (i < lines.length) {
        if (RE_QUOTE.test(lines[i])) {
          buf.push(lines[i].replace(RE_QUOTE, ''));
          i++;
        } else if (/^\s*$/.test(lines[i]) && i + 1 < lines.length && RE_QUOTE.test(lines[i + 1])) {
          buf.push('');
          i++;
        } else break;
      }
      out.push(`<blockquote>\n${renderBlocks(buf).join('\n')}\n</blockquote>`);
      continue;
    }

    // 表格
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const header = splitRow(line);
      const aligns = splitRow(lines[i + 1]).map((c) => {
        const clean = c.replace(/\s/g, '');
        const left = clean.startsWith(':');
        const right = clean.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        if (left) return 'left';
        return '';
      });
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      out.push(renderTable(header, aligns, rows));
      continue;
    }

    // 列表
    if (RE_UL.test(line) || RE_OL.test(line)) {
      const res = consumeList(lines, i);
      out.push(res.html);
      i = res.next;
      continue;
    }

    // HTML 块（独占一行的原始 HTML）
    if (RE_HTML_BLOCK.test(line)) {
      // HTML 注释按 CommonMark 规则单独成块：到包含 --> 的那一行为止
      if (/^ {0,3}<!--/.test(line)) {
        const buf = [];
        while (i < lines.length) {
          buf.push(lines[i]);
          const closed = lines[i].includes('-->');
          i++;
          if (closed) break;
        }
        out.push(buf.join('\n'));
        continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim()) {
        buf.push(lines[i]);
        i++;
      }
      out.push(buf.join('\n'));
      continue;
    }

    // 段落
    const buf = [line];
    i++;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*$/.test(l)) break;
      if (RE_HEADING.test(l) || RE_FENCE.test(l) || RE_HR.test(l) || RE_QUOTE.test(l)) break;
      if (RE_UL.test(l) || RE_OL.test(l)) break;
      if (RE_HTML_BLOCK.test(l)) break;
      if (l.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) break;
      buf.push(l);
      i++;
    }
    out.push(`<p>${renderInline(buf.join('\n'))}</p>`);
  }

  return out;
}

/** 渲染 Markdown -> HTML */
export function renderMarkdown(src) {
  const text = String(src == null ? '' : src)
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/\u0000/g, '');
  return renderBlocks(text.split('\n')).join('\n');
}

/** 粗略估算阅读时长（分钟） */
export function estimateReadingTime(markdown) {
  const text = String(markdown || '').replace(/```[\s\S]*?```/g, ' ');
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const words = (text.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
  return Math.max(1, Math.round(cjk / 400 + words / 220));
}
