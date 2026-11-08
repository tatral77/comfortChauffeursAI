-- A mail-server outage of a few minutes used to use up all 5 attempts (about 20 minutes) and drop the email for good.
-- Emails now keep retrying for many hours (see the capped backoff in email-outbox.service.ts).
ALTER TABLE email_outbox ALTER COLUMN max_attempts SET DEFAULT 14;
UPDATE email_outbox SET max_attempts = 14 WHERE status IN ('pending', 'failed') AND max_attempts < 14;
