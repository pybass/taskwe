import { Text } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { PageHeader } from "@/components/PageHeader.tsx";
import { NewTagButton } from "./-local/NewTagButton.tsx";
import { TagTable } from "./-local/TagTable.tsx";

export const Route = createFileRoute("/_auth/_admin/admin/tags")({ component: TagsPage });

/** The one tag list of the app, in its order: every user sees it, and editors put its tags on tasks. */
function TagsPage() {
	const tags = api.cache.useTags();
	return (
		<>
			<PageHeader title="Tags" bottomActions={<NewTagButton tags={tags} />} />
			<Text size="sm" c="dimmed" mb="md">
				One list for every user: smaller position first, ties by name. Every user sees every tag name. A rename applies to every
				task; a deleted tag stays on its tasks in grey.
			</Text>
			<TagTable tags={tags} />
		</>
	);
}
