import * as auth from "./auth.ts";
import * as backup from "./backup.ts";
import * as chat from "./chat.ts";
import * as dictation from "./dictation.ts";
import * as draft from "./draft.ts";
import * as event from "./event.ts";
import * as notification from "./notification.ts";
import * as push from "./push.ts";
import * as search from "./search.ts";
import * as tag from "./tag.ts";
import * as task from "./task.ts";
import * as user from "./user.ts";

// In a file of a feature, a query is named after its operation and is read with `useSuspenseQuery` or `context.load`; what
// starts with `use` is a hook. A query key follows the API path below /api where it can, so invalidating a prefix hits
// every query under it. The key of another feature is taken from its query, `listDrafts().queryKey`.

/** The queries and the mutations by feature, as `ops` has the operations: `api.task.getTask(taskId)`, `api.task.useCreateTask()`. */
export const api = { auth, backup, chat, dictation, draft, event, notification, push, search, tag, task, user };
