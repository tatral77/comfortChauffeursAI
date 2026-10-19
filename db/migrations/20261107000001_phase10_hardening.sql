-- Dispatch Phase 10: audit rows become append-only, and the privacy retention setting is created. Additive and re-runnable.
--
-- Audit events record who changed an assignment, a price, a status, a ledger entry or a refund. Nobody, including the
-- application, may edit or delete one. Corrections are new events.
CREATE OR REPLACE FUNCTION audit_events_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only (% blocked)', TG_OP USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_events_append_only ON audit_events;
CREATE TRIGGER trg_audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_append_only();

-- A chauffeur's position is stored with a ride status change only, never shown to customers or suppliers, and erased after
-- this many days by the nightly retention job (or by an administrator on demand).
INSERT INTO business_settings (key, value) VALUES ('privacy', '{"locationRetentionDays": 30}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Rollback: DROP TRIGGER trg_audit_events_append_only ON audit_events; DROP FUNCTION audit_events_append_only();
