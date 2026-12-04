import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';

interface Args {
  file?: string;
  distilled?: string;
  slug?: string;
  title?: string;
  scenarios: string[];
  tags: string[];
  deltaSummary: string;
  sourceType: 'pdf' | 'markdown' | 'web' | 'note';
  storageType: 'none' | 'github_release' | 'external' | 'r2';
  rawUrl?: string;
  status?: 'raw' | 'distilled' | 'curated';
  rawVisibility: 'public' | 'private';
  distilledVisibility: 'public' | 'private';
  url: string;
  token: string;
  dryRun: boolean;
}

function usage(): never {
  console.error(`Usage:
  VAULT_URL=http://127.0.0.1:8787 VAULT_TOKEN=... pnpm ingest \\
    --slug resume-checklist \\
    --title "简历高分自查清单" \\
    --scenarios "改简历,求职准备" \\
    --tags "简历,面试" \\
    --delta "把常见功能清单写法改成 20 秒可读的业务闭环表达" \\
    --distilled ./cards/resume-checklist.md \\
    [--file ./parsed/resume-guide.md] \\
    [--raw-url https://github.com/CxHsin/nailong-vault/releases/download/v1/guide.pdf] \\
    [--source-type pdf|markdown|web|note] \\
    [--status raw|distilled|curated] \\
    [--raw-visibility private|public] \\
    [--distilled-visibility public|private] \\
    [--dry-run]`);
  process.exit(1);
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'resource';
}

function parseArgs(argv: string[]): Args {
  const map = new Map<string, string>();
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') usage();
    if (arg.startsWith('--')) {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        console.error(`Missing value for ${arg}`);
        usage();
      }
      map.set(arg.slice(2), next);
      i++;
    }
  }

  const file = map.get('file');
  const distilled = map.get('distilled');
  if (!file && !distilled) {
    console.error('Error: at least one of --distilled or --file is required.');
    usage();
  }

  const baseName = basename(distilled || file || 'resource', extname(distilled || file || ''));
  const rawUrl = map.get('raw-url');
  const url = (map.get('url') || process.env.VAULT_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
  const token = map.get('token') || process.env.VAULT_TOKEN || '';

  return {
    file,
    distilled,
    slug: map.get('slug') || slugify(baseName),
    title: map.get('title') || baseName,
    scenarios: (map.get('scenarios') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    tags: (map.get('tags') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    deltaSummary: map.get('delta') || '',
    sourceType: (map.get('source-type') as Args['sourceType']) || 'markdown',
    storageType: (map.get('storage-type') as Args['storageType']) || (rawUrl ? 'github_release' : 'none'),
    rawUrl,
    status: map.get('status') as Args['status'],
    rawVisibility: (map.get('raw-visibility') as Args['rawVisibility']) || 'private',
    distilledVisibility: (map.get('distilled-visibility') as Args['distilledVisibility']) || 'public',
    url,
    token,
    dryRun,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const distilledMd = args.distilled ? readFileSync(args.distilled, 'utf8') : undefined;
  const fullMd = args.file ? readFileSync(args.file, 'utf8') : undefined;

  const payload = {
    slug: args.slug,
    title: args.title,
    source_type: args.sourceType,
    storage_type: args.storageType,
    raw_url: args.rawUrl ?? null,
    scenarios: args.scenarios,
    tags: args.tags,
    delta_summary: args.deltaSummary,
    ...(distilledMd !== undefined ? { distilled_md: distilledMd } : {}),
    ...(fullMd !== undefined ? { full_md: fullMd } : {}),
    ...(args.status ? { status: args.status } : {}),
    raw_visibility: args.rawVisibility,
    distilled_visibility: args.distilledVisibility,
  };

  if (args.dryRun) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  if (!args.token) {
    console.error('Error: VAULT_TOKEN (or --token) is required unless --dry-run is set.');
    process.exit(1);
  }

  const res = await fetch(`${args.url}/api/admin/resources`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${args.token}`,
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Ingest failed (${res.status}):`, JSON.stringify(body, null, 2));
    process.exit(1);
  }

  console.log(JSON.stringify(body, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
