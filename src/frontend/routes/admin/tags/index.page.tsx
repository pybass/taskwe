import { Group, Text, Title } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { api } from "@/api/index.ts";
import { PageHeader } from "@/components/PageHeader.tsx";
import { NewTagButton } from "./-local/NewTagButton.tsx";
import { NewTagGroupButton } from "./-local/NewTagGroupButton.tsx";
import { TagGroupTable } from "./-local/TagGroupTable.tsx";
import { TagTable } from "./-local/TagTable.tsx";

export const Route = createFileRoute("/_auth/_admin/admin/tags")({ component: TagsPage });

/** The groups of tags, then the one tag list of the app, in its order: every user sees it, and editors put its tags on tasks. */
function TagsPage() {
	const hasGroups = api.cache.useTagGroups().length > 0;
	return (
		<>
			<PageHeader
				title="Tags"
				bottomActions={
					<Group gap="xs">
						<NewTagGroupButton />
						<NewTagButton />
					</Group>
				}
			/>
			<Text size="sm" c="dimmed" mb="md">
				One list for every user: by group, then smaller position first, ties by name. Every user sees every tag name and the icon
				of its group. A rename applies to every task and draft; a deleted tag stays on its tasks in grey.
			</Text>
			{hasGroups && (
				<>
					<Title order={5} mb="xs">
						Groups
					</Title>
					<TagGroupTable />
					<Title order={5} mt="lg" mb="xs">
						Tags
					</Title>
				</>
			)}
			<TagTable />
		</>
	);
}
