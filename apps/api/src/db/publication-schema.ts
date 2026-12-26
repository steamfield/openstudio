/** Committed versions, accounted objects and the undo log for an interrupted object replacement. */
export const PUBLICATION_SCHEMA = `
 CREATE TABLE chart_publish (
  chartId TEXT PRIMARY KEY, publicId TEXT NOT NULL UNIQUE, version INTEGER NOT NULL,
  published INTEGER NOT NULL, fingerprint TEXT, publishedBy TEXT, publisher TEXT, publishedAt INTEGER,
  title TEXT NOT NULL, url TEXT NOT NULL, noindex INTEGER NOT NULL, height INTEGER NOT NULL,
  heightChanged INTEGER NOT NULL, snippets TEXT
 );
 CREATE TABLE chart_publish_version (
  chartId TEXT NOT NULL REFERENCES chart_publish(chartId), version INTEGER NOT NULL,
  runtime TEXT NOT NULL, createdAt INTEGER NOT NULL, keys TEXT NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY(chartId,version)
 );
 CREATE TABLE publish_object (
  key TEXT PRIMARY KEY, bytes INTEGER NOT NULL, contentType TEXT NOT NULL, cache TEXT NOT NULL
 );
 CREATE TABLE publish_usage (
  account TEXT NOT NULL, period TEXT NOT NULL, used INTEGER NOT NULL, PRIMARY KEY(account,period)
 );
 CREATE TABLE publish_journal (
  key TEXT NOT NULL, action TEXT NOT NULL, previous BLOB, contentType TEXT, PRIMARY KEY(key,action)
 );
`;

/** Says which storage location holds each object and owes each undo or deletion; '' is unknown. */
export const PUBLICATION_LOCATION_SCHEMA = `
 ALTER TABLE publish_object ADD COLUMN location TEXT NOT NULL DEFAULT '';
 ALTER TABLE publish_journal RENAME TO publish_journal_before;
 CREATE TABLE publish_journal (
  key TEXT NOT NULL, action TEXT NOT NULL, previous BLOB, contentType TEXT,
  location TEXT NOT NULL DEFAULT '', PRIMARY KEY(key,action,location)
 );
 INSERT INTO publish_journal(key,action,previous,contentType)
  SELECT key,action,previous,contentType FROM publish_journal_before ORDER BY rowid;
 DROP TABLE publish_journal_before;
`;
