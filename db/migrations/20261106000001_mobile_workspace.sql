-- Dispatch Phase 9: booking-scoped customer and chauffeur conversations with read tracking. Additive.

-- A second channel next to the existing customer/staff thread: the conversation between a job's customer, its assigned
-- chauffeur and dispatch. Rows in this channel are never shown in the ordinary booking thread.
ALTER TABLE booking_messages
  ADD COLUMN IF NOT EXISTS channel VARCHAR(20) NOT NULL DEFAULT 'booking',
  ADD COLUMN IF NOT EXISTS job_id UUID NULL REFERENCES booking_jobs(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sender_role VARCHAR(20) NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'booking_messages_channel_chk') THEN
    ALTER TABLE booking_messages ADD CONSTRAINT booking_messages_channel_chk
      CHECK (channel IN ('booking', 'driver') AND (channel = 'booking' OR job_id IS NOT NULL));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_booking_messages_job ON booking_messages(job_id, created_at) WHERE channel = 'driver';

-- What each person has read, per conversation. Unread = messages from others after last_read_at.
CREATE TABLE IF NOT EXISTS message_reads (
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  scope_key VARCHAR(80) NOT NULL,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, scope_key)
);
ALTER TABLE message_reads ENABLE ROW LEVEL SECURITY;

INSERT INTO business_settings (key, value) VALUES
  ('messaging', '{"driverChatClosesHoursAfterJob": 24, "maxMessageLength": 1000, "maxMessagesPerMinute": 20}'::jsonb)
ON CONFLICT (key) DO NOTHING;
