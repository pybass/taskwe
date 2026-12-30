// The migrations that bring an older database to the latest schema. Append-only: a released migration never changes,
// since a database on the server has run it, and a mistake is fixed by a new one. A migration that changes the schema
// comes with the same change to schema.sql, which a new database is made from; the test in tests/core.test.ts checks
// that both give the same structure. A migration is a function, not SQL text: a step may need code, such as a value
// read from the old rows. It inserts with its own SQL and never calls a service, whose rules may change after it ran.
//
// Foreign keys are off while a migration runs, see `migrate` in db.ts, so no ON DELETE or ON UPDATE action works. A
// migration that deletes a row or changes its key does by hand what each reference to it declares: deletes the row that
// references it, clears the column, or writes the new key.
//
// To rebuild a table that others reference, make the new one under a temporary name, copy the rows, drop the old one,
// rename the new one, and make the indexes and triggers again. Renaming the old one first, as v3 does with a table
// nothing references, would point the references at the old one. With AUTOINCREMENT, copy the counter in sqlite_sequence
// before the drop too: it may be above the highest id, and a new row would then reuse an old id.

import type { Database } from "bun:sqlite";

type Migration = (db: Database) => void;

// Schema v1: the starting schema, which every later migration changes. Never run by the app: a new database is made
// from schema.sql, where the tables and columns are explained. The test runs it.
const v1: Migration = (db) => {
	db.run(`
		CREATE TABLE users (
			username      TEXT    NOT NULL PRIMARY KEY,
			password_hash TEXT    NOT NULL,
			is_admin      INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
			created_at    TEXT    NOT NULL
		) STRICT, WITHOUT ROWID;

		CREATE TABLE sessions (
			token_hash    TEXT    PRIMARY KEY,
			username      TEXT    NOT NULL REFERENCES users (username),
			expires_at    TEXT    NOT NULL,
			push_endpoint TEXT,
			push_p256dh   TEXT,
			push_auth     TEXT,
			CHECK ((push_endpoint IS NULL) = (push_p256dh IS NULL) AND (push_endpoint IS NULL) = (push_auth IS NULL))
		) STRICT, WITHOUT ROWID;

		CREATE INDEX sessions_username ON sessions (username);
		CREATE UNIQUE INDEX sessions_push_endpoint ON sessions (push_endpoint) WHERE push_endpoint IS NOT NULL;

		CREATE TABLE tasks (
			id          INTEGER PRIMARY KEY AUTOINCREMENT,
			title       TEXT    NOT NULL,
			body        TEXT    NOT NULL,
			closed_at   TEXT,
			due_date    TEXT,
			assignee    TEXT    REFERENCES users (username),
			repeat_days INTEGER CHECK (repeat_days IS NULL OR repeat_days >= 1),
			author      TEXT    NOT NULL REFERENCES users (username),
			created_at  TEXT    NOT NULL,
			updated_at  TEXT    NOT NULL
		) STRICT;

		CREATE INDEX tasks_assignee_open ON tasks (assignee) WHERE closed_at IS NULL;

		CREATE TABLE task_members (
			task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			username TEXT    NOT NULL REFERENCES users (username),
			role     TEXT    NOT NULL CHECK (role IN ('manager', 'editor', 'viewer')),
			PRIMARY KEY (task_id, username)
		) STRICT, WITHOUT ROWID;

		CREATE INDEX task_members_username ON task_members (username, task_id);

		CREATE TABLE task_tags (
			task_id INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			name    TEXT    NOT NULL,
			PRIMARY KEY (task_id, name)
		) STRICT, WITHOUT ROWID;

		CREATE INDEX task_tags_name ON task_tags (name, task_id);

		CREATE TABLE task_comments (
			id         INTEGER PRIMARY KEY,
			task_id    INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			number     INTEGER NOT NULL CHECK (number >= 1),
			author     TEXT    NOT NULL REFERENCES users (username),
			body       TEXT    NOT NULL,
			created_at TEXT    NOT NULL,
			UNIQUE (task_id, number)
		) STRICT;

		CREATE TABLE tags (
			name       TEXT    NOT NULL PRIMARY KEY,
			color      TEXT,
			position   INTEGER NOT NULL,
			created_at TEXT    NOT NULL
		) STRICT, WITHOUT ROWID;

		CREATE TABLE events (
			id         INTEGER PRIMARY KEY AUTOINCREMENT,
			kind       TEXT    NOT NULL,
			task_id    INTEGER REFERENCES tasks (id) ON DELETE CASCADE,
			actor      TEXT    NOT NULL,
			data       TEXT    NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'),
			created_at TEXT    NOT NULL,
			CHECK ((task_id IS NOT NULL) = (kind LIKE 'task.%'))
		) STRICT;

		CREATE UNIQUE INDEX events_task ON events (task_id, id);

		CREATE TABLE task_repeat_dones (
			event_id INTEGER PRIMARY KEY,
			task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			done_at  TEXT    NOT NULL,
			actor    TEXT    NOT NULL REFERENCES users (username),
			FOREIGN KEY (task_id, event_id) REFERENCES events (task_id, id)
		) STRICT;

		CREATE INDEX task_repeat_dones_task ON task_repeat_dones (task_id, event_id DESC);

		CREATE TABLE task_checklist_items (
			task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			text     TEXT    NOT NULL,
			position INTEGER NOT NULL,
			checked  INTEGER NOT NULL CHECK (checked IN (0, 1)),
			PRIMARY KEY (task_id, text)
		) STRICT, WITHOUT ROWID;

		CREATE TABLE notifications (
			username TEXT    NOT NULL REFERENCES users (username),
			event_id INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
			PRIMARY KEY (username, event_id)
		) STRICT, WITHOUT ROWID;

		CREATE INDEX notifications_event ON notifications (event_id);

		CREATE TABLE push_keys (
			id          INTEGER PRIMARY KEY CHECK (id = 1),
			public_key  TEXT    NOT NULL,
			private_key TEXT    NOT NULL
		) STRICT;

		CREATE VIRTUAL TABLE task_search USING fts5(
			title, body, content = 'tasks', content_rowid = 'id', tokenize = 'unicode61 remove_diacritics 2'
		);

		CREATE TRIGGER tasks_search_insert AFTER INSERT ON tasks BEGIN
			INSERT INTO task_search (rowid, title, body) VALUES (new.id, replace(replace(new.title, 'ё', 'е'), 'Ё', 'Е'), replace(replace(new.body, 'ё', 'е'), 'Ё', 'Е'));
		END;

		CREATE TRIGGER tasks_search_update AFTER UPDATE OF title, body ON tasks
		WHEN old.title IS NOT new.title OR old.body IS NOT new.body BEGIN
			INSERT INTO task_search (task_search, rowid, title, body) VALUES ('delete', old.id, replace(replace(old.title, 'ё', 'е'), 'Ё', 'Е'), replace(replace(old.body, 'ё', 'е'), 'Ё', 'Е'));
			INSERT INTO task_search (rowid, title, body) VALUES (new.id, replace(replace(new.title, 'ё', 'е'), 'Ё', 'Е'), replace(replace(new.body, 'ё', 'е'), 'Ё', 'Е'));
		END;

		CREATE TRIGGER tasks_search_delete AFTER DELETE ON tasks BEGIN
			INSERT INTO task_search (task_search, rowid, title, body) VALUES ('delete', old.id, replace(replace(old.title, 'ё', 'е'), 'Ё', 'Е'), replace(replace(old.body, 'ё', 'е'), 'Ё', 'Е'));
		END;

		CREATE VIRTUAL TABLE comment_search USING fts5(
			body, content = 'task_comments', content_rowid = 'id', tokenize = 'unicode61 remove_diacritics 2'
		);

		CREATE TRIGGER task_comments_search_insert AFTER INSERT ON task_comments BEGIN
			INSERT INTO comment_search (rowid, body) VALUES (new.id, replace(replace(new.body, 'ё', 'е'), 'Ё', 'Е'));
		END;

		CREATE TRIGGER task_comments_search_update AFTER UPDATE OF body ON task_comments WHEN old.body IS NOT new.body BEGIN
			INSERT INTO comment_search (comment_search, rowid, body) VALUES ('delete', old.id, replace(replace(old.body, 'ё', 'е'), 'Ё', 'Е'));
			INSERT INTO comment_search (rowid, body) VALUES (new.id, replace(replace(new.body, 'ё', 'е'), 'Ё', 'Е'));
		END;

		CREATE TRIGGER task_comments_search_delete AFTER DELETE ON task_comments BEGIN
			INSERT INTO comment_search (comment_search, rowid, body) VALUES ('delete', old.id, replace(replace(old.body, 'ё', 'е'), 'Ё', 'Е'));
		END;
	`);
};

