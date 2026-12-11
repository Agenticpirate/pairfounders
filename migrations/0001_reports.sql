-- Safety reports. Excerpts are only stored when the reporter opts in; rows expire after 90 days (cron).
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  room TEXT NOT NULL,
  reporter_tag TEXT NOT NULL,
  reported_tag TEXT NOT NULL,
  reason TEXT NOT NULL,
  excerpt TEXT
);
CREATE INDEX reports_reported ON reports (reported_tag, created_at);
CREATE INDEX reports_created ON reports (created_at);
