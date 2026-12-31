import { generateKeyPairSync } from "node:crypto";
import { sendNotification, WebPushError } from "web-push";
import { z } from "zod";
import type { PushPayload } from "#shared/models/push.ts";
import type { Core } from "../../core.ts";
import type { NewTaskEvent } from "../event/service.ts";

/** The body of a push, after the actor's name. */
function describe(event: NewTaskEvent): string {
	if (event.kind === "task.created") return "created the task";
	const { data } = event;
	if (data.commentAdded !== undefined) {
		// An excerpt: a push service refuses a payload over 4 KB, and a comment may hold 10,000 characters.
		const body = data.commentAdded.body;
		return `commented: ${body.length > 100 ? `${body.slice(0, 100)}…` : body}`;
	}
	if (data.closedAt !== undefined) return data.closedAt.to === null ? "reopened the task" : "closed the task";
	if (data.repeatDoneRecorded === true) return "marked the task done";
	if (data.members !== undefined) return "shared the task";
	if (data.checklist?.checked !== undefined) {
		const checked = data.checklist.checked;
		return checked.length === 1 ? `checked "${checked[0]}"` : `checked ${checked.length} items`;
	}
	// Named only when the write did nothing else.
	const only = Object.keys(data).length === 1;
	if (only && data.repeatDonesRemoved !== undefined) return "removed a done";
	if (only && data.commentEdited !== undefined) return "edited a comment";
	return "updated the task";
}

/** Owner of the `push_keys` table, and the one caller of the push services. The rules are in models/push.ts. */
export class PushService {
	constructor(private readonly core: Core) {}

	/**
	 * The server's VAPID key pair, base64url as Web Push wants them: the raw 65-byte public point and the 32-byte
	 * private scalar. Generated on the first call and kept in `push_keys`: a subscription is bound to the public key it
	 * was made with, so the pair lives as long as the database, backups included.
	 */
	getVapidKeys(): { publicKey: string; privateKey: string } {
		const stored = z
			.object({ publicKey: z.string(), privateKey: z.string() })
			.nullable()
			.parse(this.core.db.query("SELECT public_key AS publicKey, private_key AS privateKey FROM push_keys").get());
		if (stored !== null) return stored;
		// P-256 is the one curve Web Push allows. The JWK export gives the point as x and y and the scalar as d.
		const jwk = z
			.object({ x: z.base64url(), y: z.base64url(), d: z.base64url() })
			.parse(generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }));
		const keys = {
			publicKey: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]).toString(
				"base64url",
			),
			privateKey: jwk.d,
		};
		this.core.db.query("INSERT INTO push_keys (id, public_key, private_key) VALUES (1, $publicKey, $privateKey)").run(keys);
		return keys;
	}

	/**
	 * Send the task write `event` to every subscribed device of each of `usernames`, the users the write notified. Call
	 * after the transaction committed: the task row and the unread rows are read at once, and the sends run on their own
	 * after the return. Never throws: any error is logged, since the write is done and nobody waits for the push.
	 */
	sendTaskPush(event: NewTaskEvent, usernames: string[]): void {
		this.pushToDevices(event, usernames).catch((error) => console.error(`Push for task ${event.taskId} failed`, error));
	}

	/**
	 * The work of `sendTaskPush`. A send that fails is logged and stops no other device, and a 403, 404, or 410 forgets
	 * the subscription. Rejects on any other error, such as one of the database.
	 */
	private async pushToDevices(event: NewTaskEvent, usernames: string[]): Promise<void> {
		if (usernames.length === 0) return;
		const { taskId } = event;
		const title = `#${taskId} ${this.core.services.task.getTask(taskId).title}`;
		const body = `${event.actor} ${describe(event)}`;
		const vapidDetails = { subject: this.core.config.siteUrl, ...this.getVapidKeys() };
		const sends = usernames.flatMap((username) => {
			const subscriptions = this.core.services.auth.listPushSubscriptions(username);
			if (subscriptions.length === 0) return [];
			const unreadTaskCount = this.core.services.notification.countUnreadTasks(username);
			const payload: PushPayload = { taskId, title, body, unreadTaskCount };
			return subscriptions.map((subscription) => ({ subscription, payload: JSON.stringify(payload) }));
		});
		// All at once, so a push service that hangs until the timeout holds back no other device.
		const results = sends.map(async ({ subscription, payload }) => {
			const host = new URL(subscription.endpoint).host;
			try {
				// TTL in seconds: a phone off the network for a day still gets it; the badge it sets is corrected on open.
				// The timeout is the socket's, in ms: a push service that stops answering does not hold the send for good.
				await sendNotification(subscription, payload, {
					vapidDetails,
					TTL: 24 * 60 * 60,
					urgency: "high",
					timeout: 10_000,
				});
				console.log(`Push sent to ${host} for task ${taskId}`);
			} catch (error) {
				// The endpoint is a secret, and a WebPushError carries it, so the error is never logged whole.
				if (error instanceof WebPushError) {
					console.error(`Push to ${host} failed: ${error.statusCode} ${error.body}`);
					// 404 and 410: the browser dropped the subscription. 403: it was made with another server key, so no
					// push will ever reach it; the app subscribes again on its next open and sends the new one.
					if ([403, 404, 410].includes(error.statusCode)) {
						this.core.services.auth.clearPushSubscription(subscription.endpoint);
					}
				} else {
					console.error(`Push to ${host} failed`, error);
				}
			}
		});
		await Promise.all(results);
	}
}
