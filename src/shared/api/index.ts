import { authApi } from "./auth.ts";
import { backupApi } from "./backup.ts";
import { chatApi } from "./chat.ts";
import { dictationApi } from "./dictation.ts";
import { draftApi } from "./draft.ts";
import { eventApi } from "./event.ts";
import { notificationApi } from "./notification.ts";
import { pushApi } from "./push.ts";
import { searchApi } from "./search.ts";
import { tagApi } from "./tag.ts";
import { taskApi } from "./task.ts";
import { userApi } from "./user.ts";

/**
 * Every operation of the API, by group: `ops.task.getTask`. The server and the clients take the operations only from here,
 * and the type check fails when the server leaves out a group, so a client cannot call what is not served.
 */
export const ops = {
	auth: authApi,
	backup: backupApi,
	chat: chatApi,
	dictation: dictationApi,
	draft: draftApi,
	event: eventApi,
	notification: notificationApi,
	push: pushApi,
	search: searchApi,
	tag: tagApi,
	task: taskApi,
	user: userApi,
};
