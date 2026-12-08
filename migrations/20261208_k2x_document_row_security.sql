-- K2-X per-account document isolation.
-- The runtime must connect as k2x_app (NOBYPASSRLS), not neondb_owner.
-- Each authenticated document operation sets app.k2x_user_id transaction-locally.

DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'k2x_app') THEN
    EXECUTE 'CREATE ROLE k2x_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS';
  END IF;
END
$role$;

DO $runtime_role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'k2x_runtime') THEN
    EXECUTE 'CREATE ROLE k2x_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS';
  END IF;
END
$runtime_role$;

DO $check$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname IN ('k2x_app','k2x_runtime') AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'K2-X runtime roles must remain non-superuser roles without BYPASSRLS';
  END IF;
END
$check$;

CREATE TABLE IF NOT EXISTS public.k2_documents (
  id BIGSERIAL PRIMARY KEY,
  owner_id UUID,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'markdown',
  source_name TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
ALTER TABLE public.k2_documents ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS idx_k2_documents_updated ON public.k2_documents(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_k2_documents_owner_updated ON public.k2_documents(owner_id, updated_at DESC);
ALTER TABLE public.k2_documents ALTER COLUMN owner_id SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.k2_document_revisions (
  id BIGSERIAL PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES public.k2_documents(id) ON DELETE CASCADE,
  owner_id UUID,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  format TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);
ALTER TABLE public.k2_document_revisions ADD COLUMN IF NOT EXISTS owner_id UUID;
UPDATE public.k2_document_revisions r
SET owner_id = d.owner_id
FROM public.k2_documents d
WHERE r.document_id = d.id AND r.owner_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_k2_document_revisions_doc ON public.k2_document_revisions(document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_k2_document_revisions_owner_doc ON public.k2_document_revisions(owner_id, document_id, created_at DESC);
ALTER TABLE public.k2_document_revisions ALTER COLUMN owner_id SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.k2_document_jobs (
  id BIGSERIAL PRIMARY KEY,
  owner_id UUID,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  progress INTEGER NOT NULL DEFAULT 0,
  step TEXT NOT NULL DEFAULT 'Queued',
  document_id BIGINT REFERENCES public.k2_documents(id) ON DELETE SET NULL,
  error TEXT,
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
ALTER TABLE public.k2_document_jobs ADD COLUMN IF NOT EXISTS owner_id UUID;
CREATE INDEX IF NOT EXISTS idx_k2_document_jobs_updated ON public.k2_document_jobs(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_k2_document_jobs_owner_updated ON public.k2_document_jobs(owner_id, updated_at DESC);
ALTER TABLE public.k2_document_jobs ALTER COLUMN owner_id SET NOT NULL;

ALTER TABLE public.k2_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.k2_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS k2_documents_owner_scope ON public.k2_documents;
CREATE POLICY k2_documents_owner_scope ON public.k2_documents
  FOR ALL TO k2x_app, k2x_runtime
  USING (owner_id = NULLIF(pg_catalog.current_setting('app.k2x_user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(pg_catalog.current_setting('app.k2x_user_id', true), '')::uuid);

ALTER TABLE public.k2_document_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.k2_document_revisions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS k2_document_revisions_owner_scope ON public.k2_document_revisions;
CREATE POLICY k2_document_revisions_owner_scope ON public.k2_document_revisions
  FOR ALL TO k2x_app
  USING (owner_id = NULLIF(pg_catalog.current_setting('app.k2x_user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(pg_catalog.current_setting('app.k2x_user_id', true), '')::uuid);

ALTER TABLE public.k2_document_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.k2_document_jobs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS k2_document_jobs_owner_scope ON public.k2_document_jobs;
CREATE POLICY k2_document_jobs_owner_scope ON public.k2_document_jobs
  FOR ALL TO k2x_app
  USING (owner_id = NULLIF(pg_catalog.current_setting('app.k2x_user_id', true), '')::uuid)
  WITH CHECK (owner_id = NULLIF(pg_catalog.current_setting('app.k2x_user_id', true), '')::uuid);

GRANT USAGE ON SCHEMA public TO k2x_app, k2x_runtime;
REVOKE CREATE ON SCHEMA public FROM k2x_app, k2x_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM k2x_app, k2x_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO k2x_app, k2x_runtime;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM k2x_app, k2x_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO k2x_app, k2x_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO k2x_app, k2x_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO k2x_app, k2x_runtime;

COMMENT ON ROLE k2x_app IS 'Legacy non-login K2-X runtime role. Must remain NOBYPASSRLS.';
COMMENT ON ROLE k2x_runtime IS 'K2-X Render runtime role. Must remain NOBYPASSRLS; application document requests set app.k2x_user_id transaction-locally.';
