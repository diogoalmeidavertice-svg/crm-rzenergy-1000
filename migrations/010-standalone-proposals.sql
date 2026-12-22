CREATE TABLE IF NOT EXISTS standalone_proposals (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id INTEGER NOT NULL,
  simulator TEXT NOT NULL CHECK (simulator IN ('res-neg', 'medem')),
  name TEXT NOT NULL,
  digest TEXT NOT NULL,
  object_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS standalone_proposals_digest ON standalone_proposals(owner_id, simulator, digest);
CREATE INDEX IF NOT EXISTS standalone_proposals_history ON standalone_proposals(simulator, created_at, id);
CREATE INDEX IF NOT EXISTS client_simulations_archive ON client_simulations(simulator, created_at, id);
