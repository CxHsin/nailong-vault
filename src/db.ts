import type {
  ResourceDetail,
  ResourceRow,
  ResourceStatus,
  ResourceSummary,
  RevisionKind,
  RevisionRow,
  RevisionStatus,
  RevisionWithSlug,
  SourceType,
  StorageType,
  Visibility,
} from './types';

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function normalizeStringList(items: string[] | undefined): string[] {
  if (!items) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function toResourceSummary(row: ResourceRow, isAdmin: boolean): ResourceSummary {
  const showRaw = isAdmin || row.raw_visibility === 'public';
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    source_type: row.source_type,
    scenarios: parseStringArray(row.scenarios),
    tags: parseStringArray(row.tags),
    delta_summary: row.delta_summary,
    status: row.status,
    distilled_visibility: row.distilled_visibility,
    raw_visibility: row.raw_visibility,
    raw_url: showRaw ? row.raw_url : null,
    updated_at: row.updated_at,
  };
}

export function toResourceDetail(
  row: ResourceRow,
  isAdmin: boolean,
  fullMd?: string | null,
): ResourceDetail {
  return {
    ...toResourceSummary(row, isAdmin),
    storage_type: row.storage_type,
    distilled_md: row.distilled_md,
    ...(fullMd !== undefined ? { full_md: fullMd } : {}),
    created_at: row.created_at,
  };
}

