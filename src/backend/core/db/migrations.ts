// The migrations that bring an older database to the latest schema. Append-only: a released migration never changes,
// since a database on the server has run it, and a mistake is fixed by a new one. A migration that changes the schema
// comes with the same change to schema.sql, which a new database is made from; the test in tests/core.test.ts checks
// that both give the same structure. A migration is a function, not SQL text: a step may need code, such as a value
// read from the old rows. It inserts with its own SQL and never calls a service, whose rules may change after it ran.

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
			tag     TEXT    NOT NULL,
			PRIMARY KEY (task_id, tag)
		) STRICT, WITHOUT ROWID;

		CREATE INDEX task_tags_tag ON task_tags (tag, task_id);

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
			color      TEXT    NOT NULL,
			position   INTEGER NOT NULL,
			created_at TEXT    NOT NULL
		) STRICT, WITHOUT ROWID;

		CREATE TABLE task_events (
			id         INTEGER PRIMARY KEY AUTOINCREMENT,
			task_id    INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			actor      TEXT    NOT NULL REFERENCES users (username),
			changes    TEXT    NOT NULL CHECK (json_valid(changes) AND json_type(changes) = 'object'),
			created_at TEXT    NOT NULL
		) STRICT;

		CREATE INDEX task_events_task ON task_events (task_id, id);
		CREATE INDEX task_events_time ON task_events (created_at, id);

		CREATE TABLE task_dones (
			event_id INTEGER PRIMARY KEY REFERENCES task_events (id),
			task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			done_at  TEXT    NOT NULL,
			actor    TEXT    NOT NULL REFERENCES users (username)
		) STRICT;

		CREATE INDEX task_dones_task ON task_dones (task_id, event_id DESC);

		CREATE TABLE notifications (
			username TEXT    NOT NULL REFERENCES users (username),
			event_id INTEGER NOT NULL REFERENCES task_events (id) ON DELETE CASCADE,
			PRIMARY KEY (username, event_id)
		) STRICT, WITHOUT ROWID;

		CREATE INDEX notifications_event ON notifications (event_id);

		CREATE TABLE settings (
			key   TEXT NOT NULL PRIMARY KEY,
			value TEXT NOT NULL
		) STRICT, WITHOUT ROWID;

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

		INSERT INTO tags (name, color, position, created_at) VALUES
			('urgent', '#d73a4a', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
			('paused', '#fbca04', 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
			('cancelled', '#6a737d', 3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
	`);
};

// Schema v2: the checklist of a task.
const v2: Migration = (db) => {
	db.run(`
		CREATE TABLE task_checklist_items (
			task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
			text     TEXT    NOT NULL,
			position INTEGER NOT NULL,
			checked  INTEGER NOT NULL CHECK (checked IN (0, 1)),
			PRIMARY KEY (task_id, text)
		) STRICT, WITHOUT ROWID;
	`);
};

// Schema v3: a tag's color is optional. SQLite cannot drop a NOT NULL, so the table is rebuilt; every tag keeps its color.
const v3: Migration = (db) => {
	db.run(`
		CREATE TABLE tags_new (
			name       TEXT    NOT NULL PRIMARY KEY,
			color      TEXT,
			position   INTEGER NOT NULL,
			created_at TEXT    NOT NULL
		) STRICT, WITHOUT ROWID;

		INSERT INTO tags_new (name, color, position, created_at) SELECT name, color, position, created_at FROM tags;
		DROP TABLE tags;
		ALTER TABLE tags_new RENAME TO tags;
	`);
};

// Schema v4: a tick is part of the one update of a task, so the events of the separate tick write become "updated"
// events that tick or untick the one item. The tables do not change.
const v4: Migration = (db) => {
	db.run(`
		UPDATE task_events SET changes = json_object(
			'action', 'updated',
			'checklist', json_object(
				'added', json_array(), 'edited', json_array(), 'removed', json_array(),
				CASE WHEN json_extract(changes, '$.checked') THEN 'checked' ELSE 'unchecked' END,
				json_array(json_extract(changes, '$.text'))
			)
		)
		WHERE json_extract(changes, '$.action') = 'checklistItemToggled';
	`);
};

/**
 * Applied in order by db.ts to a database behind the latest version: `MIGRATIONS[i]` brings it to version `i + 1`,
 * and each one commits together with its version bump. A new database runs schema.sql instead and starts at
 * `SCHEMA_VERSION`. A schema change is a new migration appended here and the same change in schema.sql.
 */
export const MIGRATIONS: readonly Migration[] = [v1, v2, v3, v4];

/** The schema version this build makes and reads: the `PRAGMA user_version` of a current database. */
export const SCHEMA_VERSION = MIGRATIONS.length;
