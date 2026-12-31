-- Reference file: the SQLite schema, what the database itself enforces, and why each index exists.
--
-- The full current schema, as if the database were made from scratch: a new database runs this file alone, at the
-- latest version. A schema change edits it and appends a migration to migrations.ts that brings an older database to
-- the same result; the test in tests/core.test.ts checks that both give the same structure.
--
-- Conventions: a column is snake_case here and camelCase in the API. A `*_at` column is ISO 8601 in UTC and `due_date`
-- a YYYY-MM-DD day, both text. The schemas in src/shared own the format and length rules; the database checks only
-- what is declared below. Every table is STRICT, so a column holds only its declared type. A cascade relies on
-- `PRAGMA foreign_keys = ON`, which db.ts sets on every connection since SQLite does not store it.
-- Keys: a user is its username, and a tag and a group of tags are their names. `id` is unique over the whole table, `number` only within its
-- parent: a comment is its task and its number, a draft its author and its number. A column that points at a user is named by the role it holds,
-- `author`, `assignee`, `actor`, else `username`. Every table that belongs to a task starts with `task_`.
-- A list that belongs to a row is a child table, never a JSON column: a read packs it with json_group_array. The JSON
-- columns are events.data and drafts.data, documents that no read filters on; a tag rename finds and rewrites the tags
-- in drafts.data.
-- AUTOINCREMENT on the ids of tasks, events, and chat messages: an id is never reused after a delete. A
-- restore keeps the counters at the higher of the two databases' (BackupService.restoreBackup), so a task id in a link never
-- names a second task.

-- A user; see models/user.ts. Never renamed and never deleted by the app: every author, member, and assignee column below,
-- and task_repeat_dones.actor, point here without a cascade, so a script that renames or deletes a user must first rewrite or delete the
-- rows that refer to it. The events keep the usernames as written and have no key here, so a rename leaves them alone.
-- A new database has no user: the first one is the admin made at /setup.
CREATE TABLE users (
	username      TEXT    NOT NULL PRIMARY KEY,
	password_hash TEXT    NOT NULL,        -- argon2id from Bun.password; never leaves core
	is_admin      INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)), -- a boolean in the API
	created_at    TEXT    NOT NULL,
	-- The last draft number given from 1 to 99, 0 before the first: the next draft takes the next free one. Stored, since
	-- the drafts left do not tell it. Written by the draft service, with no event; never leaves core. A restore sets it
	-- back, unlike the id counters.
	draft_cycle_position INTEGER NOT NULL DEFAULT 0 CHECK (draft_cycle_position BETWEEN 0 AND 99)
) STRICT, WITHOUT ROWID;

-- A login session, never exposed by the API. Created at login and deleted at logout; the expired ones of every user
-- are deleted at each login, and a password change deletes the user's other sessions. A browser holds at most one
-- push subscription per site, and a session is one browser, so the subscription is three columns here and ends with
-- the session; see models/push.ts.
CREATE TABLE sessions (
	token_hash    TEXT    PRIMARY KEY, -- SHA-256 hex of the cookie token; the token itself is never stored
	username      TEXT    NOT NULL REFERENCES users (username),
	expires_at    TEXT    NOT NULL,    -- the last use plus 30 days, moved forward at most once a day
	push_endpoint TEXT,                -- the push service's URL for this browser; NULL: no push on this device
	push_p256dh   TEXT,                -- the browser's public key, base64url
	push_auth     TEXT,                -- the browser's auth secret, base64url
	-- The three push columns are set together or not at all.
	CHECK ((push_endpoint IS NULL) = (push_p256dh IS NULL) AND (push_endpoint IS NULL) = (push_auth IS NULL))
) STRICT, WITHOUT ROWID;

-- The sessions of a user, for the delete on a password change and the push subscriptions of a user.
CREATE INDEX sessions_username ON sessions (username);

