CREATE TABLE script_templates (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('script', 'email')),
  heading TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX script_templates_kind_updated_idx ON script_templates(kind, updated_at, id);
