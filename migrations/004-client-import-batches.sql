CREATE TABLE client_import_batches (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  imported_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

ALTER TABLE clients ADD COLUMN import_batch_id TEXT REFERENCES client_import_batches(id);
CREATE INDEX clients_import_batch_idx ON clients(import_batch_id);
