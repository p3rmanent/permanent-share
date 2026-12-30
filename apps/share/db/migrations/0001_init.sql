CREATE TABLE users (
	id text PRIMARY KEY,
	email text NOT NULL UNIQUE,
	name text NOT NULL,
	picture_url text,
	google_sub text UNIQUE,
	blocked_at timestamptz,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
	id text PRIMARY KEY,
	user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('web', 'app', 'key')),
	token_hash text NOT NULL UNIQUE,
	label text,
	created_at timestamptz NOT NULL DEFAULT now(),
	last_used_at timestamptz,
	expires_at timestamptz,
	revoked_at timestamptz
);

CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE login_links (
	token_hash text PRIMARY KEY,
	user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at timestamptz NOT NULL,
	used_at timestamptz,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE folders (
	id text PRIMARY KEY,
	name text NOT NULL,
	created_by text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX folders_name ON folders (lower(name));

CREATE TABLE videos (
	id text PRIMARY KEY CHECK (id ~ '^[0-9abcdefghjkmnpqrstvwxyz]{15}$'),
	owner_id text NOT NULL REFERENCES users(id),
	folder_id text REFERENCES folders(id) ON DELETE SET NULL,
	title text NOT NULL,
	source text NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'cli', 'web')),
	client_key text,
	current_asset_id text,
	created_at timestamptz NOT NULL DEFAULT now(),
	deleted_at timestamptz,
	UNIQUE (owner_id, client_key)
);

CREATE INDEX videos_created ON videos (created_at DESC) WHERE deleted_at IS NULL;

CREATE INDEX videos_folder ON videos (folder_id) WHERE deleted_at IS NULL;

CREATE TABLE assets (
	id text PRIMARY KEY,
	video_id text NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
	kind text NOT NULL CHECK (kind IN ('original', 'trim')),
	cap_id text UNIQUE,
	status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'processing', 'ready', 'failed', 'deleted')),
	error text,
	hls_url text,
	mp4_url text,
	poster_url text,
	duration_seconds double precision,
	width integer,
	height integer,
	trim_start double precision,
	trim_end double precision,
	checked_at timestamptz,
	ready_at timestamptz,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX assets_video ON assets (video_id, created_at DESC);

ALTER TABLE videos ADD CONSTRAINT videos_current_asset FOREIGN KEY (current_asset_id) REFERENCES assets(id) ON DELETE SET NULL;

CREATE TABLE transcripts (
	asset_id text PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
	provider_id text,
	status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'ready', 'empty', 'failed')),
	language text,
	text text,
	words jsonb,
	error text,
	attempts integer NOT NULL DEFAULT 0,
	created_at timestamptz NOT NULL DEFAULT now(),
	ready_at timestamptz
);

CREATE TABLE glossary (
	id text PRIMARY KEY,
	term text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX glossary_term ON glossary (lower(term));

INSERT INTO glossary (id, term) VALUES ('permanent', 'Permanent'), ('picnic', 'Picnic'), ('pronto', 'Pronto');

CREATE TABLE webhook_events (
	id text PRIMARY KEY,
	type text NOT NULL,
	received_at timestamptz NOT NULL DEFAULT now()
);
