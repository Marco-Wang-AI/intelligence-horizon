-- One current selection per browser and question, independent of language.
CREATE TABLE IF NOT EXISTS definition_votes (
  voter TEXT NOT NULL,
  target TEXT NOT NULL CHECK (target IN ('agi', 'asi')),
  choice TEXT NOT NULL,
  PRIMARY KEY (voter, target)
);
CREATE INDEX IF NOT EXISTS definition_votes_totals ON definition_votes(target, choice);

-- One row makes a two-year edit atomic. Missing years do not participate in totals.
CREATE TABLE IF NOT EXISTS year_forecasts (
  voter TEXT PRIMARY KEY NOT NULL,
  agi INTEGER CHECK (agi IS NULL OR (typeof(agi) = 'integer' AND agi BETWEEN 1000 AND 9999)),
  asi INTEGER CHECK (asi IS NULL OR (typeof(asi) = 'integer' AND asi BETWEEN 1000 AND 9999))
);
CREATE INDEX IF NOT EXISTS forecast_agi_year ON year_forecasts(agi) WHERE agi IS NOT NULL;
CREATE INDEX IF NOT EXISTS forecast_asi_year ON year_forecasts(asi) WHERE asi IS NOT NULL;

-- Short-lived counters only. No vote, browser identifier or address in these rows.
CREATE TABLE IF NOT EXISTS vote_limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS vote_limits_expiry ON vote_limits(expires_at);