-- An endpoint is one browser, so it belongs to one session: a login there takes it off the old session row.
CREATE UNIQUE INDEX sessions_push_endpoint ON sessions (push_endpoint) WHERE push_endpoint IS NOT NULL;

-- A task; see models/task.ts. The id is the task's public number. The app never deletes a row; the cascades below serve a
-- script that does.
CREATE TABLE tasks (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	title       TEXT    NOT NULL,
	body        TEXT    NOT NULL,                    -- '' when empty, never null
	closed_at   TEXT,                                -- null means open
	due_date    TEXT,
	assignee    TEXT    REFERENCES users (username), -- an editor or a manager of the task; the app keeps it so
	repeat_days INTEGER CHECK (repeat_days IS NULL OR repeat_days >= 1), -- null: the task does not repeat
	author      TEXT    NOT NULL REFERENCES users (username),
	created_at  TEXT    NOT NULL,
	updated_at  TEXT    NOT NULL                     -- the last change to the task or its comments; the list order
) STRICT;

-- The open tasks of an assignee, the Mine tab of the task list. Partial: the closed ones are never listed this way.
CREATE INDEX tasks_assignee_open ON tasks (assignee) WHERE closed_at IS NULL;

-- The members of a task with their roles, one row each; `members` in models/task.ts. Every read of a task, a list, a search,
-- or an activity is limited to the tasks whose rows name the reader. The "at least one manager" rule is the app's.
CREATE TABLE task_members (
	task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
	username TEXT    NOT NULL REFERENCES users (username),
	role     TEXT    NOT NULL CHECK (role IN ('manager', 'editor', 'viewer')),
	PRIMARY KEY (task_id, username)
) STRICT, WITHOUT ROWID;

-- The tasks a user reads: every list starts here.
CREATE INDEX task_members_username ON task_members (username, task_id);

-- The tag names on a task, one row each; `tags` in models/task.ts. A name `tags` has is a known tag, any other one in grey:
-- no foreign key, so a deleted tag leaves its name here.
CREATE TABLE task_tags (
	task_id INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
	name    TEXT    NOT NULL,
	PRIMARY KEY (task_id, name)
) STRICT, WITHOUT ROWID;

-- The tasks carrying a name: the tag filter of a list, a rename, and the counts per tag.
CREATE INDEX task_tags_name ON task_tags (name, task_id);

-- A comment; see models/comment.ts. Its key is the task and the number, 1 for the first comment of the task, then the
-- highest plus one. A row goes only with its task.
CREATE TABLE task_comments (
	-- Internal: the stable integer key the search index `comment_search` needs, since a VACUUM may renumber a rowid
	-- that is not declared. Never leaves core; the API, the events, and the links name a comment by its number.
	id         INTEGER PRIMARY KEY,
	task_id    INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
	number     INTEGER NOT NULL CHECK (number >= 1), -- the link /t/42#c3; a restore may give a lost one's number again
	author     TEXT    NOT NULL REFERENCES users (username),
	body       TEXT    NOT NULL,
	created_at TEXT    NOT NULL,
	UNIQUE (task_id, number) -- also the comments of a task, and their count on every task read
) STRICT;

-- A group of tags: an icon and a place for the tags in it, and two rules for them on a task; see `TagGroup` in models/tag.ts.
-- Owned by the tag service.
CREATE TABLE tag_groups (
	name       TEXT    NOT NULL PRIMARY KEY, -- exact match
	icon       TEXT    NOT NULL,             -- the name of a Tabler icon, not checked here; the code has the drawing
	position   INTEGER NOT NULL,             -- the order of the groups; a delete leaves a gap
	created_at TEXT    NOT NULL,
	-- The rules, booleans in the API. The task service applies them in a write of a task; the database checks nothing,
	-- so a task may hold what a rule turned on later forbids.
	one_per_task   INTEGER NOT NULL DEFAULT 0 CHECK (one_per_task IN (0, 1)),  -- a task holds at most one tag of the group
	clear_on_close INTEGER NOT NULL DEFAULT 0 CHECK (clear_on_close IN (0, 1)) -- closing a task takes the group's tags off it
) STRICT, WITHOUT ROWID;

