# Nailong Vault — Agent Workflow Instructions

This repository manages **Nailong Vault** (Cloudflare Workers + D1 + FTS5 + Remote MCP).
Production URL: `https://nailong-vault.cs1284196.workers.dev`

Nailong Vault stores **multi-domain** distilled knowledge for both humans and AI agents — not only career/resume materials, but also AI technology, product thinking, software engineering, and personal growth.

## 1. Taxonomy & Anti-Drift Rules (Must Follow)

To keep the homepage pills and MCP retrieval clean across multiple domains:

- **Fixed Top-Level Domains (put exactly 1 as the FIRST item in `scenarios`)**:
  - `AI技术` — Agent, LLM, Harness, Eval, RAG, papers, model capabilities
  - `工程开发` — Architecture, backend/frontend, tooling, infra, debugging, open source
  - `产品` — Product thinking, PRD, UX, business models, user research, case studies
  - `求职` — Resumes, interviews, JD analysis, career strategy
  - `个人提升` — Learning methods, mental models, communication, decision-making, habits
- **Optional Specific Trigger Scenario (0–2 additional items in `scenarios`)**:
  - Always inspect existing scenarios in `$VAULT_URL/llms.txt` first and **reuse an existing scenario name** whenever it fits, instead of inventing synonyms (e.g. do not create both `简历优化` and `改简历`).
  - Keep total `scenarios` count to **1–3 items** (`[一级领域, 可选具体场景...]`).
- **Topic Tags (`tags`)**:
  - 2–5 concise keywords for finer retrieval (e.g. `Agent`, `MCP`, `STAR`, `评测`, `系统设计`).

## 2. Adaptive Distill Templates (Pick by Material Type)

Never dump raw text into `distilled_md`. Pick the template that fits the material:

### A. AI 技术 / 工程开发文章（原理、架构、论文、实践）
- **核心原理与机制**：解决什么根因问题、关键工作流程或架构拆解
- **关键取舍（Trade-off）**：为什么选 A 不选 B，收益与代价是什么
- **适用与失效边界**：什么场景该用、什么情况下不要硬套
- **可落地的检查项 / 代码或配置要点**

### B. 产品 / 个人提升文章（思维框架、方法论、案例复盘）
- **核心心智模型 / 判断框架**：剥离鸡汤与黑话后的底层逻辑
- **关键案例与反例**：支撑观点的真实案例，以及常见误区
- **触发动作（什么时候用上它）**：遇到什么具体情境时套用这套判断

### C. 求职 / 实操攻略（简历、面试、流程指南）
- **核心判断标准 / Checklist**：可逐条核对的硬标准
- **常见反例与避坑**：高频扣分点或错误姿势
- **可直接复用的模板 / 步骤**

> Cross-cutting materials may blend sections concisely, keeping signal density high.

## 3. Hard Boundaries

1. **Never commit private files or secrets**:
   - `inbox/`, `.dev.vars`, and `.env*` are gitignored. Never `git add -f` raw PDFs, personal resumes, screenshots, or tokens.
   - Unless the user explicitly asks to expose the raw source, always pass `--raw-visibility private`.
2. **Privacy & factual discipline**:
   - Strip personal PII (phone numbers, private emails, IDs, sensitive compensation details) from `distilled_md` when `distilled_visibility=public`.
   - Never fabricate facts, metrics, or claims not present in the source material.
3. **Deduplicate before ingesting**:
   - Always check `$VAULT_URL/llms.txt` (or `/api/admin/resources` with Bearer token) before creating a new slug.
   - If an existing slug already covers the same topic:
     - Do **not** create a near-duplicate slug.
     - Extract only the **incremental delta** (new rules, better examples, or conflicting viewpoints) and submit a draft revision to `POST $VAULT_URL/api/admin/revisions` (so the owner can review/merge in `/admin`), unless the user explicitly asks to overwrite.

## 4. Standard Local Ingest Flow (Windows / macOS / Linux)

Prerequisite environment variables (from shell env or local `.dev.vars`, never commit):
- `VAULT_URL` (default: `https://nailong-vault.cs1284196.workers.dev`)
- `VAULT_TOKEN` (equals `ADMIN_TOKEN`)

When the user drops files into `inbox/` or provides a local path (e.g. `D:\...`):

1. **Extract text from PDF (or read Markdown/txt directly)**:
   ```bash
   pnpm extract "<path-to-pdf>" --out ./inbox/extracted/<name>.md
   ```
   - If extracted text is nearly empty (scanned/image-only PDF), inspect pages visually if supported or tell the user OCR/screenshots are needed instead of guessing.
2. **Check existing vault catalog & scenarios**:
   ```bash
   curl -s "$VAULT_URL/llms.txt"
   ```
3. **Write distilled card** to `./inbox/cards/<slug>.md` using the matching template in Section 2.
   - Pick a clean kebab-case ASCII `slug` (e.g. `agent-harness-patterns`, `product-thinking-loop`, `resume-project-checklist`).
   - Put the fixed top-level domain first in `--scenarios`, followed by 0–2 reused or concrete trigger scenarios.
   - Write a crisp one-line `--delta` explaining what unique value this adds over existing cards.
4. **Push to Vault**:
   ```bash
   pnpm ingest \
     --slug "<kebab-slug>" \
     --title "<中文标题>" \
     --scenarios "AI技术,Agent架构" \
     --tags "Agent,Harness,评测" \
     --delta "<一句话增量价值>" \
     --distilled ./inbox/cards/<slug>.md \
     --file ./inbox/extracted/<name>.md \
     --source-type pdf \
     --raw-visibility private \
     --distilled-visibility public
   ```
5. **Verify**:
   - Confirm HTTP 200/201 response and summarize the created/updated slug, public URL (`/r/<slug>`), scenarios, and `delta_summary` back to the user.
