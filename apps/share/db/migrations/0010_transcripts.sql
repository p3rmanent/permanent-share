ALTER TABLE transcripts ADD COLUMN next_try_at timestamptz;

ALTER TABLE transcripts ADD COLUMN submitted_at timestamptz;

ALTER TABLE transcripts ADD COLUMN checked_at timestamptz;

ALTER TABLE transcripts ADD COLUMN provider_deleted_at timestamptz;

CREATE INDEX transcripts_open ON transcripts (status) WHERE status IN ('queued', 'processing');
