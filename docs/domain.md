# Domain

Small by design: around 10 users and 50k tasks. These are expectations, not limits.
This is the summary. Every rule lives in a reference file in the code. The lists of these files are in
[architecture-common.md](architecture-common.md) and [architecture-taskwe.md](architecture-taskwe.md).

## Users

- No self-registration. Only an admin adds users, apart from the first admin. Every user sees the list of all users.
- A new database has no user. Until it has one, the app opens `/setup` instead of the login: a username and a
  password that create the first admin and log them in. Whoever opens a fresh server first becomes its admin.
- A user is a username and a password. The username is the user's key and the name every page shows; the same
  person has the same username in aiwe. An admin is a user with the admin flag. An admin sets the flag of any other
  user and cannot clear their own, so the app always keeps at least one admin.
- The admin flag gives no access to any task: an admin reads a task only as one of its members, like anyone. What the
  flag adds is the admin pages: users, tags with their groups, backups, and events. An admin is a trusted operator: a
  backup holds the whole database.
- A user changes their own password with the current one; an admin sets anyone's without it. A change ends every
  other session of that user.
- A session lasts 30 days from the last use.
- After 5 wrong passwords for a username within 15 minutes, its logins are refused until the window has passed. The
  count is in memory: a restart clears it.
- The app never renames or deletes a user. A rename, very rare, is a job for a separate tool while both apps are
  stopped. The events keep the usernames as written, so a rename rewrites the rows and leaves the events alone.

## Tasks

- A task has a number: #1, #2, ... One sequence, never reused and never changed, so a link or a `#42` in a text keeps
  working for good. The URL is `/t/{number}`. `#42` in a body or a comment, or its URL pasted, renders as a link with
  the task's title. A task the reader may not read and a number no task has show the same "unavailable", so a mention
  leaks nothing.
- A task is open or closed. Nobody deletes a task.
- Fields: title, body, author, members, assignee, tags, an optional due date (a day, with no time), the repeat
  below, and an optional checklist.
- A task has comments. The body and the comments are markdown, GitHub flavor. A comment has a number within its
  task, from 1, and its link is `/t/42#c3`. A restore of an older backup may give a lost comment's number to the next
  new comment of the task, so an old link then shows another comment of the same task.
- Every change of a task is one write: the fields, the members, the checklist and its ticks, close or reopen, the Done
  of a repeating task and a removed done, and a new or edited comment go in one patch, so one press of the user is one
  change, with one event and one notification. A patch that changes nothing is rejected. Apart from it, a task is only
  created. A patch names the
  tags added and removed, not the whole set, so two users' tag changes add up. A rule of a group may take other tags
  off in the same write, see Tags.
- A checklist is a list of items, each one line of text with a tick, in an order the editors set; an item has no
  assignee and no due date. The text is the item's key: two items of one task never have the same text. The new task
  form adds items; the patch adds, renames, and removes them, naming only the items it changes, like tags, so two
  users' changes add up. A new item goes at the end. The form's rows are dragged into a new order, and the patch then
  carries the whole order: the last write's order wins, and an item another user added meanwhile follows. A click on
  an item on the task page is a draft of the update form, not a write: the item turns orange, "not saved", the folded
  form opens with a Checklist row naming the clicked items, and Update sends them with the rest of the form. Other
  members see the ticks only after Update. The patch names only the items ticked and unticked, so two users' ticks add
  up; a tick on an item another user removed meanwhile changes nothing. The task page shows the checklist under the
  body with its progress, "2 of 3 checked", and a task row in a list shows it as 2/3.
- The body is the task's own text: any editor or manager rewrites it. A comment is a message: only its author edits
  it, and only while still an editor of the task; a manager or an admin who is not the author cannot. The pencil on
  one's own comment loads its text into the update form's box, marked "Editing comment #3", asking first when the box
  holds unsent text; Update saves it. While the box edits a comment, the write adds no new comment. A comment is never
  deleted: a mistake is edited.
