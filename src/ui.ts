import type { ResourceDetail, ResourceSummary } from './types';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BASE_CSS = `
  :root {
    --bg: #fafaf9;
    --card: #ffffff;
    --fg: #1c1917;
    --muted: #57534e;
    --border: #e7e5e4;
    --accent: #0f766e;
    --accent-soft: #f0fdfa;
    --warn: #b45309;
    --warn-soft: #fffbeb;
    --danger: #b91c1c;
    --code-bg: #f5f5f4;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans SC", sans-serif;
    background: var(--bg);
    color: var(--fg);
    line-height: 1.6;
  }
  a { color: var(--accent); text-decoration: none; }
  a:hover { text-decoration: underline; }
  .wrap { max-width: 960px; margin: 0 auto; padding: 28px 20px 64px; }
  header {
    display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
    gap: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--border); margin-bottom: 24px;
  }
  header h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
  header p { margin: 4px 0 0; color: var(--muted); font-size: 14px; }
  nav { display: flex; gap: 14px; font-size: 14px; }
  .search-bar {
    display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap;
  }
  .search-bar input {
    flex: 1; min-width: 220px; padding: 9px 12px; border: 1px solid var(--border);
    border-radius: 8px; font-size: 14px; background: var(--card);
  }
  .btn {
    padding: 8px 14px; border-radius: 8px; border: 1px solid var(--border);
    background: var(--card); color: var(--fg); font-size: 14px; cursor: pointer;
  }
  .btn-primary { background: var(--accent); color: #fff; border-color: var(--accent); }
  .btn-danger { background: #fff; color: var(--danger); border-color: #fecaca; }
  .pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
    border-radius: 999px; font-size: 13px; border: 1px solid var(--border); background: var(--card);
    color: var(--fg);
  }
  .pill.active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); font-weight: 600; }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: 12px;
    padding: 16px 18px; margin-bottom: 14px;
  }
  .card-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
  .card h2 { margin: 0; font-size: 17px; }
  .badge {
    display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 999px;
    background: var(--code-bg); color: var(--muted); border: 1px solid var(--border);
  }
  .badge.curated { background: var(--accent-soft); color: var(--accent); border-color: #99f6e4; }
  .badge.distilled { background: var(--warn-soft); color: var(--warn); border-color: #fde68a; }
  .delta { margin: 8px 0 10px; color: var(--muted); font-size: 14px; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; color: var(--muted); }
  pre.md {
    white-space: pre-wrap; word-break: break-word; background: var(--code-bg);
    padding: 16px; border-radius: 10px; border: 1px solid var(--border);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13.5px; line-height: 1.65;
  }
  .empty { text-align: center; padding: 40px 16px; color: var(--muted); border: 1px dashed var(--border); border-radius: 12px; }
  .panel { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 18px; margin-bottom: 16px; }
  textarea, select {
    width: 100%; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; font-size: 14px; font-family: inherit;
  }
  label { display: block; font-size: 13px; color: var(--muted); margin: 10px 0 4px; }
  .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  .msg { font-size: 13px; padding: 8px 12px; border-radius: 8px; margin: 10px 0; background: var(--accent-soft); color: var(--accent); display: none; }
  .msg.error { background: #fef2f2; color: var(--danger); }
`;

