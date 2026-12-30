ALTER TABLE assets
	ADD COLUMN source_asset_id text REFERENCES assets(id) ON DELETE SET NULL,
	ADD COLUMN progress real,
	ADD COLUMN heartbeat_at timestamptz;

CREATE UNIQUE INDEX assets_one_trim ON assets (video_id) WHERE kind = 'trim' AND status IN ('uploading', 'processing');

CREATE INDEX assets_open ON assets (created_at) WHERE status IN ('uploading', 'processing');

CREATE TABLE cap_deletions (
	cap_id text PRIMARY KEY,
	attempts integer NOT NULL DEFAULT 0,
	last_error text,
	next_try_at timestamptz NOT NULL DEFAULT now(),
	created_at timestamptz NOT NULL DEFAULT now(),
	done_at timestamptz
);

CREATE INDEX cap_deletions_open ON cap_deletions (next_try_at) WHERE done_at IS NULL;

CREATE TABLE used_sign_ins (
	state_hash text PRIMARY KEY,
	used_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rate_limits (
	key text NOT NULL,
	window_start timestamptz NOT NULL,
	count integer NOT NULL DEFAULT 1,
	PRIMARY KEY (key, window_start)
);