- The task list shows every task the user reads, open or closed. It is filtered by tags, a task must carry every tag
  chosen, author, and assignee, and sorted by last update, creation, or due date; the default is last update, newest
  first. The filter is in the URL, so a view is a link. A user's own open tasks come as one list: the overdue and the
  due within 3 days first, soonest first, then the rest by last update, newest first, whatever their due date, so a
  routine due in months does not sit on top for good.

## Members

Each task has its own audience: a list of users, each with a role. There is no "everyone": a user added to the app
later sees no old task until a manager of it adds them.

| Role      | Can                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manager` | All an editor does, plus the member list: adds and removes users and changes their roles.                                                               |
| `editor`  | Edits the title, body, tags, assignee, due date, repeat, and checklist, ticks too; closes, reopens; presses Done and removes a mistaken done; comments. |
| `viewer`  | Reads the task and its history. Does not comment.                                                                                                       |

- The new task form starts with the author alone, as manager; the author adds people there, and a manager changes
  the list later in the one update form of the task. The author is always a manager of a new task. A person added
  gets `editor` unless picked otherwise. A task always keeps at least one manager.
- A member sees all of the task, its history included: every old text and every comment. A user taken off the list
  sees none of it again, their unread notifications of it included; added back, they see it all again.
- The assignee is an editor or a manager of the task. Taking the assignee off the list, or making them a viewer,
  clears the assignee in the same write. A task may have no assignee. The new task form picks the author as the
  assignee; the author may clear it. Picking there a user who may not be the assignee makes them an editor first: a
  non-member joins, a viewer is promoted.

## Repeating tasks

Clean the pool every 2 months, see the dentist every 6 months, check a device every 2 days: one task each, which never
ends. It carries a number of days, "every N days", and a list of dones.

- The days are a helper for the due date, not a rule. Setting them suggests a due date, today plus the days, and
  pressing Done records who did it and when and suggests the next one. The user may pick another day, or none. The
  task stays open. So a month is 30 days: the drift does not matter for a suggestion.
- A done may be recorded later than the work. The Done row's "On" field starts at today and takes an earlier day; a
  day after today is refused. The next due day follows that day plus the days until the user types another. Today is
  the moment of the write; a past day is its noon in the user's time zone, so the day holds for members a few zones
  away. The history line says "marked it done on 10 Dec" when the done's day is not the line's own. The dones sort by
  when the work was done.
- Any editor removes a mistaken done, through the update form: the trash icon on the done's line in the history marks
  it in orange, "not saved", and opens the form with a row naming it, "Remove done of 12 Dec"; Update removes it. The
  same write may remove several dones, set the due date back, add a comment, and notify. The due date moves only
  when the form sets it.
- The days are set with a new task or changed and removed later. Removing them drops the dones too. Closing the task
  keeps everything: that is how a routine ends.
- No task is ever created by the app. Nothing runs in the background.

## Tags

Tags do all the organization: an area of life (`music`, `health`) and a kind of action (`buy`) are both tags. A tag is
a name, like a GitHub issue label, shown everywhere as an icon and the name, never with a `#`, which marks a task
number. The icon is the one of the tag's group, or a plain tag with no group. Color is optional and kept for the few
tags that must stand out, such as `urgent`: those show in it, the rest in grey. There is one list for every user, and
every user sees every tag name, even when its tasks are hidden from them. The menu lists the tags; each opens the task
list filtered by it.

- A task carries its tags as names, any number of them. The list constrains what an editor adds, not what a task
  holds. A deleted tag leaves its name on the tasks, shown in grey after the known ones; a filter may name it, and a
  task keeps or drops it but never adds one. A tag of that name created later gives it a color and a place again.
- A name is unique, exact match.
- Only an admin creates, renames, recolors, reorders, and deletes tags, on `/admin/tags`. A new database has none: the
  app creates no tag on its own.
