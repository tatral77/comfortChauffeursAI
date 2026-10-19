-- Per-user push notification preference. In-app notifications are always kept; this only controls phone push.
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  push_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;

-- Remember when a token last produced an error, so dead tokens can be removed.
ALTER TABLE user_devices ADD COLUMN IF NOT EXISTS last_error TEXT NULL;

-- Compliance expiry alerts are sent once per item and expiry date.
CREATE TABLE IF NOT EXISTS compliance_alerts_sent (
  alert_key VARCHAR(200) PRIMARY KEY,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE compliance_alerts_sent ENABLE ROW LEVEL SECURITY;
