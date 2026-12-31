ALTER TABLE videos ADD COLUMN titled_by text NOT NULL DEFAULT 'app' CHECK (titled_by IN ('app', 'ai', 'person'));

UPDATE videos SET titled_by = 'person' WHERE source <> 'app';

ALTER TABLE transcripts ADD COLUMN titled_at timestamptz;

ALTER TABLE transcripts ADD COLUMN title_attempts integer NOT NULL DEFAULT 0;
