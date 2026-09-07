CREATE TABLE IF NOT EXISTS actions (
  page_id TEXT NOT NULL,
  event TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  language TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (page_id, event)
);
CREATE INDEX IF NOT EXISTS actions_date ON actions(received_at);
