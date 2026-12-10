import { Box, Divider } from "@mantine/core";
import { AppVersion } from "@/components/AppVersion.tsx";

/** The foot of every page outside the home pages, whose left column shows the version instead. */
export function Footer() {
	return (
		<footer>
			<Divider my="md" />
			<Box pb="md">
				<AppVersion size="sm" />
			</Box>
		</footer>
	);
}
