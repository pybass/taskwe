# taskwe

A simple task management system for families and small teams. One binary, one SQLite file, your own server.

taskwe is built for a close integration with aiwe, up to merging the two projects into one: the same person has the
same username in both.

- Each task has its own members, each a manager, an editor, or a viewer. Nobody else sees it.
- Tasks with a markdown body, a checklist, comments, tags, an assignee, a due date, and "every N days" repeats.
- One task list, filtered by tags, so a view is a link. The full history of every change. Notifications, with Web
  Push to phones.
- Search over every task you can read. Installs as a web app and opens offline.
- Backups and restore from the admin page.
- Drafts of new tasks: save one word, and finish it later on any device.
- A chat with an AI agent, run by aiwe, that answers questions about your tasks and writes drafts of new ones. A message
  may be dictated, with voxo.

## Requirements

- Server: a Linux host, x64 or arm64. The binary bundles the runtime and the web app, so nothing else.
- Development: [Bun](https://bun.sh) 1.5, [just](https://just.systems), and [uv](https://docs.astral.sh/uv/) for the git hooks.

## Run

`just build` makes `dist/taskwe` for Linux x64; `just build bun-linux-arm64` for arm64. The settings are environment
variables:

| Variable     | Default             | Meaning                                                                                  |
| ------------ | ------------------- | ---------------------------------------------------------------------------------------- |
| `DATA_PATH`  | `data`              | The folder of `taskwe.db` and `backups/`, created when missing.                          |
| `HOST`       | `127.0.0.1`         | The address to listen on.                                                                |
| `PORT`       | `3000`              | The port to listen on.                                                                   |
| `SITE_URL`   | `https://localhost` | The public address: `https:` makes the session cookie `Secure`, and every push names it. |
| `AIWE_URL`   | unset               | The address of aiwe, which runs the agents of the chat, such as `http://127.0.0.1:8000`. |
| `AIWE_TOKEN` | unset               | The token taskwe and aiwe share. Set both or neither; without them every message fails.  |
| `VOXO_URL`   | unset               | The address of voxo, which turns speech into text, such as `http://127.0.0.1:7711`.      |
| `VOXO_TOKEN` | unset               | What `voxo token` prints. Set both or neither; without them there is no microphone.      |

The first start creates an empty database. Until it has a user, the site opens `/setup`, which creates the first
admin: open it right after the start, since whoever opens it first becomes the admin.
[Deployment](docs/deployment.md) puts the binary on a host behind Caddy with one command.

The chat needs aiwe on the same server: give taskwe its address and a long token made up for the two apps, and write
the address of taskwe and the same token in the `[taskwe]` section of the `config.toml` of aiwe. Then set the agent of
each user in aiwe; a user without one gets an error in the chat.

The chat has a microphone when taskwe is given a [voxo](https://github.com/pybass/voxo) that runs with a speech model.
A browser gives the microphone only over HTTPS or on `localhost`.

## Development

`just` lists the recipes. `just sync` installs; `just dev` runs the server on port 3000 against `data/taskwe.db`,
`just dev 3001` on another port; `just seed` fills the database with demo data; `just check` runs the lint, the type
checks, and the tests. A release is a tag: bump `version` in `package.json`, commit, push, then `just release` checks
and tags `v<version>`.

## Docs

- [Domain](docs/domain.md): users, tasks, members, tags, and the rules of each.
- [Common architecture](docs/architecture-common.md): how the app is built, the same in all our apps: the stack, the code
  layout, and how to add a feature.
- [Architecture of taskwe](docs/architecture-taskwe.md): what is special in taskwe, and where each rule lives.
- [Rejected](docs/rejected.md): ideas turned down, with the reason for each.
- [Deployment](docs/deployment.md): one binary on one Linux host, behind Caddy.

## License

[MIT](LICENSE)
