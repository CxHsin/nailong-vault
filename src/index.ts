import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import {
  createRevision,
  deleteResourceBySlug,
  getResourceBySlug,
  listRevisions,
  listScenarios,
  renderLlmsTxt,
  reviewRevision,
  searchResources,
  upsertResource,
} from './db';
import { handleMcpRequest } from './mcp';
import { renderAdminPage, renderHomePage, renderResourcePage } from './ui';
import type { Env, ResourceStatus, RevisionStatus } from './types';

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function isAuthorized(authHeader: string | undefined, env: Env): boolean {
  const expected = env.ADMIN_TOKEN?.trim();
  if (!expected) return false;
  const provided = extractBearerToken(authHeader);
  if (!provided || provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

function requireAdminMiddleware() {
  return async (c: { req: { header: (name: string) => string | undefined }; env: Env; json: Function }, next: () => Promise<void>) => {
    if (!c.env.ADMIN_TOKEN?.trim()) {
      return c.json({ error: 'ADMIN_TOKEN is not configured on this Worker' }, 503);
    }
    if (!isAuthorized(c.req.header('Authorization'), c.env)) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    await next();
  };
}

const upsertResourceSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case ASCII'),
  title: z.string().min(1).max(200),
  source_type: z.enum(['pdf', 'markdown', 'web', 'note']).optional(),
  storage_type: z.enum(['none', 'github_release', 'external', 'r2']).optional(),
  raw_url: z.string().url().nullable().optional(),
  scenarios: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  delta_summary: z.string().max(1000).optional(),
  distilled_md: z.string().optional(),
  full_md: z.string().optional(),
  status: z.enum(['raw', 'distilled', 'curated']).optional(),
  raw_visibility: z.enum(['public', 'private']).optional(),
  distilled_visibility: z.enum(['public', 'private']).optional(),
});

const createRevisionSchema = z.object({
  slug: z.string().min(1),
  author: z.string().min(1).max(80).default('agent:default'),
  kind: z.enum(['supplement', 'replace', 'fix', 'conflict', 'promote']).default('supplement'),
  patch_md: z.string().min(1),
  reason: z.string().max(1000).optional(),
});

const approveRevisionSchema = z
  .object({
    promote_to_curated: z.boolean().optional(),
    merged_distilled_md: z.string().optional(),
  })
  .optional();

// Web UI & JSON root overview
app.get('/', async (c) => {
  const origin = new URL(c.req.url).origin;
  const siteTitle = c.env.SITE_TITLE || 'Nailong Vault';
  const siteDescription =
    c.env.SITE_DESCRIPTION || 'Curated local-first knowledge vault for humans & AI agents';

  const accept = c.req.header('Accept') || '';
  if (c.req.query('format') === 'json' || (accept.includes('application/json') && !accept.includes('text/html'))) {
    return c.json({
      name: siteTitle,
      description: siteDescription,
      endpoints: {
        llms_txt: `${origin}/llms.txt`,
        resources: `${origin}/api/resources`,
        scenarios: `${origin}/api/scenarios`,
        mcp_public: `${origin}/mcp`,
        mcp_admin: `${origin}/mcp/admin`,
      },
    });
  }

  const query = c.req.query('q') || '';
  const scenario = c.req.query('scenario') || '';
  const [scenarios, items] = await Promise.all([
    listScenarios(c.env.DB, false),
    searchResources(c.env.DB, {
      q: query || undefined,
      scenario: scenario || undefined,
      includePrivate: false,
      limit: 50,
    }),
  ]);

  return c.html(
    renderHomePage({
      siteTitle,
      siteDescription,
      origin,
      query,
      activeScenario: scenario,
      scenarios,
      items,
    }),
  );
});

app.get('/r/:slug', async (c) => {
  const siteTitle = c.env.SITE_TITLE || 'Nailong Vault';
  const siteDescription =
    c.env.SITE_DESCRIPTION || 'Curated local-first knowledge vault for humans & AI agents';
  const slug = c.req.param('slug');
  const resource = await getResourceBySlug(c.env.DB, slug, {
    includePrivate: false,
    includeFull: true,
  });
  if (!resource) {
    return c.text('Resource not found', 404);
  }
  return c.html(renderResourcePage({ siteTitle, siteDescription, resource }));
});

app.get('/admin', (c) => {
  const siteTitle = c.env.SITE_TITLE || 'Nailong Vault';
  const siteDescription =
    c.env.SITE_DESCRIPTION || 'Curated local-first knowledge vault for humans & AI agents';
  return c.html(renderAdminPage({ siteTitle, siteDescription }));
});

app.get('/health', async (c) => {
  await c.env.DB.prepare('SELECT 1').first();
  return c.json({ ok: true, time: new Date().toISOString() });
});

// Lightweight agent catalog
app.get('/llms.txt', async (c) => {
  const origin = new URL(c.req.url).origin;
  const text = await renderLlmsTxt(
    c.env.DB,
    origin,
    c.env.SITE_TITLE || 'Nailong Vault',
    c.env.SITE_DESCRIPTION || 'Curated local-first knowledge vault for humans & AI agents',
  );
  return c.text(text, 200, { 'Content-Type': 'text/plain; charset=utf-8' });
});

