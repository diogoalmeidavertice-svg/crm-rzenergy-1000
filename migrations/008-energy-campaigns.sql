CREATE TABLE IF NOT EXISTS energy_campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  filename TEXT NOT NULL,
  size INTEGER NOT NULL,
  object_key TEXT,
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'archived')),
  ref TEXT NOT NULL DEFAULT '',
  review TEXT NOT NULL,
  evidence TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  published_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS energy_campaigns_live_ref ON energy_campaigns(ref) WHERE state = 'published';
