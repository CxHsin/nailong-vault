import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';

interface Args {
  file?: string;
  distilled?: string;
  slug?: string;
  title?: string;
  scenarios: string[];
  tags: string[];
  deltaSummary: string;
  sourceType?: 'pdf' | 'markdown' | 'web' | 'note';
  storageType: 'none' | 'github_release' | 'external' | 'r2';
  rawUrl?: string;
  status?: 'raw' | 'distilled' | 'curated';
  rawVisibility: 'public' | 'private';
  distilledVisibility: 'public' | 'private';
  url: string;
  token: string;
  autoDistill: boolean;
  dryRun: boolean;
}

interface DistillOutput {
  title?: string;
  scenarios?: string[];
  tags?: string[];
  delta_summary?: string;
  distilled_md?: string;
}

function usage(): never {
  console.error(`Usage:
  VAULT_URL=http://127.0.0.1:8787 VAULT_TOKEN=... pnpm ingest \\
    --file ./resume-guide.pdf \\
    [--distilled ./cards/resume-checklist.md] \\
    [--auto-distill] \\
    [--slug resume-checklist] \\
    [--title "简历高分自查清单"] \\
    [--scenarios "改简历,求职准备"] \\
    [--tags "简历,面试"] \\
    [--delta "把常见功能清单写法改成 20 秒可读的业务闭环表达"] \\
    [--raw-url https://github.com/CxHsin/nailong-vault/releases/download/v1/guide.pdf] \\
    [--source-type pdf|markdown|web|note] \\
    [--status raw|distilled|curated] \\
    [--raw-visibility private|public] \\
    [--distilled-visibility public|private] \\
    [--dry-run]

Auto-distill environment variables (when --auto-distill is set):
  OPENAI_API_KEY   OpenAI-compatible API key
  OPENAI_BASE_URL  Optional base URL (default: https://api.openai.com/v1)
  OPENAI_MODEL     Optional model name (default: gpt-4o-mini)`);
  process.exit(1);
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `res-${Date.now().toString(36)}`
  );
}

function parseArgs(argv: string[]): Args {
  const map = new Map<string, string>();
  let dryRun = false;
  let autoDistill = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg === '--auto-distill') {
      autoDistill = true;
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
  const url = (map.get('url') || process.env.VAULT_URL || 'http://127.0.0.1:8787').replace(
    /\/+$/,
    '',
  );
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
    sourceType: map.get('source-type') as Args['sourceType'] | undefined,
    storageType:
      (map.get('storage-type') as Args['storageType']) || (rawUrl ? 'github_release' : 'none'),
    rawUrl,
    status: map.get('status') as Args['status'],
    rawVisibility: (map.get('raw-visibility') as Args['rawVisibility']) || 'private',
    distilledVisibility: (map.get('distilled-visibility') as Args['distilledVisibility']) || 'public',
    url,
    token,
    autoDistill,
    dryRun,
  };
}

async function loadSourceFile(filePath: string): Promise<{ text: string; isPdf: boolean }> {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.pdf') {
    const data = new Uint8Array(readFileSync(filePath));
    const pdf = await getDocumentProxy(data);
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [String(text ?? '')];
    const formatted = pages
      .map((pageText, idx) => `## Page ${idx + 1}\n\n${pageText.trim()}`)
      .join('\n\n---\n\n');
    return {
      text: `<!-- extracted from PDF (${totalPages} pages) -->\n\n${formatted}`,
      isPdf: true,
    };
  }
  return {
    text: readFileSync(filePath, 'utf8'),
    isPdf: false,
  };
}

async function fetchExistingCatalog(vaultUrl: string): Promise<string> {
  try {
    const res = await fetch(`${vaultUrl}/llms.txt`);
    if (!res.ok) return '';
    return (await res.text()).slice(0, 4000);
  } catch {
    return '';
  }
}

async function autoDistillWithLlm(opts: {
  sourceText: string;
  titleHint: string;
  existingCatalog: string;
}): Promise<DistillOutput> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('--auto-distill requires OPENAI_API_KEY to be set.');
  }
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  const systemPrompt = [
    'You distill multi-domain reference documents (AI tech, software engineering, product thinking, career, personal growth) into high-signal, reusable knowledge cards for both humans and AI agents.',
    'Return STRICT JSON with keys: title (string), scenarios (string[] of 1-3 items in Chinese where the FIRST item MUST be one of the fixed top-level domains: "AI技术", "工程开发", "产品", "求职", "个人提升", followed by 0-2 concrete trigger scenarios reusing existing catalog scenario names whenever possible), tags (string[] of 2-5 concise tags), delta_summary (one Chinese sentence explaining unique incremental value vs existing catalog), distilled_md (structured Markdown adapted to the topic: for AI技术/工程开发 use 核心原理与机制 + 关键取舍(Trade-off) + 适用与失效边界 + 落地检查项; for 产品/个人提升 use 核心心智模型 + 关键案例与反例 + 触发动作; for 求职/实操攻略 use 核心判断标准/Checklist + 常见反例与避坑 + 可复用模板).',
    'Never fabricate facts not present in the source. Strip personal PII. Do not wrap JSON in markdown fences.',
  ].join(' ');

  const userPrompt = [
    `Title hint: ${opts.titleHint}`,
    opts.existingCatalog ? `Existing vault catalog (for incremental delta comparison):\n${opts.existingCatalog}` : '',
    `Source text (truncated to 30000 chars):\n${opts.sourceText.slice(0, 30000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM distill request failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content?.trim() || '';
  const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as DistillOutput;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  let fullMd: string | undefined;
  let inferredSourceType: 'pdf' | 'markdown' = 'markdown';

  if (args.file) {
    const loaded = await loadSourceFile(args.file);
    fullMd = loaded.text;
    inferredSourceType = loaded.isPdf ? 'pdf' : 'markdown';
  }

  let distilledMd = args.distilled ? readFileSync(args.distilled, 'utf8') : undefined;
  let title = args.title || 'Untitled';
  let scenarios = args.scenarios;
  let tags = args.tags;
  let deltaSummary = args.deltaSummary;

  if (args.autoDistill) {
    const sourceForDistill = fullMd || distilledMd || '';
    if (!sourceForDistill.trim()) {
      throw new Error('Nothing to distill: source content is empty.');
    }
    const existingCatalog = await fetchExistingCatalog(args.url);
    const ai = await autoDistillWithLlm({
      sourceText: sourceForDistill,
      titleHint: title,
      existingCatalog,
    });
    if (!args.title && ai.title) title = ai.title;
    if (scenarios.length === 0 && Array.isArray(ai.scenarios)) scenarios = ai.scenarios;
    if (tags.length === 0 && Array.isArray(ai.tags)) tags = ai.tags;
    if (!deltaSummary && ai.delta_summary) deltaSummary = ai.delta_summary;
    if (!distilledMd && ai.distilled_md) distilledMd = ai.distilled_md;
  }

  const payload = {
    slug: args.slug,
    title,
    source_type: args.sourceType || inferredSourceType,
    storage_type: args.storageType,
    raw_url: args.rawUrl ?? null,
    scenarios,
    tags,
    delta_summary: deltaSummary,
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
