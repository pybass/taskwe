import { Group, Paper, Table, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { Tag, TagGroup } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { DeleteButton } from "@/components/DeleteButton.tsx";
import { TagGroupMark } from "@/components/TagMarks.tsx";
import { EditTagGroupButton } from "./EditTagGroupButton.tsx";

/** The groups in their order with each position, the number of its tags, and an edit and a delete per row. */
export function TagGroupTable({ groups, tags }: { groups: TagGroup[]; tags: Tag[] }) {
	const deleteMutation = api.mutations.useDeleteTagGroup();
	return (
		<Paper withBorder>
			<Table>
				<Table.Thead>
					<Table.Tr>
						<Table.Th w={90}>Position</Table.Th>
						<Table.Th>Group</Table.Th>
						<Table.Th>Tags</Table.Th>
						<Table.Th w={100} />
					</Table.Tr>
				</Table.Thead>
				<Table.Tbody>
					{groups.map((group) => (
						<Table.Tr key={group.name}>
							<Table.Td>
								<Text span size="sm" c="dimmed" ff="monospace">
									{group.position}
								</Text>
							</Table.Td>
							<Table.Td>
								<TagGroupMark name={group.name} />
							</Table.Td>
							<Table.Td>
								<Text span size="sm" c="dimmed">
									{tags.filter((tag) => tag.groupName === group.name).length}
								</Text>
							</Table.Td>
							<Table.Td>
								<Group gap={4} justify="flex-end" wrap="nowrap">
									<EditTagGroupButton group={group} groups={groups} />
									<DeleteButton
										title="Delete group"
										message={`Delete the group "${group.name}"? Its tags stay, with no group.`}
										onConfirm={() =>
											deleteMutation.mutate(group.name, {
												onSuccess: () => notifications.show({ message: "Group deleted", color: "green" }),
												onError: (error) => notifications.show({ message: error.message, color: "red" }),
											})
										}
									/>
								</Group>
							</Table.Td>
						</Table.Tr>
					))}
				</Table.Tbody>
			</Table>
		</Paper>
	);
}
