/**
 * GitHub REST API 的最小封装（浏览器端，使用 fine-grained PAT）
 * 只依赖 fetch，无第三方库。
 */

const API_ROOT = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(message, status, detail) {
    super(message);
    this.name = 'GitHubError';
    this.status = status || 0;
    this.detail = detail || null;
  }
}

export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function fromBase64(b64) {
  const clean = String(b64 || '').replace(/[\n\r\s]/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function encPath(path) {
  return String(path)
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
}

function describe(status, data) {
  const extra = data && data.message ? `：${data.message}` : '';
  if (status === 401) return `PAT 无效或已过期（401）${extra}`;
  if (status === 403) return `权限不足或触发限流（403）${extra}`;
  if (status === 404) return `资源不存在（404）${extra}`;
  if (status === 409) return `冲突（409）${extra}`;
  if (status === 422) return `参数或分支有问题（422）${extra}`;
  return `请求失败（${status}）${extra}`;
}

export class GitHubRepo {
  constructor({ token, owner, repo, branch = 'main' }) {
    this.token = token || '';
    this.owner = owner || '';
    this.repo = repo || '';
    this.branch = branch || 'main';
  }

  get configured() {
    return Boolean(this.token && this.owner && this.repo);
  }

  rawUrl(relPath, bust) {
    const suffix = bust ? `?t=${Date.now()}` : '';
    return `https://raw.githubusercontent.com/${this.owner}/${this.repo}/${this.branch}/${encPath(relPath)}${suffix}`;
  }

  async request(path, options = {}) {
    const { method = 'GET', body } = options;
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${this.token}`,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await fetch(API_ROOT + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (err) {
      throw new GitHubError('网络请求失败，请检查网络或代理', 0, err);
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (err) {
      data = null;
    }

    if (!res.ok) {
      throw new GitHubError(describe(res.status, data), res.status, data);
    }
    return data;
  }

  /** 仓库基本信息（同时用于验证 PAT 是否有访问权限） */
  getRepoInfo() {
    return this.request(`/repos/${this.owner}/${this.repo}`);
  }

  /** 列目录：返回 [{name, path, sha, size, type}] */
  async listDir(relPath) {
    try {
      const data = await this.request(
        `/repos/${this.owner}/${this.repo}/contents/${encPath(relPath)}?ref=${encodeURIComponent(this.branch)}`
      );
      return Array.isArray(data) ? data : [];
    } catch (err) {
      if (err.status === 404) return [];
      throw err;
    }
  }

  /** 读取文件原始元数据（含 sha / size） */
  getFileMeta(relPath) {
    return this.request(
      `/repos/${this.owner}/${this.repo}/contents/${encPath(relPath)}?ref=${encodeURIComponent(this.branch)}`
    );
  }

  /** 读取文本文件：{ text, sha, size } */
  async getFileText(relPath) {
    const meta = await this.getFileMeta(relPath);
    if (Array.isArray(meta)) throw new GitHubError('目标不是文件', 400);
    return { text: fromBase64(meta.content || ''), sha: meta.sha, size: meta.size };
  }

  /** 读取文本文件，不存在则返回 null */
  async getFileTextOrNull(relPath) {
    try {
      return await this.getFileText(relPath);
    } catch (err) {
      if (err.status === 404) return null;
      throw err;
    }
  }

  /** 提交文件（base64 内容），返回 { commit, content } */
  putFile(relPath, { base64, message, sha }) {
    const body = { message, content: base64, branch: this.branch };
    if (sha) body.sha = sha;
    return this.request(`/repos/${this.owner}/${this.repo}/contents/${encPath(relPath)}`, {
      method: 'PUT',
      body,
    });
  }

  /** 批量提交多个文件（Git Data API，一次 commit；单文件回退到 Contents API） */
  async putFiles(files, message) {
    if (!files || !files.length) return null;
    const base = `/repos/${this.owner}/${this.repo}`;

    if (files.length === 1) {
      const f = files[0];
      let sha;
      try {
        const meta = await this.getFileMeta(f.path);
        sha = Array.isArray(meta) ? undefined : meta.sha;
      } catch (err) {
        if (err.status !== 404) throw err;
      }
      return this.putFile(f.path, { base64: f.base64, message, sha });
    }

    const ref = await this.request(`${base}/git/ref/heads/${encPath(this.branch)}`);
    const headSha = ref.object.sha;
    const headCommit = await this.request(`${base}/git/commits/${headSha}`);

    const treeEntries = [];
    for (const f of files) {
      const blob = await this.request(`${base}/git/blobs`, {
        method: 'POST',
        body: { content: f.base64, encoding: 'base64' },
      });
      treeEntries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    const tree = await this.request(`${base}/git/trees`, {
      method: 'POST',
      body: { base_tree: headCommit.tree.sha, tree: treeEntries },
    });

    const commit = await this.request(`${base}/git/commits`, {
      method: 'POST',
      body: { message, tree: tree.sha, parents: [headSha] },
    });

    await this.request(`${base}/git/refs/heads/${encPath(this.branch)}`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
    });

    return {
      commit: {
        sha: commit.sha,
        html_url: `https://github.com/${this.owner}/${this.repo}/commit/${commit.sha}`,
      },
    };
  }

  /** 写入文本文件，自动处理 sha */
  async putText(relPath, text, message) {
    const existing = await this.getFileTextOrNull(relPath);
    return this.putFile(relPath, {
      base64: toBase64(text),
      message,
      sha: existing ? existing.sha : undefined,
    });
  }

  /** 删除文件 */
  async deleteFile(relPath, message) {
    const meta = await this.getFileMeta(relPath);
    if (Array.isArray(meta)) throw new GitHubError('目标不是文件', 400);
    return this.request(`/repos/${this.owner}/${this.repo}/contents/${encPath(relPath)}`, {
      method: 'DELETE',
      body: { message, sha: meta.sha, branch: this.branch },
    });
  }

  /** 查询某次 commit 触发的 workflow 运行（需要 Actions: Read 权限） */
  async findWorkflowRun(sha) {
    const data = await this.request(
      `/repos/${this.owner}/${this.repo}/actions/runs?head_sha=${encodeURIComponent(sha)}&per_page=5`
    );
    const runs = (data && data.workflow_runs) || [];
    return runs.length ? runs[0] : null;
  }
}
