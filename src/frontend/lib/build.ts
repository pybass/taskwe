// A new build of the app on the server: whether there is one, and whether it may replace the open page.
import { isOffline } from "./connection.ts";

/** The new build that is downloading or downloaded, as `x-build` names it; null while the server runs the page's own. */
let update: string | null = null;
let downloaded = false;
let holds = 0;

/**
 * Compare the build an answer of the server names, `x-build`, with the open page, and have sw.js download a new one.
 * `files` are the names of the build's script and stylesheet, or null when the server names none, as in development.
 * Without a worker nothing can keep the files, so such a page stays on its build until the user loads it again.
 */
export function checkBuild(files: string | null): void {
	if (files === null || files === update) return;
	if (!("serviceWorker" in navigator) || navigator.serviceWorker.controller === null) return;
	const isOpen = (file: string) => document.querySelector(`[src="/${CSS.escape(file)}"], [href="/${CSS.escape(file)}"]`) !== null;
	downloaded = false;
	update = files.split(" ").every(isOpen) ? null : files;
	if (update === null) return;
	// sw.js answers once the page and its bundle files are all in the cache. A later build may have come meanwhile.
	const finish = (ok: boolean) => {
		if (update !== files) return;
		downloaded = ok;
		// After a failure the next answer of the server tries again.
		if (!ok) update = null;
	};
	fetch("/").then(
		(response) => finish(response.ok),
		() => finish(false),
	);
}

/**
 * Whether the open page may reload into a new build: all of it is on the device, no work `holdReload` was given is
 * running, and the server answers. A new build starts without the data the old one kept, so offline it would be empty.
 */
export function canReload(): boolean {
	return downloaded && holds === 0 && !isOffline();
}

/** Keep the page from reloading into a new build until `work` settles: for work that goes on after its page is left. */
export async function holdReload<T>(work: Promise<T>): Promise<T> {
	holds++;
	try {
		return await work;
	} finally {
		holds--;
	}
}
