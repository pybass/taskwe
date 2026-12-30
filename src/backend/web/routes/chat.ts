import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of the chat with the agent. */
export function createChatRoutes(api: Api) {
	return serve(ops.chat, {
		getChat: (token) => api.getChat(token),
		sendChatMessage: (token, { body }) => api.sendChatMessage(token, body),
		stopChatAnswer: (token) => api.stopChatAnswer(token),
	});
}
