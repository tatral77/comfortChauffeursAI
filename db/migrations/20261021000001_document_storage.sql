-- Secure compliance document storage (additive, idempotent).
-- Files live in a PRIVATE Storage bucket under server-generated keys; the database stores only
-- metadata, the scan verdict and a content hash. Browsers never choose a path or a URL.

ALTER TABLE compliance_documents ALTER COLUMN file_url DROP NOT NULL;

ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS storage_key VARCHAR(300) NULL;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS original_filename VARCHAR(255) NULL;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS sha256 CHAR(64) NULL;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS scan_status VARCHAR(20) NOT NULL DEFAULT 'pending'; -- pending | clean | infected | unavailable | skipped
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS scan_engine VARCHAR(40) NULL;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS scan_detail VARCHAR(300) NULL;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS scanned_at TIMESTAMPTZ NULL;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS application_id UUID NULL REFERENCES partner_applications(id) ON DELETE CASCADE;
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS upload_expires_at TIMESTAMPTZ NULL;
-- Rows created before this migration only hold an unverifiable client-supplied URL.
ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS legacy_unverified BOOLEAN NOT NULL DEFAULT false;

UPDATE compliance_documents
   SET legacy_unverified = true, scan_status = 'skipped'
 WHERE storage_key IS NULL AND legacy_unverified = false;

-- status values in use: upload_pending, quarantined, pending_review, approved, rejected, rejected_unsafe, expired
CREATE UNIQUE INDEX IF NOT EXISTS idx_compliance_docs_storage_key ON compliance_documents(storage_key) WHERE storage_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_compliance_docs_application ON compliance_documents(application_id);
CREATE INDEX IF NOT EXISTS idx_compliance_docs_scan ON compliance_documents(scan_status, status);

-- A document must belong to exactly one owner scope: a provider, or (pre-approval) an application.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_documents_owner_chk') THEN
    ALTER TABLE compliance_documents ADD CONSTRAINT compliance_documents_owner_chk
      CHECK (provider_id IS NOT NULL OR application_id IS NOT NULL) NOT VALID;
  END IF;
END $$;
