// The search params of an address, given to the router in place of its own JSON format.

/**
 * The search params as plain query parameters, `?tag=family&tag=car`, so a view is a link a person can read and type.
 * Every value comes out a string, and a key given twice or more an array: each route's schema coerces and wraps.
 */
export function parseSearch(text: string): Record<string, unknown> {
	const params = new URLSearchParams(text);
	const search: Record<string, unknown> = {};
	for (const key of params.keys()) {
		const values = params.getAll(key);
		search[key] = values.length === 1 ? values[0] : values;
	}
	return search;
}

/** The inverse of `parseSearch`: an array as its key repeated, any other value as its text; `undefined` is left out. */
export function stringifySearch(search: Record<string, unknown>): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(search)) {
		for (const item of Array.isArray(value) ? value : [value]) if (item !== undefined) params.append(key, String(item));
	}
	const text = params.toString();
	return text === "" ? "" : `?${text}`;
}
