import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The routes of Web Push on the caller's device. */
export function createPushRoutes(gate: AccessGate) {
	return serve(ops.push, {
		getPushConfig: (token) => gate.getPushConfig(token),
		setPushSubscription: (token, { body }) => gate.setPushSubscription(token, body),
		removePushSubscription: (token) => gate.removePushSubscription(token),
	});
}
