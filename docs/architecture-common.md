# Common architecture

Last edited: 2026-12-31

How our apps are built: the parts, who calls whom, where things are, and how they are named. What is special in an app,
and where it departs from this file and why, is in its own `architecture-<app>.md`.

Each app has its own copy of this file, so nothing here is about one app. Any app may edit its copy, and changes the date
above. Changes from another copy are taken over one by one: never replace the whole file, since each copy may have edits
that the other lacks.

The examples use an imaginary feature, `note`.

## What kind of app this is

- An app with a backend and at least one client. The backend holds the data and all the rules.
- The web client is always there. A mobile app may be added later and uses the same API.
- The app has users, and they log in. The backend decides what each user may see and do.

## Stack

In every app:

| Library                                                                          | For                                            |
| -------------------------------------------------------------------------------- | ---------------------------------------------- |
| [Bun](https://bun.sh)                                                            | runtime, HTTP server, packages, bundler, tests |
| TypeScript                                                                       | the code of the backend and the clients        |
| SQLite, through `bun:sqlite`                                                     | the database                                   |
| [zod](https://zod.dev/)                                                          | the models, and the check of data from outside |
| React                                                                            | the web client                                 |
| [TanStack Router](https://tanstack.com/router)                                   | the pages and their addresses                  |
| [TanStack Query](https://tanstack.com/query)                                     | loading data from the server, and its cache    |
| `@tanstack/query-persist-client-core`, `@tanstack/query-async-storage-persister` | keeping the loaded data for work offline       |
| [Mantine](https://mantine.dev/)                                                  | the UI components, forms, and styles           |
| [Tabler Icons](https://tabler.io/icons)                                          | the icons                                      |
| [Biome](https://biomejs.dev/)                                                    | formatting and lint                            |
| [just](https://just.systems)                                                     | the commands                                   |

Only when an app needs it:

| Library                                         | For                      |
| ----------------------------------------------- | ------------------------ |
| `@dnd-kit/core`, `@dnd-kit/sortable`            | dragging                 |
| `react-markdown`, `remark-gfm`, `remark-breaks` | showing markdown         |
| `web-push`                                      | notifications on a phone |

There is no web framework on the backend and no ORM. The versions of the libraries are in
`package.json`, and that of Bun is in the README.

## Build and commands

`just build` makes one executable file with the server and the web client in it. One process serves both. All the data is
in one folder, with the SQLite file in it. The settings are environment variables.

The name of the app is the `name` in `package.json`. The executable, and on a server the user, the service, and the site
file, are named after it. So a new app copies `justfile` and `scripts/deploy.ts` and changes only what is special in it.

The commands have the same names in every app:

| Command        | Does                                                 |
| -------------- | ---------------------------------------------------- |
| `just sync`    | installs the dependencies                            |
| `just dev`     | runs the app for development                         |
| `just check`   | runs all the checks: `lint`, `test`, and an audit    |
| `just lint`    | checks the format, the lint rules, and the types     |
| `just test`    | runs the tests                                       |
| `just fix`     | formats the code and applies the safe fixes          |
| `just build`   | builds the executable file                           |
| `just deploy`  | builds the app and puts it on a server               |
| `just release` | checks the app, tags the version, and pushes the tag |

How a server is set up is in `docs/deployment.md` of each app.

## Features

A feature is one thing the app does, such as notes or search. It has the same name in every layer, from the models to the
components. A feature has files only in the layers it needs.

## Folders

```
src/
  shared/              what the server and the clients share
    models/            the models, one file per feature
    api/               the operations of the API, one file per feature
  backend/
    main.ts            reads and checks the settings, starts the app
    core/              the whole app, without HTTP
      core.ts          Core, Config
      accessGate.ts    AccessGate
      errors.ts        AppError
      db/              the connection, schema.sql, the migrations
      features/        one folder per feature
    web/               the HTTP server
      routes/          one file per feature
  frontend/
    main.tsx           starts the web client; the theme
    sw.js              the service worker
    routes/            the pages
    components/        what more than one page uses
    api/               the queries and the mutations, one file per feature
    lib/               what is the same in every app
    utils/             the helpers of this app
scripts/               development and deploy
tests/                 the tests
```

The calls go one way:

```
web client → web/ → AccessGate → service → SQLite
```

- `core/` never imports `web/`, `shared/api/`, or `shared/operation.ts`: it knows no paths and no methods of HTTP.
- `shared/` imports nothing of the backend or the frontend, and never Bun, the DOM, or React. So a mobile app can use it.
- Logic that only one side uses stays on that side.

## Shared

`api/` imports `models/`, and both import the files in the root. The root has only general files, the same in every app:

- `base.ts`: the basic types, such as an id, a time, and a day, and the values that arrive in a URL as strings.
- `error.ts`: the error answer of the API, and the HTTP status of each code.
- `operation.ts`: how an operation is described. Two functions use the descriptions: `serve` in
  `src/backend/web/http.ts` and `call` in `src/frontend/lib/httpClient.ts`.

**Models.** Every model of the app is in `models/`, also one that only the server uses now. It is a zod schema, or a plain
type when nothing parses it.

- A new value that a user sends is checked strictly: the length, the format, the allowed values. The form in the browser
  and the server use the same schema.
- What is stored is read with a loose schema, which checks only the types. So a limit can be made stricter later, and old
  records still open. The field still names its rule, `title: stored(NoteTitle)`, with `stored` from `base.ts`. Times,
  days, and fixed lists of values are types here: they are checked in full.
- What a user sends to name an existing record, such as a username in a path, is `stored` too: core looks it up.
- A form that sends only the changed fields does not check the others.
- The usual models have the same names in every feature: `Note` is the record, `NewNote` creates one, `NotePatch` changes
  only the given fields, `NoteListQuery` holds the search params of a list, and `NotePage` is one page of it.
- A function or a constant that both the server and a client use is beside its model, such as `defaultNoteOrder` or
  `NOTE_PAGE_SIZE`.

**Operations.** An operation of the API is described once, in `api/`: the method, the path, and the models that go in
and out. The server and every client use this description, so the type check finds a call that does not match the
server. The server checks what comes in, and the client checks the answer. The name of an operation is the name of its
method in `AccessGate`. Files, and protocols that are not ours, have routes of their own without a description.

A `GET` never does an action of the user, such as a change or a delete: the browser sends the session cookie also when
the user follows a link from another site.

## Backend

**Core.** `core/` is the whole app. It knows nothing of its clients or of the requests they send. The class `Core` opens
the database, creates one service per feature, and runs the migrations. The services are listed there by hand.

**Settings.** `main.ts` reads the environment variables, checks them, and gives `Core` all it needs as one object:
`new Core(config)`. The type `Config` is in `core.ts`, with a comment on every setting. A service reads a setting from
`this.core.config`, never from the environment. What only the HTTP server needs, such as its address, goes to `web/`.

**Services.** The code of a feature is in the folder `core/features/<feature>/`. Its service, `service.ts`, holds its SQL
and its rules.

- A service gets `Core` in its constructor and reaches everything through it: `this.core.db` for the database,
  `this.core.services.<other>` for another feature. There is no other wiring.
- A service trusts its caller and does not check who acts. A user comes in as data.
- One service writes to a table, and the comment on the service names its tables. Any service may read any table in its
  SQL. Several services write to one table only when there is a strong need, and the comment on each of them says why.
- How the rows of the database become models is in the service, or in `rows.ts` beside it. Another service that reads
  the same rows imports it.
- A write that changes several rows is one transaction.
- A transaction has no `await` in it: `bun:sqlite` commits at the first one, and a later error undoes nothing. Another app
  is called before or after the transaction.
- When the app calls another app, one service does it. The address and the token of that app never reach a client.

**AccessGate.** The class `AccessGate` is the only way into the app for a client. A client gets `AccessGate` and never
`Core`, so it cannot skip an access check.

- A method takes the session token, finds the user, checks that the user may do this, and calls the services.
- Only what comes before the login, such as the login itself, takes no token. An app may add methods with a token of
  another kind, such as that of an AI agent.
- All the access rules are here and nowhere else.

**Web.** `web/` turns HTTP into calls of `AccessGate`. It checks the input with the shared schemas, calls one method, and
sends the answer. It holds no rules of the app. It also serves the web client, for every path that is not of the API.
The web client keeps the session token in a cookie that its scripts cannot read.

## Database

- One SQLite file. The SQL is written by hand, in the services.
- `db/schema.sql` is the full current schema, with a comment on every table. A new database is made from it.
- `db/migrations.ts` brings an older database up to date. A migration is only added. A released one never changes, and a
  mistake is fixed by a new one. A change of the schema is made in both files.
- A test checks that `schema.sql` and the migrations give the same structure. Every app has this test, also a prototype:
  the schema is written in two places, and without the test they would differ unnoticed.
- Before it migrates an existing database, the app saves a copy of it in `backups/`, in the data folder.
- Each migration runs in one transaction. Foreign keys are off while it runs and are checked before it is saved.
- The app does not open a database that a newer version has migrated.
- `db/db.ts` opens the database, the same way in every app: foreign keys are on, and a missing query parameter is an error.
- Columns are `snake_case` in the database and `camelCase` in the code.

How a record is named:

- By its own name, when it has one: a user by the username.
- By a number inside its parent, when it belongs to one: comment 3 of a note.
- By an `id` in all other cases.

A field with the id of another record is named after it, such as `noteId`, never a bare `id`. A field that points to a
user is named by the role of the user, such as `author`, else `username`.

## Errors

- Core throws one class, `AppError`, with a code and a text for the user.
- Only `web/` turns a code into an HTTP status.
- Every error answer is `{ code, message }`. A client acts on the code and shows the message. For a code it does not
  know, it goes by the HTTP status, so an installed app works with a newer server.
- A new code is added only when a client must act differently on it.
- When another app fails, the code is `external_service`. When it refuses the request, it is `invalid_request`.
- Any other error is a bug. The client gets the code `internal`, without details.
- Bugs and failures of other apps go to the log, those of a request with its method and path. There is no log file: the
  log is stderr, which is the journal on a server.

## Frontend

**Pages.** `routes/routes.ts` lists all the pages and their addresses. A file that is not listed is not a page. The file
`routeTree.gen.ts` is made from this list and never edited. A page is a file `*.page.tsx`, and a frame around
several pages is a `layout.tsx`.

- What only one page uses is beside it, in `-local/`. Such a page has a folder of its own, so that a frame and a page
  never share one `-local/`.
- What a few neighbour pages use is beside them, in `-shared/`.
- What pages in different places use is in `components/`.

**Components.**

- `components/ui/`: what knows nothing of the data of the app, such as `PageHeader`.
- `components/<feature>/`: what belongs to one feature, such as `components/note/NoteRow.tsx`.
- A file has one main component and its name: `NoteRow.tsx`.
- `ui/` imports nothing of `api/` or of a feature folder. It may import `lib/` and `utils/`.

**Lib.** `lib/` has the code that knows nothing of the features: the call of an operation, the cache of the queries, the
work offline, the update to a new build, the search params, and the check of a form. It imports nothing of `api/`,
`components/`, or `routes/`.

**Data.** `api/` is the only place that calls the operations of the API. A feature has one file there, such as
`api/note.ts`, with its queries, which read, and its mutations, which write.

- A query has the name of its operation, and a mutation is a hook: `api.note.getNote(noteId)`,
  `api.note.useUpdateNote(noteId)`.
- The key of a query follows the path of the API where it can: `["notes", noteId]` for `/api/notes/:noteId`. So one call
  refreshes all the queries under a path. A query that must refresh with the notes, such as a search in them, has a key
  under `notes` too.
- A file takes the key of another feature from its query, `listNotes().queryKey`.
- The server is the source of truth. After a write, the queries it changed are usually loaded again.

**Loading.** A page loads its data in the `loader` of its route with `context.load`: the cached data, however old, else a
fetch. The component reads the same query with `useSuspenseQuery`, which refreshes old data. So a page opens at once with
what it showed last.

**Session.** Every page that needs a user is under the layout `auth`.

- Without a session, the layout sends the visitor to `/login?redirect=<address>`, and the login returns them there.
  `redirect` accepts only a path of this site.
- After a logout or an `unauthorized` error, the current user in the cache becomes null. The layout then forgets all the
  data and opens the login page.
- The loader of the layout loads what every page shows, such as the users.

**Search params** are plain query parameters, `?tag=a&tag=b`, not the JSON of the router. Every value arrives as a string,
or as an array for a repeated key, and the schema in `validateSearch` converts it. The defaults stay out of the address.

**Forms.**

- A form is `useForm` with a schema from `shared/`: `validate: zodResolver(NewNote)`.
- An error of the server is shown in the form, with `ErrorMessage`. A button without a form shows it in a toast.
- A form in a modal is mounted only while the modal is open, so it always starts fresh.

**Imports.** A file in the same folder or below it, or in a `-shared/` above it, is imported by a relative path. Any other
file of the frontend is imported by `@/`, and `src/shared/` by `#shared/`.

**Styles.**

- The props of Mantine come first, then `style` for a single property. A CSS file is for what these cannot do.
- The CSS file of a component is beside it and has its name: `note-row.css`. Its classes start with a prefix of
  the component: `note-row-title`. It never styles an element of another file.
- A file that uses a class imports the CSS file that defines it.
- A state that the CSS reads is a `data-*` attribute, not a class: `.tab[data-current]`, not `.tab-current`.
- Every CSS file belongs to one component or page. There are no common classes: the look of the whole app is the theme of
  Mantine, in `main.tsx`.
- Colors, spacing, and sizes are the variables of Mantine, and a breakpoint is its step in `em`. A raw `px` is only for a
  thin line or a drawing.

### Offline

The installed app opens without a network and shows what it loaded last. `lib/queryClient.ts` keeps the data, and `sw.js`
keeps the page and its files.

- A request that cannot reach the server fails at once. The layout shows a banner until one gets through, and a page with
  nothing cached shows the error.
- Nothing is queued: a write without a network fails, and the user tries again.
- The end of a session drops every cached record, the copy on the device included.

### Update

A phone keeps the installed app open for days, so the app replaces itself after a deploy. It downloads the new build in
the background, and the page of the user's next move to another path reloads into it. The rules are in `lib/build.ts` and
`lib/update.ts`. A reload waits for the mutations by itself. The rest the app has to say:

- Other work that a reload would break is given to `holdReload`.
- A page that a reload would break is named in `main.tsx`, in the call of `reloadOnMove`.
- A `navigate` that is the user's own move, such as a tap on a notification, has `markUserMove` before it. A `navigate`
  without it never reloads the page.
- A mutation that a page sends on its own as it opens has `meta: { background: true }`: a reload does not wait for it.

## Comments in place of documents

The full contract of the code is in its comments, not in the docs. A file that holds such a contract starts with
`Reference file:`. In every app these are:

| File                             | Holds                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/backend/core/accessGate.ts` | Every operation: who may call it, what it does, its side effects, its errors.                |
| `src/backend/core/db/schema.sql` | The SQLite schema: what the database enforces, the cascades, the indexes.                    |
| `src/shared/base.ts`             | The basic types: ids, times, days, and the conventions of every field.                       |
| `src/shared/error.ts`            | The error answer of the API: its body, each code with its status, and when to add a new one. |
| `src/shared/models/*.ts`         | The models of each feature. The app lists them in its own architecture file.                 |

A rule is stated in full once, in its reference file. Other places say it in one line at most and
name the symbol, such as `AccessGate.updateNote`, not the file.

## What a new app copies

These files know nothing of the features. A new app copies them from an existing one:

| File                                                   | Holds                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------ |
| `src/shared/base.ts`, `error.ts`, `operation.ts`       | the basic types, the error answer, how an operation is described         |
| `src/backend/core/errors.ts`                           | `AppError`                                                               |
| `src/backend/core/db/db.ts`                            | opens and migrates the database; one error text in it has the app's name |
| `src/backend/core/db/json.ts`, `sql.d.ts`              | reads a JSON column; the type of an imported `.sql` file                 |
| `src/backend/core/db/structure.ts`                     | compares the structure of two databases                                  |
| `tests/core.test.ts`, the test of the two schemas      | checks that `schema.sql` and the migrations give the same structure      |
| `src/backend/web/http.ts`, `build.ts`                  | `serve`, the error answers, and the name of the build                    |
| `src/frontend/lib/`, the whole folder                  | the code of the web client that knows no feature                         |
| `src/frontend/components/ui/`, what the app needs      | the general components                                                   |
| `src/frontend/sw.js`                                   | the work offline, the download of a new build, and push                  |
| `justfile`, `scripts/dev.ts`, `scripts/deploy.ts`      | the commands, the development server, and the deploy                     |
| `biome.json`, `bunfig.toml`, `tsr.config.json`         | the settings of Biome, Bun, and the generator of the routes              |
| `tsconfig.base.json`, both `tsconfig.json`             | the settings of TypeScript, for the backend and for the frontend         |
| `.editorconfig`, `.gitattributes`, `.gitignore`        | the settings of the editor and of Git                                    |
| `src/backend/web/assets.d.ts`, `src/frontend/css.d.ts` | the types of the imported images, `sw.js`, and CSS files                 |

An app without push removes the handlers of `push` and `notificationclick` from `sw.js`. With push, it changes there what
names its records.

Users and the login are features, but every app has them. So a new app also copies `user` and `auth` in every layer, with
their tables, the login page, and the layout `auth`, and takes out what is special in the other app. `lib/queryClient.ts`
needs them: when a session ends, it sets the cached current user to null, and the layout does the rest.

`main.ts`, `core.ts`, `accessGate.ts`, `web/server.ts`, and `main.tsx` name the features, and `index.html` and
`manifest.json` name the app, so a new app writes its own after the same model.

## How to add a feature

For the feature `note`:

1. `src/shared/models/note.ts`: its models.
2. `src/backend/core/db/`: its tables, in `schema.sql` and in a new migration.
3. `src/backend/core/features/note/service.ts`: `NoteService`, added to the list in `Core`.
4. `src/backend/core/accessGate.ts`: its methods, with the access checks.
5. `src/shared/api/note.ts`: its operations, added to `index.ts` there.
6. `src/backend/web/routes/note.ts`: its routes, added to `web/server.ts`.
7. `src/frontend/api/note.ts`: its queries and mutations, added to `index.ts` there.
8. `src/frontend/routes/` and `src/frontend/components/note/`: its pages, listed in `routes.ts`, and its components.