-- A tag: a name with an optional color and an order, one list for every user; see models/tag.ts. Owned by the tag service, which also
-- writes the names in task_tags. Tasks and drafts name tags, they do not reference this table: a rename
-- rewrites task_tags and drafts.data in the same transaction, a delete leaves the name on the tasks and in the drafts.
CREATE TABLE tags (
	name       TEXT    NOT NULL PRIMARY KEY, -- exact match
	color      TEXT,                         -- NULL: a plain tag
	position   INTEGER NOT NULL,             -- the order within the group; a delete leaves a gap
	created_at TEXT    NOT NULL,
	-- NULL: no group. A rename of the group follows here, and its delete leaves the tag with none. No index: the tags are
	-- few and read whole.
	group_name TEXT REFERENCES tag_groups (name) ON UPDATE CASCADE ON DELETE SET NULL
) STRICT, WITHOUT ROWID;

-- One write of the data, one row, of a task or of anything else; see models/event.ts, which also lists what writes none.
-- Rows are never updated. Written by the app inside the transaction of the change, never by a trigger: SQLite cannot
-- know who acted. `data` is JSON: its keys vary with the kind, it is read whole, and no query filters on its
-- content. The id is global: the activity and the notifications need one order over every task.
CREATE TABLE events (
	id         INTEGER PRIMARY KEY AUTOINCREMENT, -- the order of the events; the id of a done that the event recorded
	kind       TEXT    NOT NULL,                  -- the subject and the verb in the past, `task.updated`; `kind` in models/event.ts
	task_id    INTEGER REFERENCES tasks (id) ON DELETE CASCADE, -- set on a task's event, NULL on any other
	actor      TEXT    NOT NULL,                  -- a username as written; no key, so a rename of the user leaves it
	data       TEXT    NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'), -- `data` in models/event.ts
	created_at TEXT    NOT NULL,                  -- the write's time
	-- A kind names its subject: every event of a task starts with `task.`, and no other one does.
	CHECK ((task_id IS NOT NULL) = (kind LIKE 'task.%'))
) STRICT;

-- The events of a task, oldest first: by id, since the clock may step back and the id never does. The events of no
-- task, the admin's events page, are its NULL part, newest first. Unique for the key of task_repeat_dones.
CREATE UNIQUE INDEX events_task ON events (task_id, id);

-- One press of Done on a repeating task; `repeatDones` in models/task.ts. Keyed by the event that recorded it, an event of
-- the same task, whose actor the row repeats: the state of a task never reads from its events. `done_at` is the
-- event's time or an earlier one the user gave. The app deletes a task's rows when it drops the days; a removed done
-- goes, its event stays.
CREATE TABLE task_repeat_dones (
	event_id INTEGER PRIMARY KEY,
	task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
	done_at  TEXT    NOT NULL,
	actor    TEXT    NOT NULL REFERENCES users (username),
	FOREIGN KEY (task_id, event_id) REFERENCES events (task_id, id)
) STRICT;

-- The dones of a task, in the order they were recorded; a read sorts them by `done_at`.
CREATE INDEX task_repeat_dones_task ON task_repeat_dones (task_id, event_id DESC);

-- One item of a task's checklist; `checklist` in models/task.ts. Keyed by its text: two items of one task never share one.
-- Who checked an item and when lives only in the events.
CREATE TABLE task_checklist_items (
	task_id  INTEGER NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
	text     TEXT    NOT NULL,
	position INTEGER NOT NULL,                             -- the order of the list, from 0; a list change renumbers it
	checked  INTEGER NOT NULL CHECK (checked IN (0, 1)),   -- a boolean in the API
	PRIMARY KEY (task_id, text) -- also the items of a task, on every task read
) STRICT, WITHOUT ROWID;