- A group holds tags of one kind, such as how soon to act or the areas of life. It has a name, an outline icon of Tabler
  Icons, found by English words, and a place among the groups. It sets the icon and the place of its tags, and the two
  optional rules below. A tag is in one group or in none. An admin makes the groups on
  `/admin/tags`. Their names show there and in the window that picks tags. Renaming a group keeps its tags in it;
  deleting it leaves them with no group, after the tags that had none.
- A group has two optional rules, which an admin turns on in the form of the group. They hold tags that mark a state,
  such as `started` and `paused`.
  - One tag per task: a tag of the group added to a task takes the group's other tags off it in the same write, so of two
    users' picks the last one stays. The tag picker of the task forms unticks them at the pick; the picker of the search
    does not, so a search finds a task with two. A new task, a draft, or an update that names two tags of the group is
    refused: nothing says which one to keep.
  - Clear on close: closing a task takes the group's tags off it in the same write, one that write adds included.
  - The history shows every tag a rule took off. A rule acts only in a write of a task and in the save of a draft: turning it on changes no task, a
    Done of a repeating task clears nothing, and a tag added to a closed task stays.
- An admin sets the order by dragging on `/admin/tags`: the groups among themselves, and a tag within its group or into
  another one. No form asks for a number. Tags sort by group, in the order of the groups, then by their order
  in the group. The tags with no group come last; a new tag goes last in its group, and a new group after the others.
  Every list of tags and the tags on a task follow this order, flat, with no group headings. Two places show the tags
  under their groups: `/admin/tags`, and the window that picks tags in the task forms and the search.
- Renaming a tag renames it on every task and every user's draft that carries it, in the same write, under the tag's own
  event. Nothing else moves: no `updatedAt`, no task event.
- There is no priority field. Tags such as `urgent` or `low`, in a group put first, do that.

## Events

Every change of data writes one event, in one list for the whole app: who acted, when, its kind, and what moved from
what to what. The kind names the subject and the verb in the past: `task.created`, `task.updated`, `tag.created`,
`tag.updated`, `tag.deleted`, the same three of `tagGroup`, `user.created`, `user.updated`,
`user.passwordChanged`, and `backup.restored`. An event of a task names the task; any other names none. Events are written in the same transaction as the change and never
updated. A write that changes nothing writes no event: a task write is rejected, a save of a tag, a group, or a user
succeeds.

Everything is recorded but a short list: the sessions, the passwords (a change is recorded as a fact), the unread
notifications, the push subscriptions and the server's key pair, the backup files (a restore is recorded), the
search indexes, the chat, the drafts with the last draft number of each user, and the order of the tags and of their
groups: a sorting is many drags, and the order changes no task. A tag dragged into another group is recorded, as a
change of its group. A new kind of data is recorded unless added to the list. So every other row can be rebuilt from the
events alone, in id order, the users without their passwords and last draft numbers, the tags and their groups without
their order, and with the usernames as they were before any rename by a script. The rows stay the
truth for every read; nothing replays the events. `Event` in `src/shared/models/event.ts` holds the list and the rule in full.

A user changes a task only through two forms, each one write with one event and one notify list: the new task form,
`task.created`, and the update form, `task.updated`. A tick, a removed done, and a comment edit are parts of the
update. Every task event moves the task's `updatedAt`. A tag rename rewrites the names on the tasks under its own
`tag.updated`, and a restore replaces everything under `backup.restored`: the tasks get no event and keep their
`updatedAt`.

- Creating a task records the task as written: title, body, assignee, members, tags, due date, repeat days, and the
  checklist's items.
- The one write of a task records only what differed: close or reopen, title, body, members, assignee, due date, tags
  added and removed, repeat days, checklist items ticked, unticked, added, renamed, removed, and reordered, the dones
  removed, the Done, the new comment with its text, and the comment edited with its text before and after.
  A member list records the whole list before and after; when it clears the assignee, the assignee change is in the
  same event. A Done is keyed by the event that recorded it, whose actor is the Done's; its time is the event's unless
  the event names an earlier one.
- Tags are named in events, a snapshot: the tasks' events keep the name, renamed or in grey; the tag's own events
  follow it. A rename or a delete of a group is one event of the group, with none for its tags.
