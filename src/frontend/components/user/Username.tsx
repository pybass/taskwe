import { Text } from "@mantine/core";
import { IconUser } from "@tabler/icons-react";
import "./username.css";

/**
 * A small dimmed user icon, then the username in medium weight: the one look of a person on every page. The mark is
 * plain inline text that never wraps inside, so a comma after it stays on its line and a parent can ellipsize it; the
 * icon sits on the text's center and scales with it. A `null` username is the icon with "Unassigned", dimmed: the state
 * of a task nobody holds, shown where a name would be.
 */
export function Username({ username }: { username: string | null }) {
	return (
		<Text
			span
			inherit
			fw={username === null ? undefined : 500}
			c={username === null ? "dimmed" : undefined}
			style={{ whiteSpace: "nowrap" }}
		>
			<IconUser size="1.1em" stroke={2} className="username-icon" />
			{username ?? "Unassigned"}
		</Text>
	);
}
