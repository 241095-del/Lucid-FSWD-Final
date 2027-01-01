CREATE TABLE IF NOT EXISTS dive (id varchar PRIMARY KEY, state text NOT NULL);
CREATE TABLE IF NOT EXISTS decision (
 seq serial PRIMARY KEY, dive varchar NOT NULL REFERENCES dive(id),
 version integer NOT NULL, actor varchar NOT NULL, key varchar NOT NULL,
 command text NOT NULL, snapshot text NOT NULL, "at" varchar NOT NULL,
 UNIQUE(dive,version), UNIQUE(dive,key)
);
CREATE TABLE IF NOT EXISTS margin_note (uid varchar PRIMARY KEY, dive varchar NOT NULL, actor varchar NOT NULL, payload text NOT NULL);
CREATE TABLE IF NOT EXISTS dispatch (uid varchar PRIMARY KEY, dive varchar NOT NULL, version integer NOT NULL, sent boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS bulletin (uid varchar PRIMARY KEY, dive varchar NOT NULL, version integer NOT NULL, summary text NOT NULL);
CREATE TABLE IF NOT EXISTS atlas_revision (revision varchar PRIMARY KEY, "originalBase64" text NOT NULL, canonical text NOT NULL);
CREATE TABLE IF NOT EXISTS correction (uid varchar PRIMARY KEY, revision varchar NOT NULL, sequence integer NOT NULL, world varchar NOT NULL, start integer NOT NULL, "end" integer NOT NULL, tiles text NOT NULL, reason varchar NOT NULL, author varchar NOT NULL, UNIQUE(revision,sequence), CHECK(start >= 1 AND "end" > start));