function buildFtsQuery(input: string): string {
  const tokens = input
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/["'*()^:]/g, '').trim())
    .filter(Boolean);
  if (tokens.length === 0) return '';
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

export interface SearchOptions {
  q?: string;
  scenario?: string;
  tag?: string;
  status?: ResourceStatus;
  limit?: number;
  offset?: number;
  includePrivate?: boolean;
}

export async function searchResources(
  db: D1Database,
  opts: SearchOptions,
): Promise<ResourceSummary[]> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const isAdmin = Boolean(opts.includePrivate);

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!isAdmin) {
    conditions.push(`r.distilled_visibility = 'public'`);
  }
  if (opts.status) {
    conditions.push(`r.status = ?`);
    params.push(opts.status);
  }
  if (opts.scenario) {
    conditions.push(`EXISTS (SELECT 1 FROM json_each(r.scenarios) WHERE value = ?)`);
    params.push(opts.scenario.trim());
  }
  if (opts.tag) {
    conditions.push(`EXISTS (SELECT 1 FROM json_each(r.tags) WHERE value = ?)`);
    params.push(opts.tag.trim());
  }

  const rawQuery = opts.q?.trim() ?? '';
  if (rawQuery) {
    const ftsQuery = buildFtsQuery(rawQuery);
    if (ftsQuery) {
      // Combine FTS5 match with LIKE fallback so CJK substrings still match reliably
      const likePattern = `%${rawQuery}%`;
      conditions.push(
        `(r.rowid IN (SELECT rowid FROM resources_fts WHERE resources_fts MATCH ?) OR r.title LIKE ? OR r.delta_summary LIKE ? OR r.distilled_md LIKE ? OR r.scenarios LIKE ? OR r.tags LIKE ?)`,
      );
      params.push(ftsQuery, likePattern, likePattern, likePattern, likePattern, likePattern);
    } else {
      const likePattern = `%${rawQuery}%`;
      conditions.push(
        `(r.title LIKE ? OR r.delta_summary LIKE ? OR r.distilled_md LIKE ? OR r.scenarios LIKE ? OR r.tags LIKE ?)`,
      );
      params.push(likePattern, likePattern, likePattern, likePattern, likePattern);
    }
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `
    SELECT r.*
    FROM resources r
    ${whereSql}
    ORDER BY r.updated_at DESC
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);

  const { results } = await db.prepare(sql).bind(...params).all<ResourceRow>();
  return (results ?? []).map((row) => toResourceSummary(row, isAdmin));
}

export async function listScenarios(
  db: D1Database,
  includePrivate: boolean,
): Promise<Array<{ scenario: string; count: number }>> {
  const whereClause = includePrivate ? '' : `WHERE r.distilled_visibility = 'public'`;
  const sql = `
    SELECT je.value AS scenario, COUNT(*) AS count
    FROM resources r, json_each(r.scenarios) je
    ${whereClause}
    GROUP BY je.value
    ORDER BY count DESC, je.value ASC
  `;
  const { results } = await db
    .prepare(sql)
    .all<{ scenario: string; count: number }>();
  return results ?? [];
}

export async function getResourceBySlug(
  db: D1Database,
  slug: string,
  opts: { includePrivate?: boolean; includeFull?: boolean } = {},
): Promise<ResourceDetail | null> {
  const isAdmin = Boolean(opts.includePrivate);
  const sql = isAdmin
    ? `SELECT * FROM resources WHERE slug = ? LIMIT 1`
    : `SELECT * FROM resources WHERE slug = ? AND distilled_visibility = 'public' LIMIT 1`;

  const row = await db.prepare(sql).bind(slug).first<ResourceRow>();
  if (!row) return null;

  let fullMd: string | null | undefined = undefined;
  if (opts.includeFull) {
    const allowFull = isAdmin || row.raw_visibility === 'public';
    if (allowFull) {
      const body = await db
        .prepare(`SELECT full_md FROM resource_bodies WHERE resource_id = ? LIMIT 1`)
        .bind(row.id)
        .first<{ full_md: string }>();
      fullMd = body?.full_md ?? null;
    } else {
      fullMd = null;
    }
  }

  return toResourceDetail(row, isAdmin, fullMd);
}

export interface UpsertResourceInput {
  slug: string;
  title: string;
  source_type?: SourceType;
  storage_type?: StorageType;
  raw_url?: string | null;
  scenarios?: string[];
  tags?: string[];
  delta_summary?: string;
  distilled_md?: string;
  full_md?: string;
  status?: ResourceStatus;
  raw_visibility?: Visibility;
  distilled_visibility?: Visibility;
}

export async function upsertResource(
  db: D1Database,
  input: UpsertResourceInput,
): Promise<{ resource: ResourceDetail; created: boolean }> {
  const now = new Date().toISOString();
  const existing = await db
    .prepare(`SELECT * FROM resources WHERE slug = ? LIMIT 1`)
    .bind(input.slug)
    .first<ResourceRow>();

  const scenariosJson = JSON.stringify(
    input.scenarios !== undefined
      ? normalizeStringList(input.scenarios)
      : existing
        ? parseStringArray(existing.scenarios)
        : [],
  );
  const tagsJson = JSON.stringify(
    input.tags !== undefined
      ? normalizeStringList(input.tags)
      : existing
        ? parseStringArray(existing.tags)
        : [],
  );

  let resourceId: string;
  let created = false;

  if (!existing) {
    created = true;
    resourceId = crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO resources (
          id, slug, title, source_type, storage_type, raw_url,
          scenarios, tags, delta_summary, distilled_md,
          status, raw_visibility, distilled_visibility,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        resourceId,
        input.slug,
        input.title,
        input.source_type ?? 'pdf',
        input.storage_type ?? (input.raw_url ? 'external' : 'none'),
        input.raw_url ?? null,
        scenariosJson,
        tagsJson,
        input.delta_summary ?? '',
        input.distilled_md ?? '',
        input.status ?? (input.distilled_md ? 'distilled' : 'raw'),
        input.raw_visibility ?? 'private',
        input.distilled_visibility ?? 'public',
        now,
        now,
      )
      .run();
  } else {
    resourceId = existing.id;
    await db
      .prepare(
        `UPDATE resources
         SET title = ?,
             source_type = ?,
             storage_type = ?,
             raw_url = ?,
             scenarios = ?,
             tags = ?,
             delta_summary = ?,
             distilled_md = ?,
             status = ?,
             raw_visibility = ?,
             distilled_visibility = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .bind(
        input.title ?? existing.title,
        input.source_type ?? existing.source_type,
        input.storage_type ?? existing.storage_type,
        input.raw_url !== undefined ? input.raw_url : existing.raw_url,
        scenariosJson,
        tagsJson,
        input.delta_summary !== undefined ? input.delta_summary : existing.delta_summary,
        input.distilled_md !== undefined ? input.distilled_md : existing.distilled_md,
        input.status ?? existing.status,
        input.raw_visibility ?? existing.raw_visibility,
        input.distilled_visibility ?? existing.distilled_visibility,
        now,
        resourceId,
      )
      .run();
  }

  if (input.full_md !== undefined) {
    await db
      .prepare(
        `INSERT INTO resource_bodies (resource_id, full_md, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(resource_id) DO UPDATE SET
           full_md = excluded.full_md,
           updated_at = excluded.updated_at`,
      )
      .bind(resourceId, input.full_md, now)
      .run();
  }

  const detail = await getResourceBySlug(db, input.slug, {
    includePrivate: true,
    includeFull: input.full_md !== undefined,
  });
  if (!detail) {
    throw new Error('Failed to load resource after upsert');
  }
  return { resource: detail, created };
}

export async function deleteResourceBySlug(db: D1Database, slug: string): Promise<boolean> {
  const result = await db.prepare(`DELETE FROM resources WHERE slug = ?`).bind(slug).run();
  return (result.meta.changes ?? 0) > 0;
}

export interface CreateRevisionInput {
  slug: string;
  author: string;
  kind?: RevisionKind;
  patch_md: string;
  reason?: string;
}

