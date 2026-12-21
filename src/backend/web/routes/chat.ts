import { NewChatMessage } from "#shared/chat.ts";
import type { Api } from "../../core/api.ts";
import { readJson, routes, withToken } from "../http.ts";

export function createChatRoutes(api: Api) {
	return routes({
		"/api/chat": {
			GET: withToken(async (token) => Response.json(await api.getChat(token))),
		},
		"/api/chat/messages": {
			POST: withToken(async (token, req) => Response.json(await api.sendChatMessage(token, await readJson(req, NewChatMessage)))),
		},
		"/api/chat/stop": {
			POST: withToken(async (token) => Response.json(await api.stopChatAnswer(token))),
		},
	});
}
