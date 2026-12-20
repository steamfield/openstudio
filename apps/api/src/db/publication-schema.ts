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
