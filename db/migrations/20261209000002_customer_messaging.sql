-- Text (SMS) and WhatsApp updates to customers: booking confirmed, chauffeur assigned, pickup reminder.
-- bookings.sms_updates / whatsapp_updates record what the customer agreed to at booking: texts are on unless declined,
-- WhatsApp only when the customer asked for it (WhatsApp requires an explicit opt-in).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_updates BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS whatsapp_updates BOOLEAN NOT NULL DEFAULT false;

-- Every message we try to send, once per event and channel (event_key), with how it went.
CREATE TABLE IF NOT EXISTS message_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key VARCHAR(120) NOT NULL UNIQUE,
  booking_id UUID NULL REFERENCES bookings(id) ON DELETE SET NULL,
  channel VARCHAR(12) NOT NULL CHECK (channel IN ('sms', 'whatsapp')),
  kind VARCHAR(40) NOT NULL,
  recipient VARCHAR(40) NOT NULL,
  body TEXT NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'captured', 'failed', 'skipped')),
  attempts INT NOT NULL DEFAULT 0,
  provider_message_id VARCHAR(80) NULL,
  error TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_message_outbox_status ON message_outbox (status, created_at);
CREATE INDEX IF NOT EXISTS idx_message_outbox_booking ON message_outbox (booking_id, kind);