function layout(title: string, siteTitle: string, siteDescription: string, body: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>${BASE_CSS}</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1><a href="/" style="color:inherit;text-decoration:none">${escapeHtml(siteTitle)}</a></h1>
        <p>${escapeHtml(siteDescription)}</p>
      </div>
      <nav>
        <a href="/">资源库</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="/api/resources">JSON API</a>
        <a href="/admin">管理/审批</a>
      </nav>
    </header>
    ${body}
  </div>
</body>
</html>`;
}

export function renderHomePage(opts: {
  siteTitle: string;
  siteDescription: string;
  origin: string;
  query: string;
  activeScenario: string;
  scenarios: Array<{ scenario: string; count: number }>;
  items: ResourceSummary[];
}): string {
  const scenarioPills = [
    `<a class="pill ${!opts.activeScenario ? 'active' : ''}" href="/">全部</a>`,
    ...opts.scenarios.map((s) => {
      const active = s.scenario === opts.activeScenario ? 'active' : '';
      return `<a class="pill ${active}" href="/?scenario=${encodeURIComponent(s.scenario)}">${escapeHtml(s.scenario)} <span>(${s.count})</span></a>`;
    }),
  ].join('');

  const cards =
    opts.items.length === 0
      ? `<div class="empty">暂无匹配的公开资源。你可以用 <code>pnpm ingest</code> 上传首批 PDF / 笔记，或在 <a href="/admin">管理页</a> 查看私有与待审批条目。</div>`
      : opts.items
          .map((item) => {
            const scTags = item.scenarios
              .map((s) => `<span class="badge">${escapeHtml(s)}</span>`)
              .join('');
            const topicTags = item.tags
              .map((t) => `<span class="badge">#${escapeHtml(t)}</span>`)
              .join('');
            return `<article class="card">
              <div class="card-head">
                <h2><a href="/r/${encodeURIComponent(item.slug)}">${escapeHtml(item.title)}</a></h2>
                <span class="badge ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
              </div>
              <p class="delta">${escapeHtml(item.delta_summary || '（待补充增量摘要）')}</p>
              <div class="meta">
                ${scTags}
                ${topicTags}
                <span>更新于 ${escapeHtml(item.updated_at.slice(0, 10))}</span>
              </div>
            </article>`;
          })
          .join('');

  const body = `
    <form class="search-bar" method="get" action="/">
      <input type="search" name="q" value="${escapeHtml(opts.query)}" placeholder="搜索标题、场景、增量要点或提炼清单..." />
      ${opts.activeScenario ? `<input type="hidden" name="scenario" value="${escapeHtml(opts.activeScenario)}" />` : ''}
      <button class="btn btn-primary" type="submit">搜索</button>
      ${opts.query || opts.activeScenario ? `<a class="btn" href="/">重置</a>` : ''}
    </form>
    <div class="pills">${scenarioPills}</div>
    ${cards}
    <div class="panel" style="margin-top:28px;font-size:13px;color:var(--muted)">
      <strong>Agent 接入入口</strong>：
      只读 Remote MCP <code>${escapeHtml(opts.origin)}/mcp</code> ·
      目录索引 <code>${escapeHtml(opts.origin)}/llms.txt</code>
    </div>
  `;

  return layout(opts.siteTitle, opts.siteTitle, opts.siteDescription, body);
}

