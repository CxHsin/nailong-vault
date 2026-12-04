export interface Env {
  DB: D1Database;
  ADMIN_TOKEN?: string;
  SITE_TITLE?: string;
  SITE_DESCRIPTION?: string;
}

export type SourceType = 'pdf' | 'markdown' | 'web' | 'note';
export type StorageType = 'none' | 'github_release' | 'external' | 'r2';
export type ResourceStatus = 'raw' | 'distilled' | 'curated';
export type Visibility = 'public' | 'private';
export type RevisionKind = 'supplement' | 'replace' | 'fix' | 'conflict' | 'promote';
export type RevisionStatus = 'pending' | 'approved' | 'rejected';

export interface ResourceRow {
  id: string;
  slug: string;
  title: string;
  source_type: SourceType;
  storage_type: StorageType;
  raw_url: string | null;
  scenarios: string; // JSON string[]
  tags: string; // JSON string[]
  delta_summary: string;
  distilled_md: string;
  status: ResourceStatus;
  raw_visibility: Visibility;
  distilled_visibility: Visibility;
  created_at: string;
  updated_at: string;
}

export interface ResourceSummary {
  id: string;
  slug: string;
  title: string;
  source_type: SourceType;
  scenarios: string[];
  tags: string[];
  delta_summary: string;
  status: ResourceStatus;
  distilled_visibility: Visibility;
  raw_visibility: Visibility;
  raw_url?: string | null;
  updated_at: string;
}

export interface ResourceDetail extends ResourceSummary {
  storage_type: StorageType;
  distilled_md: string;
  full_md?: string | null;
  created_at: string;
}

export interface RevisionRow {
  id: string;
  resource_id: string;
  author: string;
  kind: RevisionKind;
  patch_md: string;
  reason: string;
  status: RevisionStatus;
  created_at: string;
  reviewed_at: string | null;
}

export interface RevisionWithSlug extends RevisionRow {
  resource_slug: string;
  resource_title: string;
}
