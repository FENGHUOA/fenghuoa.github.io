/**
 * 极简 Front Matter 解析 / 序列化（YAML 子集）
 * 支持：
 *   ---
 *   title: "标题"
 *   date: 2026-01-01 10:00
 *   tags: [a, b]
 *   summary: 摘要
 *   draft: false
 *   ---
 * 浏览器与 Node 通用（无 Node 专属 API）。
 */

const KEY_ORDER = ['title', 'date', 'tags', 'summary', 'draft', 'slug'];

function unquote(v) {
  const s = v.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n');
  }
  return s;
}

function parseValue(raw) {
  const v = raw.trim();
  if (v === '') return '';
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((x) => unquote(x))
      .filter((x) => x !== '');
  }
  if (/^(true|false)$/i.test(v)) return /^true$/i.test(v);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return unquote(v);
}

function parseYamlLite(src) {
  const data = {};
  let lastKey = null;
  for (const rawLine of src.split(/\r?\n/)) {
    if (!rawLine.trim() || /^\s*#/.test(rawLine)) continue;

    const listItem = rawLine.match(/^\s*-\s+(.*)$/);
    if (listItem && lastKey) {
      if (!Array.isArray(data[lastKey])) data[lastKey] = [];
      data[lastKey].push(unquote(listItem[1]));
      continue;
    }

    const kv = rawLine.match(/^([\w.-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    lastKey = kv[1];
    data[lastKey] = parseValue(kv[2]);
  }
  return data;
}

export function parseFrontMatter(text) {
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const m = src.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!m) return { data: {}, body: src };
  return { data: parseYamlLite(m[1]), body: src.slice(m[0].length) };
}

function quote(v) {
  return JSON.stringify(String(v == null ? '' : v));
}

export function stringifyFrontMatter(data, body) {
  const keys = [...KEY_ORDER.filter((k) => data[k] !== undefined && data[k] !== null && data[k] !== '')];
  for (const k of Object.keys(data)) if (!keys.includes(k) && data[k] !== undefined) keys.push(k);

  const lines = ['---'];
  for (const k of keys) {
    const v = data[k];
    if (Array.isArray(v)) {
      lines.push(`${k}: [${v.map((x) => quote(x)).join(', ')}]`);
    } else if (typeof v === 'boolean' || typeof v === 'number') {
      lines.push(`${k}: ${v}`);
    } else {
      lines.push(`${k}: ${quote(v)}`);
    }
  }
  lines.push('---', '');
  return lines.join('\n') + '\n' + String(body || '').replace(/^\r?\n+/, '');
}

/** 归一化日期：返回 { iso, text, time } */
export function normalizeDate(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return { iso: '', text: '', time: 0 };
  const candidates = [raw, raw.replace(' ', 'T'), raw.replace(/\//g, '-'), raw.replace(/\//g, '-').replace(' ', 'T')];
  for (const c of candidates) {
    const d = new Date(c);
    if (!Number.isNaN(d.getTime())) {
      const pad = (n) => String(n).padStart(2, '0');
      return {
        iso: d.toISOString(),
        text: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        time: d.getTime(),
      };
    }
  }
  return { iso: '', text: raw, time: 0 };
}