// Schema v2: the chat with the AI agent and the drafts of new tasks; explained in schema.sql.
const v2: Migration = (db) => {
	db.run(`
		CREATE TABLE chat_messages (
			id          INTEGER PRIMARY KEY AUTOINCREMENT,
			username    TEXT    NOT NULL REFERENCES users (username),
			text        TEXT    NOT NULL,
			created_at  TEXT    NOT NULL,
			answer      TEXT,
			error       TEXT,
			answered_at TEXT,
			CHECK (answer IS NULL OR error IS NULL),
			CHECK ((answered_at IS NULL) = (answer IS NULL AND error IS NULL))
		) STRICT;

		CREATE INDEX chat_messages_username ON chat_messages (username, id);

		CREATE TABLE drafts (
			id         INTEGER PRIMARY KEY AUTOINCREMENT,
			author     TEXT    NOT NULL REFERENCES users (username),
			data       TEXT    NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'),
			created_at TEXT    NOT NULL,
			updated_at TEXT    NOT NULL
		) STRICT;

		CREATE INDEX drafts_author ON drafts (author, id);
	`);
};

// Schema v3: a draft is numbered per author; explained in schema.sql. A draft keeps its id as its number, so the links in
// the chat keep working, and every user's circle goes on after the last id given, so a number from an old link does not
// come back at once. From id 99 on it starts at 1, so the oldest numbers come back first. That id is read before the old
// table goes: a drop removes its row from sqlite_sequence.
const v3: Migration = (db) => {
	db.run(`
		ALTER TABLE users ADD COLUMN draft_cycle_position INTEGER NOT NULL DEFAULT 0
			CHECK (draft_cycle_position BETWEEN 0 AND 99);

		UPDATE users SET draft_cycle_position =
			COALESCE((SELECT MIN(seq, 99) FROM sqlite_sequence WHERE name = 'drafts'), 0);

		ALTER TABLE drafts RENAME TO drafts_old;

		CREATE TABLE drafts (
			author     TEXT    NOT NULL REFERENCES users (username),
			number     INTEGER NOT NULL CHECK (number >= 1),
			data       TEXT    NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'),
			created_at TEXT    NOT NULL,
			updated_at TEXT    NOT NULL,
			PRIMARY KEY (author, number)
		) STRICT, WITHOUT ROWID;

		INSERT INTO drafts (author, number, data, created_at, updated_at)
			SELECT author, id, data, created_at, updated_at FROM drafts_old;

		DROP TABLE drafts_old;
	`);
};

