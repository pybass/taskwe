import { PushConfig, PushDevice } from "#shared/models/push.ts";
import { operations } from "#shared/operation.ts";

/** Web Push on the device of the caller's session. */
export const pushApi = operations({
	getPushConfig: { method: "GET", path: "/api/push/config", answer: PushConfig },
	setPushSubscription: { method: "PUT", path: "/api/push/subscription", body: PushDevice },
	removePushSubscription: { method: "DELETE", path: "/api/push/subscription" },
});
