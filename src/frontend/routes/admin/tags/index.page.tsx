import { Text } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/ui/PageHeader.tsx";
import { NewTagGroupButton } from "./-local/NewTagGroupButton.tsx";
import { TagGroupList } from "./-local/TagGroupList.tsx";

export const Route = createFileRoute("/_auth/_admin/admin/tags")({ component: TagsPage });

/** The one tag list of the app, by group, in its order: every user sees it, and editors put its tags on tasks. */
function TagsPage() {
	return (
		<>
			<PageHeader title="Tags" bottomActions={<NewTagGroupButton />} />
			<Text size="sm" c="dimmed" mb="md">
				Every user sees the tags in this order, each with the icon of its group. Drag a tag to move it within its group or to
				another one. A rename applies to every task and draft; a deleted tag stays on its tasks in grey.
			</Text>
			<TagGroupList />
		</>
	);
}
