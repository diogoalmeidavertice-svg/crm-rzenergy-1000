CREATE TABLE IF NOT EXISTS client_simulations (
  id TEXT PRIMARY KEY NOT NULL,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  simulator TEXT NOT NULL CHECK (simulator IN ('res-neg', 'medem')),
  name TEXT NOT NULL,
  digest TEXT NOT NULL,
  object_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS client_simulations_digest ON client_simulations(client_id, simulator, digest);
CREATE INDEX IF NOT EXISTS client_simulations_history ON client_simulations(client_id, created_at);
