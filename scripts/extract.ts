import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';

function usage(): never {
  console.error(`Usage:
  pnpm extract <path/to/file.pdf> [--out <output.md>]

Examples:
  pnpm extract ./inbox/resume-guide.pdf
  pnpm extract "D:\\求职资料\\简历攻略.pdf" --out ./inbox/extracted/resume-guide.md`);
  process.exit(1);
}

async function main() {
  const argv = process.argv.slice(2);
  let inputPath = '';
  let outPath = '';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') usage();
    if (arg === '--out' || arg === '-o') {
      outPath = argv[i + 1] || '';
      if (!outPath) usage();
      i++;
      continue;
    }
    if (!inputPath && !arg.startsWith('--')) {
      inputPath = arg;
    }
  }

  if (!inputPath) usage();

  const absInput = resolve(inputPath);
  const ext = extname(absInput).toLowerCase();
  let markdown = '';

  if (ext === '.pdf') {
    const data = new Uint8Array(readFileSync(absInput));
    const pdf = await getDocumentProxy(data);
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(text) ? text : [String(text ?? '')];
    const body = pages
      .map((pageText, idx) => `## Page ${idx + 1}\n\n${pageText.trim()}`)
      .join('\n\n---\n\n');
    markdown = `<!-- source: ${basename(absInput)} (${totalPages} pages) -->\n\n${body}\n`;
  } else {
    markdown = readFileSync(absInput, 'utf8');
  }

  if (outPath) {
    const absOut = resolve(outPath);
    mkdirSync(dirname(absOut), { recursive: true });
    writeFileSync(absOut, markdown, 'utf8');
    console.log(`Extracted ${markdown.length} chars -> ${absOut}`);
  } else {
    process.stdout.write(markdown);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
