# Architecture

## Stack

- Bun 1.5: runtime, package manager, bundler, test runner
- Backend: `Bun.serve`, no web framework
- Frontend: React, [TanStack Router](https://tanstack.com/router) and [Query](https://tanstack.com/query), [Mantine](https://mantine.dev/)
- Schemas: [zod](https://zod.dev/), shared by both sides
- Database: SQLite

## Layout

One Bun process serves the API and the web app. The code is four folders:

- `src/backend/`: the application and the HTTP server in front of it.
- `src/frontend/`: a React single-page app. `Bun.serve` bundles it from `index.html` and serves it for every path
  that is not `/api/*`. Under `just dev` a change of a component or a style reaches the open page in place, and a change
  of a route file reloads it.
- `src/shared/`: every model of the app and the description of its API, for the server and all clients, see
  [Shared](#shared). It never imports Bun, the DOM, or React.
- `scripts/`: `dev.ts` runs the server, restarts it on a backend change, and keeps the route tree fresh; `deploy.ts`
  builds and ships the binary.

A request goes: browser → `web` route → `Api` → a service → SQLite. [Backend](#backend) explains the
backend half of that path, from the inside out.

## Shared

`src/shared/` has three layers. `api/` imports `models/`, and both import the root:

- The root holds what knows nothing about tasks: `base.ts`, the primitives of every model; `error.ts`, the error answer;
  `operation.ts`, how an operation is described.
- `models/`: every model of the app, one file per entity: the data, and every body and query. A model is a zod schema, or
  a plain type when nothing parses it. A form in the browser and the server validate with the same schema.
- `api/`: the operations, one file per entity: the method, the path, and the models that go in and out. `ops` in
  `api/index.ts` holds them all.

A model stands in `models/` also when only the server uses it now, as `Comment` or what the agent of the chat reads. There
may be several clients, and nobody knows which model the next one needs. So all models have one place, and none moves when
an operation starts to use it. A `models.ts` of a feature in core is about the rows of the database: their columns, and
how a row becomes one of these models. Logic that one side uses stays on that side.

Core never imports `api/` or `operation.ts`, so it knows no paths and no methods.

An operation is described once, and both sides use the description. `serve` in `web/http.ts` makes its route: it checks
the input, runs the handler, and sends the answer. `call` in `src/frontend/api/httpClient.ts` sends the request and
checks the answer. The type check fails when an operation of `ops` has no handler, when an answer lacks a field, and when
a call has a wrong input. To add an operation:

1. Write its method in `Api`, with the contract.
2. Describe it in `src/shared/api/` under the name of that method. A new file goes into `ops`.
3. Give it a handler in `web/routes/`. A new file goes into `web/server.ts`.
4. Call it in `src/frontend/api/`, in a query or a mutation.

Not described: `/mcp`, whose format the MCP protocol sets, and what is not plain JSON: the upload and the download of a
backup, the sound of a dictation, and the script of voxo. Their routes stand in `web/routes/` by path.

## Backend

The backend is built around one idea: **the whole application lives in `core`, and `core` knows nothing about who
calls it.** Everything else is a thin client.

**Core.** `src/backend/core/` is the whole application: the database, the schema migrations, and every operation.
It has no notion of a request, a response, or HTTP. The class `Core` (`core/core.ts`) is a container: it opens the
SQLite file, runs the migrations, and builds one service per feature. A test or a script creates a `Core` and calls
the services directly, as the system: `Core` trusts its caller.

**Database.** `core/db/` holds the connection, the schema, the migrations, and the parser of a JSON column; the
queries live in the services.
`db.ts` opens the file with strict named parameters, so a missing `$param` throws instead of
binding null, and turns foreign keys on for the connection. `schema.sql` is the full current schema, with a
comment on every table and column; a new database is made from it at the latest version. `migrations.ts`
brings an older database up and is append-only: a released migration never changes, and a mistake is fixed by a new
one. Every schema change adds a migration and makes the same change in `schema.sql`; the one test of the project
checks that both give the same structure. The app refuses a database a newer build has migrated. The search indexes
are the one thing the database writes on its own: triggers keep them in step with the tasks and the comments.

**Services.** A feature is one job, and its service is the code for it, in `core/features/<name>/service.ts`, with a
`models.ts` next to it when the rows need parsing. Most features serve one record, such as `task` or `tag`: the
service holds the SQL for that record and the rules every caller must obey, such as "an assignee must be an editor of
the task".
A feature can also be a system job, such as `backup`, which owns no record and works on the files under the data
path. Every
service is built with `Core` and reaches the rest of the app only through it: `this.core.db` for SQL,
`this.core.services.<other>` for another feature. There is no other wiring. A service never asks who acts: a username
comes in as data.

**Push.** The one thing core does after a transaction: `core/features/push/service.ts` posts to the phones' push
services, one HTTPS request per subscribed device, called by the task service after a write that notified someone
and never awaited. A failed push is logged, since the write is done and nobody waits for the push. `Core` takes
`SITE_URL` for it, the contact every push names; the web layer reads the same variable to decide whether the session
cookie is `Secure`.

**aiwe.** The chat service, `core/features/chat/service.ts`, is the one client of aiwe, which runs the AI agent of the
chat: it sends a message, asks for the answer, and stops it, over the API of aiwe with `AIWE_URL` and `AIWE_TOKEN`, which
`Core` takes. So the methods of the chat in `Api` are async. It gives the agent a short token per message, kept in
memory: a restart ends them. Nothing polls in the background: the page asks for the chat, and the chat asks aiwe.

**voxo.** The dictation service, `core/features/dictation/service.ts`, is the one client of voxo, which turns speech into
text, with `VOXO_URL` and `VOXO_TOKEN`, which `Core` takes. The browser runs voxo's own page script and sends the sound to
taskwe, which passes it on: the token of voxo never reaches a browser.

**Icons.** The icon service, `core/features/icon/service.ts`, holds every outline icon of Tabler, for the groups of tags.
The browser gets the drawings of the groups' icons and of the icons a search found, since the whole library is some
megabytes. It is the one service built without `Core`: it needs no database. The app's own icons are components of
`@tabler/icons-react`, bundled one by one. Keep it and `@tabler/icons` at one version.

**Api.** `core/api.ts` is the checked door into `Core`, for any client that acts for a user. A method takes the session
token, resolves the user through the `session` service, checks the role in the task or the admin flag, and then calls
the services. The methods of the agent of the chat take its short token instead. Every access rule is stated and checked there, with one exception: the login lockout, 5
wrong passwords in 15 minutes, lives in the web layer, since it counts requests, which core never sees.

**Errors.** An operation of core throws one error on purpose, `AppError` (`core/errors.ts`), with a code and an English
text for the user. The codes are `ErrorCode` in `src/shared/error.ts`, which says when to add one. Every error answer of
the API is `{ code, message }`. The web layer alone maps a code to an HTTP status, in `web/http.ts`. A client acts on the
code and shows the message; for a code it does not know, it goes by the status, so an installed app outlives a new code. A
failure of another app is an `external_service`; its refusal is an `invalid_request`. Any other error is a bug, answered as
`internal`. The web layer logs both the failures and the bugs to stderr with the method and the path. A service that turns
a failure into a normal answer, such as a failed message of the chat, logs it itself. There is no log file: on the host
stderr is the journal, see [deployment.md](deployment.md).

**Clients.** A client calls `Api` in-process and renders the result. `src/backend/web/` is the one client today: a
`Bun.serve` server whose routes check the input with the shared schemas, call one `Api` method, and return JSON. No
other rule lives there. One of its routes, `/mcp` in `web/routes/mcp.ts`, is the MCP server the agent of the chat
calls: each tool calls one method of the agent in `Api`. The tool names appear in the instructions the chat service
writes for the agent. A CLI would be another client, at the cost of an adapter and nothing more.

`main.ts` wires it: `new Api(new Core(DATA_PATH))`, then the server. `DATA_PATH` is the one folder of the app's files:
`taskwe.db` and `backups/`. `Core` opens the database there, gives `dataPath` to the services that work on files, and
swaps the file in on a restore, so `core.db` is read at call time and never kept.

## Frontend

`src/frontend/` is a single-page app on TanStack Router and Query, with Mantine for the UI.

- `routes/`: the pages. The route tree is `routes/routes.ts`, not the file names; `tsr generate` turns it into
  `routeTree.gen.ts`. A file the tree does not name is not a route, so a `-local/` folder holds the components of one
  page and a `-shared/` folder those of its siblings, next to the pages that use them. A route file with local
  components gets its own folder, so a layout and the index page never share one `-local/` (`auth/`, `home/`).
- `api/`: the one import for data. `api.queries.*` in loaders, `api.cache.*` and `api.mutations.*` in components.
  Every operation goes through `call`, which checks the answer. A query key follows the API path where it can, so
  invalidating a prefix refetches every query under it.
- `components/` and `utils/`: what more than one page uses.

No accessibility work: no screen reader support, so no `aria-*` attributes and no hidden text for icon-only controls.

A username on a page is always the `Username` component: the person icon, then the name, in lists, sentences, and
property rows alike. Only text that must be a plain string, such as a toast, a modal title, or the label of a form
control, has the bare name.

CSS, in this order:

- Mantine props first (`mb="md"`, `c="dimmed"`, `miw={0}`), then an inline `style` for a single property. A `.css` file
  is for what those cannot say: grid areas, media queries, `:hover`, a descendant selector, or a block of properties.
- A component or page that needs CSS has one `.css` file beside it, named after it and imported by it. Every class in
  the file carries the owner's prefix (`task-row-*`, `tab-*`), and a file never styles another file's element.
- A file that writes a class name imports the `.css` that defines it. No class works through a transitive import.
- A class no one component owns, such as `list-toolbar` or `task-list`, lives in `app.css`, imported once by
  `main.tsx`. It is the only file with unprefixed classes, and it stays small.
- State the CSS reads goes in a `data-*` attribute, never a modifier class: `.tab[data-current]`, not `.tab-current`.
- Colors, spacing, and sizes are `var(--mantine-*)`. A breakpoint is Mantine's step in `em`, with a comment naming
  it. A raw `px` is for a hairline or the geometry of one drawing, with a comment.

The search params are plain query parameters, `?tag=family&tag=car`, not the router's JSON: every value reaches
`validateSearch` as a string, or an array of strings for a repeated key, so each schema coerces and wraps.

A route's loader prefetches its data, and the page reads the same query. The auth layout's loader loads the users,
the tags, their groups, and the task counts once, so every page under it reads them with no request. A loader reads
through `context.load`: the cached data when there is any, however old, else a fetch; the page's own query then refetches on
mount, so a page opens at once with what it showed last and refreshes behind. The server is the source of truth:
a write invalidates its query, and the page refetches. An `unauthorized` from any request means the session ended: the
browser drops every cached record, the persisted copy included, and opens the login page.

Offline: the installed app opens without a network and shows what it loaded last. `api/queryClient.ts` keeps a copy of
the query cache in localStorage, restored before the first render and dropped after a week or on a new build; `sw.js`
keeps the page, its bundle files, and the fonts in the browser's cache. A request that cannot reach the server fails at
once, the layout shows a banner until one gets through, and a page with nothing cached shows the error. A dead connection
gives no error, only silence, so the waits have limits: the page opens from the cache after 3 seconds, and a read fails
after 10. A write has no limit, since the server may have done it already. Nothing is queued: a write offline fails and
the user tries again.

Update: a phone keeps the installed app open for days, so the app replaces itself after a deploy. Every answer of the API
names the build in the `x-build` header, the hashed names of its script and stylesheet. An open page that lacks one of
them asks `sw.js` to download the new build, and once all of it is in the cache, the page of the user's next move to
another path reloads into it. The app does not reload:

- on an answer alone, which would lose the text being typed;
- on a move it makes itself, such as the one after a save;
- while a write is on its way or a dictation is ending, nor on the move that starts a dictation;
- without a network, since a new build starts without the persisted copy of the query cache;
- without a service worker, which some in-app browsers lack: nothing there can keep the files.

## Reference files

Below this doc, the code is the documentation. The rules of the data and the actions live in files whose first line
starts with `Reference file:`. Every export there carries its full contract. A rule is stated in full once, in its
reference file. Elsewhere it is repeated in at most one line, and never with more detail than the reference file has.
A pointer names a symbol, such as `Api.updateTask`, not a file. [domain.md](domain.md) is the summary; a reference
file is the source of truth.

| File                                | Holds                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `src/backend/core/api.ts`           | Every operation: who may call it, what it does, its side effects, its errors.                    |
| `src/backend/core/db/schema.sql`    | The SQLite schema: what the database enforces, the cascades, the indexes.                        |
| `src/shared/base.ts`                | The primitives: ids, timestamps, days, and the conventions of every field.                       |
| `src/shared/error.ts`               | The error answer of the API: its body, each code with its status, and when to add a new one.     |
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
