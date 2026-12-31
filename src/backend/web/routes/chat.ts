import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of the chat with the agent. */
export function createChatRoutes(gate: AccessGate) {
	return serve(ops.chat, {
		getChat: (token) => gate.getChat(token),
		sendChatMessage: (token, { body }) => gate.sendChatMessage(token, body),
		stopChatAnswer: (token) => gate.stopChatAnswer(token),
	});
}
