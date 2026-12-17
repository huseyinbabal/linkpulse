CREATE TABLE IF NOT EXISTS links (
  code        TEXT PRIMARY KEY,
  url         TEXT NOT NULL,
  is_custom   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
