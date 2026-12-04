# Nailong Vault — Agent Workflow Instructions

This repository manages **Nailong Vault** (Cloudflare Workers + D1 + FTS5 + Remote MCP).
Production URL: `https://nailong-vault.cs1284196.workers.dev`

## Hard Boundaries (Must Follow)

1. **Never commit private files or secrets**:
   - `inbox/`, `.dev.vars`, and `.env*` are gitignored. Never `git add -f` raw PDFs, personal resumes, screenshots, or tokens.
   - Never expose private source files to public endpoints. Unless the user explicitly asks to make the raw file public, always pass `--raw-visibility private`.
2. **Distill instead of dumping raw text**:
   - `distilled_md` must be structured, high-signal, and reusable by both humans and AI agents:
     - **核心判断标准 / Checklist**
     - **常见反例与避坑**
     - **可直接复用的模板或执行步骤**
   - Strip personal PII (phone numbers, private emails, IDs, sensitive compensation details) from `distilled_md` when `distilled_visibility=public`.
   - Never fabricate facts not present in the source material.
3. **Deduplicate before ingesting**:
   - Always check existing entries first via `curl -s "$VAULT_URL/llms.txt"` (or `/api/admin/resources` with Bearer token).
   - If an existing slug already covers the same topic:
     - Do **not** create a near-duplicate slug.
     - Extract only the **incremental delta** (new rules, better examples, or conflicting viewpoints) and submit a draft revision to `POST $VAULT_URL/api/admin/revisions` (or update the existing slug if the user asked for a direct overwrite).

## Standard Local Ingest Flow (Windows / macOS / Linux)

Prerequisite environment variables (read from shell env or local `.dev.vars`, never commit):
- `VAULT_URL` (default: `https://nailong-vault.cs1284196.workers.dev`)
- `VAULT_TOKEN` (equals `ADMIN_TOKEN`)

When the user drops files into `inbox/` or provides a local file path (e.g. `D:\...`):

1. **Extract text from PDF**:
   ```bash
   pnpm extract "<path-to-pdf>" --out ./inbox/extracted/<name>.md
   ```
   - If extracted text is nearly empty (scanned/image-only PDF), inspect pages visually if supported or tell the user OCR/screenshots are needed instead of guessing.
2. **Check existing vault catalog**:
   ```bash
   curl -s "$VAULT_URL/llms.txt"
   ```
3. **Write distilled card** to `./inbox/cards/<slug>.md` following the structure above.
   - Pick a clean kebab-case ASCII `slug` (e.g. `resume-project-loop`).
   - Pick 1–3 concrete Chinese trigger scenarios (`scenarios`), e.g. `改简历`, `面试复盘`, `系统设计`, `AI评测`.
   - Write a crisp one-line `delta_summary` explaining what unique value this adds.
4. **Push to Vault**:
   ```bash
   pnpm ingest \
     --slug "<kebab-slug>" \
     --title "<中文标题>" \
     --scenarios "场景1,场景2" \
     --tags "标签1,标签2" \
     --delta "<一句话增量价值>" \
     --distilled ./inbox/cards/<slug>.md \
     --file ./inbox/extracted/<name>.md \
     --source-type pdf \
     --raw-visibility private \
     --distilled-visibility public
   ```
   - If the resource already exists and you are adding incremental notes/conflicts, prefer proposing a draft revision (`POST /api/admin/revisions`) so the owner can review it in `/admin`.
5. **Verify**:
   - Confirm HTTP 200/201 response and summarize the created/updated slug, public URL (`/r/<slug>`), scenarios, and `delta_summary` back to the user.
