// Web Push on this device.
import { queryOptions, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { PushDevice } from "#shared/models/push.ts";
import { call } from "@/lib/httpClient.ts";
import { subscribeToPush, unsubscribeFromPush } from "@/utils/push.ts";

/** The server's push key. It never changes, so it never goes stale. */
export function getPushConfig() {
	return queryOptions({
		queryKey: ["push", "config"],
		queryFn: () => call(ops.push.getPushConfig),
		staleTime: Number.POSITIVE_INFINITY,
	});
}

/** Binds the browser's push subscription to the session. Nothing cached changes. */
export function useSetPushSubscription() {
	return useMutation({
		mutationFn: (device: PushDevice) => call(ops.push.setPushSubscription, { body: device }),
	});
}

/**
 * Turns push on or off for this device. On: asks the browser's permission, subscribes at its push service with the
 * server's key, and binds the subscription to the session. Off: takes it off the session first, then drops the
 * browser's, since a browser subscription left behind is sent again on the next load and a server row is not. A
 * refused permission rejects with the message to show; only the browser's settings undo it. Nothing cached changes.
 * Call only when `canPush()`.
 */
export function useSetPushEnabled(vapidPublicKey: string) {
	return useMutation({
		mutationFn: async (on: boolean): Promise<void> => {
			if (!on) {
				await call(ops.push.removePushSubscription);
				await unsubscribeFromPush();
				return;
			}
			// The first await after the tap must be this one, or iOS drops the user gesture and denies.
			const result = await Notification.requestPermission();
			if (result !== "granted") throw new Error("Notifications are blocked for this app in the browser's settings.");
			await call(ops.push.setPushSubscription, { body: await subscribeToPush(vapidPublicKey) });
		},
	});
}