- An event keeps the usernames as written.

A member of a task reads its events, oldest first by id: the clock may step back, the id never does. The task page
shows them as the task's activity, one entry per action: a comment, with its current text under the line, or a
change, any other event. Newest first or oldest first, comments only by default, with the changes shown on request. A
comment is shown only through its events: no read returns a comment row, and the page takes a text's history and its
current version from the same chain of edits.

The Activity page is the newest 300 events over every task the user reads, grouped by task, newest first,
each with an excerpt of the text it added.

An admin sees the events of the tags and their groups, the users, and the restores on `/admin/events`, newest first,
written like the history of a task. No task event shows there: the admin flag gives no access to tasks. Other users see none of these
events.

## Notifications

The actor says who should know. Creating and updating a task each take a list of members to notify, any number of
them, never the actor; the app adds nobody. The picker lists the task's members without the actor; the form ticks a
new assignee and a person added to the members, and the user unticks or adds. An unread notification is one event for
one user. It lives until the user opens the task, which clears the task's notifications up to the newest event shown,
or presses "Mark all read"; nothing is kept after that, so the app never knows who was told. The Notifications page
lists the unread in the Activity page's shape, newest first, over the tasks the user reads now: a user taken off a
task loses its rows from view, and they come back when the user is added again. The count in the menu is of tasks,
not events. A comment edit ticks nobody by itself: the author ticks people when the fix matters. An event of a tag, a
group of tags, a user, or a restore notifies nobody.

A user gets the same notifications as pushes on a phone: the Notifications page has a switch on a device that
can receive them, the installed app on iOS, and the phone shows each one while the app is closed, "#42 Clean the
pool", "alice commented: ...", the first 100 characters of a comment, one per task, and sets the app icon's badge to
the unread task count. The subscription belongs to the session, so it ends with it: on logout, on a password change,
or when the session expires. The server posts only to the push services of the known browsers, listed in
`src/shared/models/push.ts`; a browser with another one cannot turn push on. The server's push key pair is made on first
use and kept in the database. A restored or seeded database brings other
keys, and a phone then subscribes again on its next open. A push is sent after the write and may arrive late or
never; the unread rows stay the truth, and the app sets the badge from them on every open.

Not built: subscribing to every event of a task.

## Drafts

A draft is a new task not made yet: the fields of the new task form, kept on the server, so a draft saved on a phone is
finished on a computer. It keeps unfinished thoughts out of the tasks: a title alone is a draft. Unlike a task, a draft
writes no event, stands in no task list, and can be deleted.

- A draft has a number among the drafts of its author, short enough to say to the agent: "finish draft 27". The numbers
  go in a circle from 1 to 99: a new draft takes the next free one after the last one given. Only while all of these
  are in use, it takes the smallest free number from 100. So a number comes back once its draft is gone, and an old
  link in the chat may open another draft. It is written "Draft 27", never "#27", which is task 27.
- Only its author sees a draft. The author saves it from the new task form, with Save draft, and the agent of the chat
  writes it for them: one kind of draft, and each changes or deletes a draft the other made.
- A draft opens in the new task form. Save draft keeps the changes, Create makes the task and deletes the draft, and
  Delete draft deletes it. A draft does not keep who is ticked for a notification.
- A draft is checked at each write as a new task: an unknown user, an assignee who may not hold the task, or a tag the
  tag list lacks is refused.
- A changed draft is not overwritten: Save draft and Create are refused when the draft was written after the form
  opened it, by the agent or from another device, and the form keeps its text. A write of the agent compares nothing:
  the last one wins.
- A form left open never touches another draft that got its number meanwhile: Save draft and Delete draft are refused,
  and Create makes the task and leaves the other draft.

## Chat

Each user has a chat with an AI agent. It answers questions about the user's tasks, such as "What do I have this week?"
or "When was the pool last cleaned?", with links to the tasks. It also helps write new tasks: from what the user writes,
the agent makes a draft of a task, and the user corrects it in the new task form and creates the task. aiwe runs the
agent; a username names the same person in both apps, and aiwe decides who has an agent. taskwe gives the agent its
tools and writes its instructions.