-- An unread notification: the actor chose to tell this user about this event. Inserted in the event's transaction,
-- never for the actor; deleted when the user reads the task. Nothing is kept once read. A row of a task the user is
-- no longer a member of stays, hidden by every read, and shows again when the user is added back.
CREATE TABLE notifications (
	username TEXT    NOT NULL REFERENCES users (username),
	event_id INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	PRIMARY KEY (username, event_id) -- also the unread of a user, newest first
) STRICT, WITHOUT ROWID;

-- The cascade from the event.
CREATE INDEX notifications_event ON notifications (event_id);

-- The server's VAPID key pair for Web Push, one row at most, made on first use; see models/push.ts. A subscription is bound to
-- the key it was made with, so the keys stay with the subscriptions through every backup.
CREATE TABLE push_keys (
	id          INTEGER PRIMARY KEY CHECK (id = 1), -- the one row
	public_key  TEXT    NOT NULL,                   -- the uncompressed P-256 point, base64url
	private_key TEXT    NOT NULL                    -- the private scalar, base64url; never leaves core
) STRICT;

-- One message of a user to their AI agent and the answer to it; see models/chat.ts. Only the newest messages of a user are
-- kept: the chat service deletes the older ones on each send. A message has no answer and no error while the agent
-- writes; then exactly one of them is set, with the time. Writes no event.
CREATE TABLE chat_messages (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	username    TEXT    NOT NULL REFERENCES users (username),
	text        TEXT    NOT NULL,
	created_at  TEXT    NOT NULL,
	answer      TEXT,                                      -- the answer of the agent, markdown
	error       TEXT,                                      -- why the answer failed, in words for the user
	answered_at TEXT,                                      -- when the answer or the error came
	CHECK (answer IS NULL OR error IS NULL),
	CHECK ((answered_at IS NULL) = (answer IS NULL AND error IS NULL))
) STRICT;

-- The chat of a user, newest first, and the one message whose answer is awaited.
CREATE INDEX chat_messages_username ON chat_messages (username, id);

-- A draft of a new task, written by its author or by the agent of the chat; see models/draft.ts. Deleted when it becomes a
-- task or by its author or the agent. Writes no event. The key also finds the drafts of a user, too few to need an
-- index for their order.
CREATE TABLE drafts (
	author     TEXT    NOT NULL REFERENCES users (username),
	number     INTEGER NOT NULL CHECK (number >= 1), -- `DraftNumber` in models/task.ts; given again once the draft is gone
	data       TEXT    NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'), -- `DraftFields` in models/draft.ts
	created_at TEXT    NOT NULL,
	updated_at TEXT    NOT NULL,
	PRIMARY KEY (author, number)
) STRICT, WITHOUT ROWID;

-- Full-text search over the current text of the tasks and their comments; see the search service. Two FTS5 indexes
-- over the rows themselves (external content), so the text is not stored twice: `task_search` over the title and the
-- body, rowid the task id, and `comment_search` over the body, rowid the internal `task_comments.id`. Kept by the
-- triggers below, not by the services: an index needs no actor, and a trigger also sees the deletes a cascade makes.
-- An FTS5 delete must repeat the values indexed, so every trigger folds the old text the same way as the new.
-- `unicode61` folds the case of every script and drops the accents of Latin; it keeps `ё` apart from `е`, so the
-- index holds `е` for both, and the search service folds a query the same way. `rebuild` would re-read the unfolded
-- rows: the indexes are filled by the triggers only.
CREATE VIRTUAL TABLE task_search USING fts5(
	title, body, content = 'tasks', content_rowid = 'id', tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER tasks_search_insert AFTER INSERT ON tasks BEGIN
	INSERT INTO task_search (rowid, title, body) VALUES (new.id, replace(replace(new.title, 'ё', 'е'), 'Ё', 'Е'), replace(replace(new.body, 'ё', 'е'), 'Ё', 'Е'));
END;

-- Every task write sets both columns, so the WHEN skips the writes that leave the text as it was.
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