export function renderResourcePage(opts: {
  siteTitle: string;
  siteDescription: string;
  resource: ResourceDetail;
}): string {
  const r = opts.resource;
  const scTags = r.scenarios
    .map((s) => `<a class="pill" href="/?scenario=${encodeURIComponent(s)}">${escapeHtml(s)}</a>`)
    .join('');
  const topicTags = r.tags.map((t) => `<span class="badge">#${escapeHtml(t)}</span>`).join('');
  const rawLink = r.raw_url
    ? `<a class="btn" href="${escapeHtml(r.raw_url)}" target="_blank" rel="noopener">查看原始文件</a>`
    : `<span class="badge">原件仅本地/私有保存</span>`;

  const body = `
    <div style="margin-bottom:14px"><a href="/">← 返回资源库</a></div>
    <article class="panel">
      <div class="card-head">
        <h2 style="font-size:21px;margin:0">${escapeHtml(r.title)}</h2>
        <span class="badge ${escapeHtml(r.status)}">${escapeHtml(r.status)}</span>
      </div>
      <p class="delta" style="font-size:15px">${escapeHtml(r.delta_summary || '（暂无增量摘要）')}</p>
      <div class="pills" style="margin-bottom:12px">${scTags}</div>
      <div class="meta" style="margin-bottom:16px">
        <span>slug: <code>${escapeHtml(r.slug)}</code></span>
        <span>来源: ${escapeHtml(r.source_type)}</span>
        <span>更新: ${escapeHtml(r.updated_at.slice(0, 10))}</span>
        ${topicTags}
      </div>
      <div class="row" style="margin-bottom:18px">
        ${rawLink}
        <a class="btn" href="/api/resources/${encodeURIComponent(r.slug)}">查看 JSON</a>
      </div>
      <h3 style="margin:18px 0 8px;font-size:15px">提炼清单 / 方法论卡片</h3>
      <pre class="md">${escapeHtml(r.distilled_md || '（尚未提炼）')}</pre>
      ${
        r.full_md
          ? `<details style="margin-top:16px"><summary style="cursor:pointer;font-weight:600">展开完整解析原文</summary><pre class="md" style="margin-top:10px">${escapeHtml(r.full_md)}</pre></details>`
          : ''
      }
    </article>
  `;

  return layout(`${r.title} · ${opts.siteTitle}`, opts.siteTitle, opts.siteDescription, body);
}

