# Rejected

Ideas we decided against, each with its reason. Do not propose one again unless its reason no longer holds.

- **The app picks who gets a notification.** An earlier rule notified the assignee and the author on some events.
  It both spammed, the author got every change of their own task, and missed the people who cared but held neither
  role. Now the actor ticks the recipients on each write, and the app adds nobody.
- **Keep a record of who was notified.** Today an unread notification is deleted once the reader opens the task,
  so the app never knows who was told. The idea was a permanent record, so the task's activity could show
  "notified alice", or a read flag, so the sender could see it was seen. Rejected: nobody asked for it, and a
  notification is a message that matters while unread; nothing of it needs to stay after.
- **The author deletes their own untouched task.** Nobody deletes a task; it is closed. The idea was a "Delete" on
  the task page for the author while nobody else had acted on the task. Rejected: a misclick could take a big task
  the author had led alone, with every comment, and any rule that guards against it, such as "only with no event
  after the creation", makes the feature too narrow to matter. A task that bothers someone is closed.
- **A tag rename writes an event on every task renamed.** A rename rewrites the name on the tasks under the tag's own
  `tag.updated` and keeps their `updatedAt`. The idea was one event per task, moving its `updatedAt`. Rejected: the
  lists and Mine sort by last update, so renaming a busy tag would push every task that carries it to the top of
  every list; the Activity tab, the newest 300 events, would fill with one admin's click; and one action would write
  thousands of events. The one `tag.updated` already lets the rows rebuild from the events. The rename is a change of
  the tag, not of the task.
- **Avatars.** Users have no avatars, and none are planned: no picture, no round initial, no colored circle that
  stands for a person, in a list, a header, or anywhere else. People would be told apart by a letter and a color, and
  two users share a letter, such as anna and admin. A person always shows as the user icon and the name.
- **The task list grouped by date.** The idea was to split the list into sections by the due day, such as "Late",
  "Today", "This week", and "Later", or one heading per day. Rejected: a family or a small group has few tasks, so most
  sections would hold one task each, and the headings would take more room than the tasks. The list stays flat; the
  day's color marks a late task and one due today.
