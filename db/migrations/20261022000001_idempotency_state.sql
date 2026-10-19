-- Atomic idempotency: the key is claimed (in_progress) BEFORE the work starts, so two parallel
-- requests with the same Idempotency-Key can never both execute.
ALTER TABLE submission_idempotency ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'completed'; -- in_progress | completed
