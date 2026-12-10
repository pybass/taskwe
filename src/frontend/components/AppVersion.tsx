import { Text } from "@mantine/core";
import pkg from "../../../package.json";

/** The app's version and the browser's UTC offset, "taskwe v0.2.0 · UTC+3": the zone the dates on the page are in. */
export function AppVersion({ size }: { size: "xs" | "sm" }) {
	// "UTC+3", "UTC-5", "UTC+5.5".
	const offsetHours = -new Date().getTimezoneOffset() / 60;
	return (
		<Text size={size} c="dimmed">
			taskwe v{pkg.version} · UTC{offsetHours >= 0 ? "+" : ""}
			{offsetHours}
		</Text>
	);
}
