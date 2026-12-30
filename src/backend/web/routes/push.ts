import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The routes of Web Push on the caller's device. */
export function createPushRoutes(api: Api) {
	return serve(ops.push, {
		getPushConfig: (token) => api.getPushConfig(token),
		setPushSubscription: (token, { body }) => api.setPushSubscription(token, body),
		removePushSubscription: (token) => api.removePushSubscription(token),
	});
}
