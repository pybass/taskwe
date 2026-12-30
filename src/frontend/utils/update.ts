import type { RegisteredRouter } from "@tanstack/react-router";
import { canReload, MARK_TASK_READ, queryClient } from "../api/index.ts";

/** Whether the next move is the user's own; read and cleared when a move starts. */
let byUser = false;

/** Say that the `navigate` call after this one is the user's move, not the app's. A link and a step back need no call. */
export function markUserMove(): void {
	byUser = true;
}

/**
 * Once a new build is on the device, reload the page the user's next move to another path opens, so the new build takes
 * over. The moves the app makes itself, such as the one after a save, never reload: a reload would drop the toast and
 * the cleanup that follow them. A write on its way puts the reload off to a later move, since a reload would cancel it.
 */
export function reloadOnMove(router: RegisteredRouter): void {
	// Every click sets it anew, so a move the leave guard stopped does not count for a later one.
	document.addEventListener(
		"click",
		(event) => {
			byUser = event.target instanceof Element && event.target.closest("a[href]") !== null;
		},
		{ capture: true },
	);
	router.history.subscribe(({ action }) => {
		if (action.type !== "PUSH" && action.type !== "REPLACE") byUser = true;
	});

	let reloads = false;
	router.subscribe("onBeforeNavigate", ({ pathChanged, toLocation }) => {
		// The microphone: a page just loaded has had no tap yet, and a browser tab gives it no sound without one.
		reloads =
			byUser &&
			pathChanged &&
			!new URLSearchParams(toLocation.searchStr).has("dictate") &&
			canReload() &&
			queryClient.isMutating() === 0;
		byUser = false;
	});
	// Once the new page is shown: until then the old one's leave guard is still there and would ask a second time.
	router.subscribe("onRendered", () => {
		if (!reloads) return;
		reloads = false;
		// A task page marks itself read as it opens, and does it again after the reload.
		const writes = queryClient.isMutating({ predicate: ({ options }) => options.mutationKey !== MARK_TASK_READ });
		if (canReload() && writes === 0) location.reload();
	});
}
