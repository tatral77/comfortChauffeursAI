-- Partners cannot edit their own details once approved. They ask for a change and attach proof; staff decide.
CREATE TABLE IF NOT EXISTS partner_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL,
  changes JSONB NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  review_note TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_partner_change_requests_provider ON partner_change_requests (provider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_change_requests_status ON partner_change_requests (status) WHERE status = 'pending';

ALTER TABLE compliance_documents ADD COLUMN IF NOT EXISTS change_request_id UUID REFERENCES partner_change_requests(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_compliance_documents_change_request ON compliance_documents (change_request_id) WHERE change_request_id IS NOT NULL;