export async function createRevision(
  db: D1Database,
  input: CreateRevisionInput,
): Promise<RevisionWithSlug | null> {
  const resource = await db
    .prepare(`SELECT id, slug, title FROM resources WHERE slug = ? LIMIT 1`)
    .bind(input.slug)
    .first<{ id: string; slug: string; title: string }>();
  if (!resource) return null;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const kind: RevisionKind = input.kind ?? 'supplement';

  await db
    .prepare(
      `INSERT INTO revisions (id, resource_id, author, kind, patch_md, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .bind(id, resource.id, input.author, kind, input.patch_md, input.reason ?? '', now)
    .run();

  return {
    id,
    resource_id: resource.id,
    resource_slug: resource.slug,
    resource_title: resource.title,
    author: input.author,
    kind,
    patch_md: input.patch_md,
    reason: input.reason ?? '',
    status: 'pending',
    created_at: now,
    reviewed_at: null,
  };
}

export async function listRevisions(
  db: D1Database,
  opts: { status?: RevisionStatus; slug?: string; limit?: number } = {},
): Promise<RevisionWithSlug[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (opts.status) {
    conditions.push(`rev.status = ?`);
    params.push(opts.status);
  }
  if (opts.slug) {
    conditions.push(`res.slug = ?`);
    params.push(opts.slug);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  params.push(limit);

  const sql = `
    SELECT rev.*, res.slug AS resource_slug, res.title AS resource_title
    FROM revisions rev
    JOIN resources res ON res.id = rev.resource_id
    ${whereSql}
    ORDER BY rev.created_at DESC
    LIMIT ?
  `;
  const { results } = await db.prepare(sql).bind(...params).all<RevisionWithSlug>();
  return results ?? [];
}

export async function reviewRevision(
  db: D1Database,
  revisionId: string,
  decision: 'approved' | 'rejected',
  opts: { promoteToCurated?: boolean; mergedDistilledMd?: string } = {},
): Promise<{ revision: RevisionRow; resource: ResourceDetail } | null> {
  const rev = await db
    .prepare(`SELECT * FROM revisions WHERE id = ? LIMIT 1`)
    .bind(revisionId)
    .first<RevisionRow>();
  if (!rev) return null;

  const resource = await db
    .prepare(`SELECT * FROM resources WHERE id = ? LIMIT 1`)
    .bind(rev.resource_id)
    .first<ResourceRow>();
  if (!resource) return null;

  const now = new Date().toISOString();

  if (decision === 'approved') {
    let nextDistilled = opts.mergedDistilledMd;
    if (nextDistilled === undefined) {
      if (rev.kind === 'replace') {
        nextDistilled = rev.patch_md;
      } else {
        const prefix = resource.distilled_md.trim();
        const header =
          rev.kind === 'conflict'
            ? `### 观点分歧 / 补充 (${now.slice(0, 10)}, by ${rev.author})`
            : `### 修订补充 (${now.slice(0, 10)}, by ${rev.author})`;
        const reasonLine = rev.reason ? `> 背景：${rev.reason}\n\n` : '';
        const block = `${header}\n\n${reasonLine}${rev.patch_md.trim()}`;
        nextDistilled = prefix ? `${prefix}\n\n---\n\n${block}` : block;
      }
    }

    const nextStatus: ResourceStatus =
      opts.promoteToCurated || rev.kind === 'promote'
        ? 'curated'
        : resource.status === 'raw'
          ? 'distilled'
          : resource.status;

    await db.batch([
      db
        .prepare(`UPDATE resources SET distilled_md = ?, status = ?, updated_at = ? WHERE id = ?`)
        .bind(nextDistilled, nextStatus, now, resource.id),
      db
        .prepare(`UPDATE revisions SET status = 'approved', reviewed_at = ? WHERE id = ?`)
        .bind(now, rev.id),
    ]);
  } else {
    await db
      .prepare(`UPDATE revisions SET status = 'rejected', reviewed_at = ? WHERE id = ?`)
      .bind(now, rev.id)
      .run();
  }

  const updatedRev = await db
    .prepare(`SELECT * FROM revisions WHERE id = ? LIMIT 1`)
    .bind(rev.id)
    .first<RevisionRow>();
  const updatedRes = await getResourceBySlug(db, resource.slug, { includePrivate: true });
  if (!updatedRev || !updatedRes) return null;

  return { revision: updatedRev, resource: updatedRes };
}

export async function renderLlmsTxt(
  db: D1Database,
  origin: string,
  title: string,
  description: string,
): Promise<string> {
  const resources = await searchResources(db, { includePrivate: false, limit: 100 });
  const scenarios = await listScenarios(db, false);

  const lines: string[] = [
    `# ${title}`,
    '',
    `> ${description}`,
    '',
    '## Endpoints',
    `- Full catalog JSON: ${origin}/api/resources`,
    `- Scenarios JSON: ${origin}/api/scenarios`,
    `- Remote MCP (read-only Streamable HTTP): ${origin}/mcp`,
    '',
  ];

  if (scenarios.length > 0) {
    lines.push('## Scenarios');
    for (const s of scenarios) {
      lines.push(`- ${s.scenario} (${s.count}): ${origin}/api/resources?scenario=${encodeURIComponent(s.scenario)}`);
    }
    lines.push('');
  }

  lines.push(`## Resources (${resources.length})`);
  if (resources.length === 0) {
    lines.push('- (No public resources yet)');
  } else {
    for (const r of resources) {
      const sc = r.scenarios.length > 0 ? `[${r.scenarios.join(', ')}] ` : '';
      const delta = r.delta_summary ? ` — ${r.delta_summary}` : '';
      lines.push(`- [${r.title}](${origin}/api/resources/${r.slug}) (${r.status}) ${sc}${delta}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}
