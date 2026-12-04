import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import {
  createRevision,
  getResourceBySlug,
  listScenarios,
  searchResources,
} from './db';
import type { Env } from './types';

function createVaultMcpServer(env: Env, isAdmin: boolean): McpServer {
  const server = new McpServer({
    name: isAdmin ? 'nailong-vault-admin' : 'nailong-vault',
    version: '0.1.0',
  });

  server.tool(
    'list_scenarios',
    'List available knowledge scenarios and resource counts in Nailong Vault.',
    {},
    async () => {
      const scenarios = await listScenarios(env.DB, isAdmin);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ scenarios }, null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'search_vault',
    'Search distilled resources by keyword, scenario, tag, or status. Returns lightweight summaries first.',
    {
      query: z.string().optional().describe('Keyword or phrase to search in title, delta summary, or distilled notes'),
      scenario: z.string().optional().describe('Exact scenario tag, e.g. 改简历 or AI评测面试'),
      tag: z.string().optional().describe('Exact topic tag'),
      status: z.enum(['raw', 'distilled', 'curated']).optional().describe('Filter by refinement status'),
      limit: z.number().int().min(1).max(50).optional().describe('Max results to return (default 20)'),
    },
    async (args) => {
      const items = await searchResources(env.DB, {
        q: args.query,
        scenario: args.scenario,
        tag: args.tag,
        status: args.status,
        limit: args.limit ?? 20,
        includePrivate: isAdmin,
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ count: items.length, items }, null, 2),
          },
        ],
      };
    },
  );

  server.tool(
    'get_resource',
    'Fetch the distilled checklist/rubric for a resource by slug. Optionally include full parsed markdown.',
    {
      slug: z.string().min(1).describe('Resource slug'),
      include_full: z
        .boolean()
        .optional()
        .describe('When true, also returns full_md from resource_bodies'),
    },
    async (args) => {
      const resource = await getResourceBySlug(env.DB, args.slug, {
        includePrivate: isAdmin,
        includeFull: Boolean(args.include_full),
      });
      if (!resource) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Resource not found: ${args.slug}` }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(resource, null, 2),
          },
        ],
      };
    },
  );

  if (isAdmin) {
    server.tool(
      'propose_revision',
      'Submit a draft revision patch for a resource. Drafts stay pending until approved by the owner.',
      {
        slug: z.string().min(1).describe('Target resource slug'),
        author: z.string().min(1).default('agent:default').describe('Author identifier, e.g. agent:akashic'),
        kind: z
          .enum(['supplement', 'replace', 'fix', 'conflict', 'promote'])
          .default('supplement')
          .describe('Revision type'),
        patch_md: z.string().min(1).describe('Proposed markdown content'),
        reason: z.string().optional().describe('Where this gap/conflict was discovered'),
      },
      async (args) => {
        const revision = await createRevision(env.DB, {
          slug: args.slug,
          author: args.author,
          kind: args.kind,
          patch_md: args.patch_md,
          reason: args.reason,
        });
        if (!revision) {
          return {
            isError: true,
            content: [{ type: 'text', text: `Resource not found: ${args.slug}` }],
          };
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ ok: true, revision }, null, 2),
            },
          ],
        };
      },
    );
  }

  return server;
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  isAdmin: boolean,
): Promise<Response> {
  const server = createVaultMcpServer(env, isAdmin);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