// Schema v4: the groups of tags; explained in schema.sql. The tags of before have no group.
const v4: Migration = (db) => {
	db.run(`
		CREATE TABLE tag_groups (
			name       TEXT    NOT NULL PRIMARY KEY,
			icon       TEXT    NOT NULL,
			position   INTEGER NOT NULL,
			created_at TEXT    NOT NULL
		) STRICT, WITHOUT ROWID;

		ALTER TABLE tags ADD COLUMN group_name TEXT REFERENCES tag_groups (name) ON UPDATE CASCADE ON DELETE SET NULL;
	`);
};

// Schema v5: the two rules of a group of tags; explained in schema.sql. The groups of before have neither.
const v5: Migration = (db) => {
	db.run(`
		ALTER TABLE tag_groups ADD COLUMN one_per_task INTEGER NOT NULL DEFAULT 0 CHECK (one_per_task IN (0, 1));
		ALTER TABLE tag_groups ADD COLUMN clear_on_close INTEGER NOT NULL DEFAULT 0 CHECK (clear_on_close IN (0, 1));
	`);
};

/**
 * Applied in order by db.ts to a database behind the latest version: `MIGRATIONS[i]` brings it to version `i + 1`,
 * and each one commits together with its version bump. A new database runs schema.sql instead and starts at
 * `SCHEMA_VERSION`. A schema change is a new migration appended here and the same change in schema.sql.
 */
export const MIGRATIONS: readonly Migration[] = [v1, v2, v3, v4, v5];

/** The schema version this build makes and reads: the `PRAGMA user_version` of a current database. */
export const SCHEMA_VERSION = MIGRATIONS.length;