- Only the user sees their chat. The agent acts as the user, with a short token that ends when taskwe
  learns that the answer ended, and after 5 minutes at the latest. It reads the usernames and the tag names and makes,
  changes, and deletes the user's drafts, those saved by hand too.
- The agent reads all that the user sees of tasks, and nothing more: open and closed tasks, comments, and the history. A
  task the user may not read is to it as one that does not exist. It cannot create or change a task, and what it reads
  clears no notification. A day in an answer is in the time zone of the browser that sent the message, as on the task page.
- An answer shows no picture, only its description, or its address without one. A browser loads a picture with no click,
  so an address made up by an agent that a comment misled could leak what the agent has read.
- One message at a time: the next one waits until the answer to the last one has ended. Each message goes with the last
  6 messages and the drafts as they are now, and aiwe starts a new session for it: the agent remembers nothing else.
  Only the newest 50 messages are kept.
- An answer is written, done, or failed, and is never lost in silence: a message aiwe does not take, aiwe down, not set
  up, or no agent for the user, fails at once with the reason, and so does an answer stopped by the user, one past 5
  minutes, or one aiwe lost in a restart. Nothing is sent again by itself and nothing is undone: a draft already made
  stays. The page asks for the state while an answer is written; nothing runs in the background.
- An answer ends with a link to each draft it made or changed, which opens the draft in the form.
- A user may dictate a message: voxo, a speech-to-text service, turns the sound into text, which shows in the box while
  the user speaks and is sent like a typed one. Until the dictation ends the box takes no typing. The microphone ends it,
  and so does Send, which then sends the message. Nothing of the sound is stored.
- A dictation starts from any page in one press: the microphone of the header, a large round button on a phone, or the D
  key opens the chat with the dictation on. So does Dictate in the menu of the installed app's icon, where the system
  has such a menu, as Android does. D does nothing in a text field, on the new task page, where it would lose the form,
  or while a task update is being saved.
- The user picks the speech model, and the browser keeps the pick; none is the default. With none picked, a dictation
  asks for the model first and starts on the pick. There is no microphone, in the chat or the header, while voxo is not
  set up, is down, or has no model.

## Search

One search over every task the user reads, of the current title, body, and comments of each task; the history in
the events is not searched. The query is plain words, no syntax: every word must be found in the task, each in its
title, its body, or any comment, as the start of a word, so `pool` finds `pools`. Case, the accents of Latin letters,
and `ё` against `е` do not count. There is no stemming, in any language: `задача` does not find `задачи`, `задач`
finds both.

The results rank by where the words were found: all in the title first, then all in the title and the body together,
then the rest, which needs the comments. Within each, the open before the closed, then by last update. A result found
in the body shows an excerpt of it; one found in a comment shows the comment's excerpt with its author and links to
the comment on the task page, `/t/42#c3`. The page has tabs for all, open, and closed, and a filter by tags.

The header's search is an icon on every page. From a tablet's width it opens the search box in the header; on the
search page the box is open with the text searched. Below that width it opens the search page, which has its own box. A number alone, `42` or `#42`, opens that
task instead.

## Backups

An admin makes a backup: a consistent copy of the whole SQLite file, written while the server runs, into `backups/`
next to the database, named by its UTC time, `taskwe-2026-09-12T10-30-00Z.db`. The admin page lists the files with
their size, newest last event first, and downloads any of them. An admin renames a backup to any file name of
letters, digits, dots, hyphens, and underscores ending in `.db`, such as `before-cleanup.db`; a file with another name
is not listed. An admin deletes a backup from the list. A backup holds everything, password hashes and sessions
included. A backup has the schema of the binary that made it: after a migration edit, it restores only with that binary.

The list shows what each file holds, read from the file on every load: its user and task counts, the time of its last
event of any kind, and its schema version. A file that does not open as a database, or lacks these tables, is listed last,
as unreadable. A few small indexed queries per file: the list stays cheap with many backups, and nothing is cached, so
files copied onto the host by hand show up as they are.