// Public read-only API
app.get('/api/scenarios', async (c) => {
  const scenarios = await listScenarios(c.env.DB, false);
  return c.json({ scenarios });
});

app.get('/api/resources', async (c) => {
  const q = c.req.query('q');
  const scenario = c.req.query('scenario');
  const tag = c.req.query('tag');
  const status = c.req.query('status') as ResourceStatus | undefined;
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : 30;
  const offset = c.req.query('offset') ? Number(c.req.query('offset')) : 0;

  if (status && !['raw', 'distilled', 'curated'].includes(status)) {
    return c.json({ error: 'Invalid status filter' }, 400);
  }

  const items = await searchResources(c.env.DB, {
    q,
    scenario,
    tag,
    status,
    limit: Number.isFinite(limit) ? limit : 30,
    offset: Number.isFinite(offset) ? offset : 0,
    includePrivate: false,
  });
  return c.json({ count: items.length, items });
});

app.get('/api/resources/:slug', async (c) => {
  const slug = c.req.param('slug');
  const includeFull = c.req.query('full') === '1' || c.req.query('full') === 'true';
  const resource = await getResourceBySlug(c.env.DB, slug, {
    includePrivate: false,
    includeFull,
  });
  if (!resource) {
    return c.json({ error: 'Resource not found' }, 404);
  }
  return c.json({ resource });
});

// Public Remote MCP (read-only)
app.all('/mcp', async (c) => {
  return handleMcpRequest(c.req.raw, c.env, false);
});

// Admin Remote MCP (includes private read + propose_revision)
app.use('/mcp/admin', requireAdminMiddleware());
app.all('/mcp/admin', async (c) => {
  return handleMcpRequest(c.req.raw, c.env, true);
});

// Admin REST API
app.use('/api/admin/*', requireAdminMiddleware());

app.get('/api/admin/resources', async (c) => {
  const q = c.req.query('q');
  const scenario = c.req.query('scenario');
  const tag = c.req.query('tag');
  const status = c.req.query('status') as ResourceStatus | undefined;
  const limit = c.req.query('limit') ? Number(c.req.query('limit')) : 50;
  const offset = c.req.query('offset') ? Number(c.req.query('offset')) : 0;

  const items = await searchResources(c.env.DB, {
    q,
    scenario,
    tag,
    status,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
    includePrivate: true,
  });
  return c.json({ count: items.length, items });
});

app.get('/api/admin/resources/:slug', async (c) => {
  const slug = c.req.param('slug');
  const includeFull = c.req.query('full') !== '0';
  const resource = await getResourceBySlug(c.env.DB, slug, {
    includePrivate: true,
    includeFull,
  });
  if (!resource) {
    return c.json({ error: 'Resource not found' }, 404);
  }
  return c.json({ resource });
});

app.post('/api/admin/resources', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = upsertResourceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.flatten() }, 400);
  }
  const { resource, created } = await upsertResource(c.env.DB, parsed.data);
  return c.json({ ok: true, created, resource }, created ? 201 : 200);
});

app.delete('/api/admin/resources/:slug', async (c) => {
  const deleted = await deleteResourceBySlug(c.env.DB, c.req.param('slug'));
  if (!deleted) {
    return c.json({ error: 'Resource not found' }, 404);
  }
  return c.json({ ok: true });
});

app.get('/api/admin/revisions', async (c) => {
  const status = c.req.query('status') as RevisionStatus | undefined;
  const slug = c.req.query('slug');
  if (status && !['pending', 'approved', 'rejected'].includes(status)) {
    return c.json({ error: 'Invalid revision status' }, 400);
  }
  const revisions = await listRevisions(c.env.DB, { status, slug });
  return c.json({ count: revisions.length, revisions });
});

app.post('/api/admin/revisions', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createRevisionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.flatten() }, 400);
  }
  const revision = await createRevision(c.env.DB, parsed.data);
  if (!revision) {
    return c.json({ error: `Resource not found: ${parsed.data.slug}` }, 404);
  }
  return c.json({ ok: true, revision }, 201);
});

app.post('/api/admin/revisions/:id/approve', async (c) => {
  const rawBody = await c.req.json().catch(() => undefined);
  const parsed = approveRevisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', details: parsed.error.flatten() }, 400);
  }
  const result = await reviewRevision(c.env.DB, c.req.param('id'), 'approved', {
    promoteToCurated: parsed.data?.promote_to_curated,
    mergedDistilledMd: parsed.data?.merged_distilled_md,
  });
  if (!result) {
    return c.json({ error: 'Revision not found' }, 404);
  }
  return c.json({ ok: true, ...result });
});

app.post('/api/admin/revisions/:id/reject', async (c) => {
  const result = await reviewRevision(c.env.DB, c.req.param('id'), 'rejected');
  if (!result) {
    return c.json({ error: 'Revision not found' }, 404);
  }
  return c.json({ ok: true, ...result });
});

export default app;