export function renderAdminPage(opts: { siteTitle: string; siteDescription: string }): string {
  const body = `
    <div class="panel">
      <h2 style="margin:0 0 8px;font-size:18px">管理与补丁审批</h2>
      <p style="margin:0 0 12px;font-size:13px;color:var(--muted)">
        输入 <code>ADMIN_TOKEN</code>（仅保存在当前浏览器 <code>localStorage</code>）后，可查看私有条目、审批 Agent 提交的优化补丁，或在线新增/编辑卡片。
      </p>
      <div class="row">
        <input id="tokenInput" type="password" placeholder="输入 ADMIN_TOKEN" style="flex:1;min-width:240px;padding:8px 10px;border:1px solid var(--border);border-radius:8px" />
        <button class="btn btn-primary" onclick="saveAndLoad()">连接并加载</button>
        <button class="btn" onclick="clearToken()">清除本地 Token</button>
      </div>
      <div id="statusMsg" class="msg"></div>
    </div>

    <div class="panel">
      <div class="card-head" style="margin-bottom:10px">
        <h3 style="margin:0;font-size:16px">待审批补丁（Revisions）</h3>
        <button class="btn" onclick="loadAll()">刷新</button>
      </div>
      <div id="revisionsBox" style="color:var(--muted);font-size:14px">请先输入 Token 并连接。</div>
    </div>

    <div class="panel">
      <h3 style="margin:0 0 10px;font-size:16px">全部资源（含私有）</h3>
      <div id="resourcesBox" style="color:var(--muted);font-size:14px">请先输入 Token 并连接。</div>
    </div>

    <script>
      const TOKEN_KEY = 'nailong_vault_admin_token';
      const tokenInput = document.getElementById('tokenInput');
      const statusMsg = document.getElementById('statusMsg');

      function showMsg(text, isError) {
        statusMsg.textContent = text;
        statusMsg.className = isError ? 'msg error' : 'msg';
        statusMsg.style.display = 'block';
      }

      function getToken() {
        return localStorage.getItem(TOKEN_KEY) || '';
      }

      function saveAndLoad() {
        const val = tokenInput.value.trim();
        if (!val) return showMsg('请输入 ADMIN_TOKEN', true);
        localStorage.setItem(TOKEN_KEY, val);
        loadAll();
      }

      function clearToken() {
        localStorage.removeItem(TOKEN_KEY);
        tokenInput.value = '';
        showMsg('已清除本地保存的 Token', false);
      }

      async function api(path, options = {}) {
        const res = await fetch(path, {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + getToken(),
            ...(options.headers || {}),
          },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
      }

      function esc(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      }

      async function loadAll() {
        if (!getToken()) return;
        try {
          const [revData, resData] = await Promise.all([
            api('/api/admin/revisions?status=pending'),
            api('/api/admin/resources?limit=100'),
          ]);
          showMsg('已连接：待审批补丁 ' + revData.count + ' 条，资源共 ' + resData.count + ' 条。', false);
          renderRevisions(revData.revisions || []);
          renderResources(resData.items || []);
        } catch (err) {
          showMsg('加载失败：' + err.message, true);
        }
      }

      function renderRevisions(list) {
        const box = document.getElementById('revisionsBox');
        if (!list.length) {
          box.innerHTML = '<div class="empty">当前没有待审批的补丁。</div>';
          return;
        }
        box.innerHTML = list.map(r => \`
          <div class="card">
            <div class="card-head">
              <div>
                <strong>\${esc(r.resource_title)}</strong>
                <span class="badge">\${esc(r.kind)}</span>
                <span class="badge">\${esc(r.author)}</span>
              </div>
              <span style="font-size:12px;color:var(--muted)">\${esc(r.created_at.slice(0, 16).replace('T', ' '))}</span>
            </div>
            \${r.reason ? '<p class="delta">背景：' + esc(r.reason) + '</p>' : ''}
            <pre class="md">\${esc(r.patch_md)}</pre>
            <div class="row" style="margin-top:10px">
              <button class="btn btn-primary" onclick="decide('\${esc(r.id)}', 'approve', false)">采纳合并</button>
              <button class="btn" onclick="decide('\${esc(r.id)}', 'approve', true)">采纳并升为 curated</button>
              <button class="btn btn-danger" onclick="decide('\${esc(r.id)}', 'reject', false)">拒绝</button>
            </div>
          </div>
        \`).join('');
      }

      function renderResources(list) {
        const box = document.getElementById('resourcesBox');
        if (!list.length) {
          box.innerHTML = '<div class="empty">库里还没有资源。</div>';
          return;
        }
        box.innerHTML = list.map(item => \`
          <div class="card">
            <div class="card-head">
              <div>
                <strong>\${esc(item.title)}</strong>
                <code style="font-size:12px;margin-left:6px">\${esc(item.slug)}</code>
              </div>
              <div>
                <span class="badge \${esc(item.status)}">\${esc(item.status)}</span>
                <span class="badge">卡片:\${esc(item.distilled_visibility)}</span>
                <span class="badge">原件:\${esc(item.raw_visibility)}</span>
              </div>
            </div>
            <p class="delta">\${esc(item.delta_summary)}</p>
            <div class="row">
              \${item.distilled_visibility === 'public' ? '<a class="btn" href="/r/' + encodeURIComponent(item.slug) + '">公开页</a>' : ''}
              <button class="btn btn-danger" onclick="delResource('\${esc(item.slug)}')">删除</button>
            </div>
          </div>
        \`).join('');
      }

      async function decide(id, action, promote) {
        try {
          await api('/api/admin/revisions/' + encodeURIComponent(id) + '/' + action, {
            method: 'POST',
            body: action === 'approve' ? JSON.stringify({ promote_to_curated: promote }) : '{}',
          });
          showMsg('操作成功：' + action, false);
          loadAll();
        } catch (err) {
          showMsg('操作失败：' + err.message, true);
        }
      }

      async function delResource(slug) {
        if (!confirm('确认删除 ' + slug + ' ？')) return;
        try {
          await api('/api/admin/resources/' + encodeURIComponent(slug), { method: 'DELETE' });
          showMsg('已删除 ' + slug, false);
          loadAll();
        } catch (err) {
          showMsg('删除失败：' + err.message, true);
        }
      }

      if (getToken()) {
        tokenInput.value = getToken();
        loadAll();
      }
    </script>
  `;

  return layout(`管理 · ${opts.siteTitle}`, opts.siteTitle, opts.siteDescription, body);
}
