# Architecture of taskwe

What is special in taskwe. How the app is built in general is in [architecture-common.md](architecture-common.md): read it
first. What the app does is in [domain.md](domain.md).

## Where taskwe departs from the common architecture

- **Components.** All shared components are in one folder, `src/frontend/components/`, without `ui/` and a folder per
  feature. They are not moved yet.
- **Login limit.** The limit of failed logins, 5 in 15 minutes, is in `web/routes/auth.ts`, not in core. So it holds only
  for clients that come over HTTP.
- **Names.** Some features do not have one name in every layer. The login is `auth` in the API, `session` in core, and
  `user` in the models. The tools of the agent are in the models as `agent`, in the routes as `mcp`, and in core as
  `chat`. The icons have a service of their own, but their model and operation are with the tags.
- **Chat messages.** A message has an `id`, not a number in the chat of its user.
- **Events.** A stored event is read with more than the types: its schema also refuses an empty change. The same schema
  checks an event before it is written, to catch a bug of ours. So these checks never become stricter.

## Backend

**Restore of a backup.** `Core` replaces the database file while the app runs. So `core.db` is read at each call and never
kept in a variable of a service.

**Search.** The search indexes are the one thing the database writes on its own: triggers keep them in step with the tasks
and the comments.

**Push.** The one thing core does after a transaction: `features/push/service.ts` posts to the push services of the
phones, one HTTPS request per subscribed device. The task service calls it after a write that notified someone, and
never waits for it. A failed push is logged, since the write is done. `SITE_URL` is the contact that every push names.
The web layer reads the same variable to decide whether the session cookie is `Secure`.

**aiwe.** `features/chat/service.ts` is the one client of aiwe, which runs the AI agent of the chat. It sends a message,
asks for the answer, and stops it, with `AIWE_URL` and `AIWE_TOKEN`. It gives the agent a short token per message, kept
in memory: a restart ends them. Nothing polls in the background: the page asks for the chat, and the chat asks aiwe. A
failed message is a normal answer of the chat, with the reason in it, so the service logs the failure itself.

**The agent of the chat.** The agent calls the MCP server at `/mcp`, in `web/routes/mcp.ts`. Each tool calls one method of
the agent in `Api`, which takes the short token in place of a session token. The chat service names the tools in the
instructions it writes for the agent, so a renamed tool is changed there too.

**voxo.** `features/dictation/service.ts` is the one client of voxo, which turns speech into text, with `VOXO_URL` and
`VOXO_TOKEN`. The browser runs the page script of voxo and sends the sound to taskwe, which passes it on.

**Icons.** `features/icon/service.ts` holds every outline icon of Tabler, for the groups of tags. The browser gets only
the drawings it needs, since the whole library is some megabytes. It is the one service built without `Core`: it needs
no database. The icons of the app itself are components of `@tabler/icons-react`. Keep it and `@tabler/icons` at one
version.

**Routes without a description** in `src/shared/api/`: `/mcp`, the upload and the download of a backup, the sound of a
dictation, and the script of voxo.

**Log.** There is no log file: errors go to stderr with the method and the path of the request, which is the journal on
the host, see [deployment.md](deployment.md).

## Frontend

- **Username.** A username on a page is always the `Username` component: the person icon, then the name. Only text that
  must be a plain string, such as a toast, a modal title, or the label of a form control, has the bare name.
- **No accessibility work.** There is no screen reader support, so no `aria-*` attributes and no hidden text for controls
  with only an icon.
- **Search params** are plain query parameters, `?tag=family&tag=car`, not the JSON of the router. Every value reaches
  `validateSearch` as a string, or an array of strings for a repeated key, so each schema coerces and wraps.
- **Data of every page.** The loader of the auth layout loads the users, the tags, their groups, and the task counts once,
  so every page under it reads them with no request.
- **Cached data first.** A loader reads through `context.load`: the cached data when there is any, however old, else a
  fetch. The page's own query then fetches again. So a page opens at once with what it showed last.

### Offline

The installed app opens without a network and shows what it loaded last. `api/queryClient.ts` keeps a copy of the query
cache in localStorage, restored before the first render and dropped after a week or on a new build. `sw.js` keeps the
page, its bundle files, and the fonts in the cache of the browser.

- A request that cannot reach the server fails at once. The layout shows a banner until one gets through, and a page with
  nothing cached shows the error.
- A dead connection gives no error, only silence, so the waits have limits: the page opens from the cache after 3 seconds,
  and a read fails after 10. A write has no limit, since the server may have done it already.
- Nothing is queued: a write without a network fails, and the user tries again.
- The end of a session drops every cached record, the copy in localStorage included.

### Update

A phone keeps the installed app open for days, so the app replaces itself after a deploy. Every answer of the API names
the build in the `x-build` header, the hashed names of its script and stylesheet. An open page that lacks one of them
asks `sw.js` to download the new build. Once all of it is in the cache, the page of the user's next move to another path
reloads into it. The app does not reload:

- on an answer alone, which would lose the text being typed;
- on a move it makes itself, such as the one after a save;
- while a write is on its way or a dictation is ending, nor on the move that starts a dictation;
- without a network, since a new build starts without the persisted copy of the query cache;
- without a service worker, which some in-app browsers lack: nothing there can keep the files.

## Reference files

[domain.md](domain.md) is the summary of the rules. A reference file is the source of truth. These are the models of
taskwe. The reference files that every app has are in [architecture-common.md](architecture-common.md).

| File                                | Holds                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/shared/models/user.ts`         | A user and the username, the login body, the create body, and the setup of the first admin.      |
| `src/shared/models/tag.ts`          | A tag and a group of tags, and the bodies that create, change, and order them.                   |
| `src/shared/models/task.ts`         | A task, its members, repeat, and checklist, the role check, the task routes' bodies and queries. |
| `src/shared/models/comment.ts`      | A comment on a task, its number, and who adds and edits one.                                     |
| `src/shared/models/event.ts`        | Every event, what each kind records, what is not recorded, and the rebuild rule.                 |
| `src/shared/models/search.ts`       | A text search over the tasks: the query, what a word matches, and the ranked results.            |
| `src/shared/models/notification.ts` | The unread notifications of a user and the bodies that clear them.                               |
| `src/shared/models/push.ts`         | Web Push on one device: the server's key, a device's push address, and what a push carries.      |
| `src/shared/models/backup.ts`       | A backup file of the database, as the list of backups shows it.                                  |
| `src/shared/models/chat.ts`         | The chat with the AI agent: a message, its answer, and the send body.                            |
| `src/shared/models/agent.ts`        | What the agent of the chat reads of the tasks, and what it writes of a draft.                    |
| `src/shared/models/draft.ts`        | A draft of a new task, written by its author or the agent of the chat, and the save body.        |
