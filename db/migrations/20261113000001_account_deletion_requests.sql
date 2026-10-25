-- A customer can ask for their account to be closed; staff complete it (personal details removed, booking and money records kept).
CREATE TABLE IF NOT EXISTS account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  email_at_request VARCHAR(255) NOT NULL,
  reason TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'rejected', 'withdrawn')),
  staff_note TEXT NULL,
  handled_by UUID NULL,
  handled_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_account_deletion_pending ON account_deletion_requests (user_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_account_deletion_status ON account_deletion_requests (status, created_at DESC);
