-- 0001_init.sql: Nailong Vault initial schema (D1 SQLite + FTS5)

CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'pdf',              -- pdf | markdown | web | note
  storage_type TEXT NOT NULL DEFAULT 'none',            -- none | github_release | external | r2
  raw_url TEXT,                                         -- optional downloadable raw URL (e.g. GitHub Release)
  scenarios TEXT NOT NULL DEFAULT '[]',                 -- JSON array of scenario tags
  tags TEXT NOT NULL DEFAULT '[]',                      -- JSON array of topic tags
  delta_summary TEXT NOT NULL DEFAULT '',               -- one-line unique incremental value
  distilled_md TEXT NOT NULL DEFAULT '',                -- high-signal checklist / rubric / template
  status TEXT NOT NULL DEFAULT 'raw',                   -- raw | distilled | curated
  raw_visibility TEXT NOT NULL DEFAULT 'private',       -- public | private
  distilled_visibility TEXT NOT NULL DEFAULT 'public',  -- public | private
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_resources_status ON resources(status);
CREATE INDEX IF NOT EXISTS idx_resources_visibility ON resources(distilled_visibility);
CREATE INDEX IF NOT EXISTS idx_resources_updated_at ON resources(updated_at DESC);

-- Separate body table so list/search queries never scan large full markdown blobs
CREATE TABLE IF NOT EXISTS resource_bodies (
  resource_id TEXT PRIMARY KEY REFERENCES resources(id) ON DELETE CASCADE,
  full_md TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

-- Revision queue: Agent / human proposals land here as drafts until approved
CREATE TABLE IF NOT EXISTS revisions (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  author TEXT NOT NULL,                                 -- owner | agent:<name> | contributor
  kind TEXT NOT NULL DEFAULT 'supplement',              -- supplement | replace | fix | conflict | promote
  patch_md TEXT NOT NULL,                               -- proposed markdown patch or full replacement
  reason TEXT NOT NULL DEFAULT '',                      -- context / where the gap was found
  status TEXT NOT NULL DEFAULT 'pending',               -- pending | approved | rejected
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_revisions_resource_status ON revisions(resource_id, status);
CREATE INDEX IF NOT EXISTS idx_revisions_status ON revisions(status, created_at DESC);

-- Full-text search index synchronized via triggers (indexes only confirmed resource fields)
CREATE VIRTUAL TABLE IF NOT EXISTS resources_fts USING fts5(
  slug,
  title,
  scenarios,
  tags,
  delta_summary,
  distilled_md,
  content='resources',
  content_rowid='rowid'
);

CREATE TRIGGER IF NOT EXISTS resources_ai AFTER INSERT ON resources BEGIN
  INSERT INTO resources_fts(rowid, slug, title, scenarios, tags, delta_summary, distilled_md)
  VALUES (new.rowid, new.slug, new.title, new.scenarios, new.tags, new.delta_summary, new.distilled_md);
END;

CREATE TRIGGER IF NOT EXISTS resources_ad AFTER DELETE ON resources BEGIN
  INSERT INTO resources_fts(resources_fts, rowid, slug, title, scenarios, tags, delta_summary, distilled_md)
  VALUES ('delete', old.rowid, old.slug, old.title, old.scenarios, old.tags, old.delta_summary, old.distilled_md);
END;

CREATE TRIGGER IF NOT EXISTS resources_au AFTER UPDATE ON resources BEGIN
  INSERT INTO resources_fts(resources_fts, rowid, slug, title, scenarios, tags, delta_summary, distilled_md)
  VALUES ('delete', old.rowid, old.slug, old.title, old.scenarios, old.tags, old.delta_summary, old.distilled_md);
  INSERT INTO resources_fts(rowid, slug, title, scenarios, tags, delta_summary, distilled_md)
  VALUES (new.rowid, new.slug, new.title, new.scenarios, new.tags, new.delta_summary, new.distilled_md);
END;