An admin uploads a backup: a file from their machine, saved under a name they choose, prefilled from the file's name.
The file is checked to hold info before it is kept; a name that is taken is refused. The upload only adds the file to
the list, so it can be inspected before a restore.

An admin restores a backup from the list, and the app keeps running. In this order: the file is checked, a backup of
the current database is made, and the file replaces `taskwe.db`. The check refuses a file that is not a SQLite
database, is damaged, or has a schema version or a schema other than the running build's, as the list shows it; then
nothing changes and no backup is made. Every session ends, the admin's and those saved in the file included, and everyone logs in again with the
passwords of that time. The number counters do not go back: a task written after the backup is lost, but its
number is not given to a new task, so a link or a `#42` in a chat never names a second task. Only a restore by hand
onto a lost database can reuse numbers. The draft numbers do go back.

Nothing runs on a schedule: the app makes a backup when asked, and at start before a migration, named
`taskwe-2026-09-12T10-30-00Z-before-v3.db`. When the app cannot start, a restore is by hand on the host, see
[deployment.md](deployment.md).

## Pages

The header, on every page: the logo, the search, the microphone, New task, and the user menu. On a phone the
microphone and New task float in the bottom right corner instead, except in the chat and the new task form. The home
pages, `/`, `/notifications`, `/drafts`, `/activity`, and `/chat`, have a left column: Notifications, hidden while empty, Tasks,
Drafts, with the number of drafts and hidden while there are none, Activity, Chat, then the
tags, each with the count of its open tasks the user reads. A tag with none is hidden, unless it is the tag of the
list shown; the filter button still reaches it. Tasks and a tag keep the tab of the task list open. A task,
`/t/{number}`, has the same column in a window from 1200px wide, with no item marked. Below a tablet's width there is
no column: the title of a home page opens the menu in a sheet from the bottom, without Notifications, which is a bell
in the header there, shown even with nothing unread.

The due date of an open task shows as "3 days late" in red, "Today" in orange, a weekday and a day within the next 7
days ("Sat 12"), else a day and a month ("10 Mar"), with the year when more than 12 months away.

| Page             | Shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`              | The task list, filtered by the URL, `?tag=family&tag=car`, so a view is a link. Three tabs: Mine, the open tasks assigned to the user, the due within 3 days first, not paged; Open and Closed, every task the user reads, sorted by the URL. `/` is Mine; Mine is hidden, and the page shows Open, while none of the user's open tasks match the filter. A row shows the assignee alone; the author is on the task page. A menu tag filters it and becomes its title. The other filters sit behind one button. |
| `/notifications` | The user's unread notifications, and the push switch of the device.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/drafts`        | The user's drafts of new tasks, last written first, each with its number. A draft opens in the new task form.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/activity`      | What changed lately in the user's tasks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/t/{number}`    | One task: its body, its members, its events with the comments, and the update form.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/search`        | The search results over the user's tasks, by status and tags, as a link.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/t/new`         | A new task: the author is its manager and its assignee, and adds members there. The header's "New task" leads here from every page; the task list presets its tags. The form has Save draft beside Create; with `?draft={number}` it is filled from a draft, and has Delete draft.                                                                                                                                                                                                                              |
| `/chat`          | The chat with the AI agent: the messages, oldest first, then the box for the next one.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/password`      | Change your own password.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/admin/tags`    | The tags by group, for an admin: each group with its tags under it, dragged into order.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/setup`         | The first admin of a database with no user; once a user exists, it leads to the login.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/admin/users`   | Users: add, set the admin flag, set a password.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/admin/events`  | The events of the tags and their groups, the users, and the restores, for an admin, newest first.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/admin/backups` | Backups: whether the database matches the build's schema; the files with what they hold and whether each matches it too, each to rename, download, restore, or delete; a button to make one, a form to upload one.                                                                                                                                                                                                                                                                                              |
