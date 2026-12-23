import { Group, Paper, Table, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { Tag } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { DeleteButton } from "@/components/DeleteButton.tsx";
import { TagGroupMark, TagMarks } from "@/components/TagMarks.tsx";
import { EditTagButton } from "./EditTagButton.tsx";

/** The tag list in its order with each tag's group, position in it, color, and an edit and a delete per row. */
export function TagTable({ tags }: { tags: Tag[] }) {
	const deleteMutation = api.mutations.useDeleteTag();
	return (
		<Paper withBorder>
			{tags.length === 0 ? (
				<Text c="dimmed" p="md">
					No tags yet.
				</Text>
			) : (
				<Table.ScrollContainer minWidth={600}>
					<Table>
						<Table.Thead>
							<Table.Tr>
								<Table.Th>Group</Table.Th>
								<Table.Th w={90}>Position</Table.Th>
								<Table.Th>Tag</Table.Th>
								<Table.Th>Color</Table.Th>
								<Table.Th w={100} />
							</Table.Tr>
						</Table.Thead>
						<Table.Tbody>
							{tags.map((tag) => (
								<Table.Tr key={tag.name}>
									<Table.Td>
										{tag.groupName === null ? (
											<Text span size="sm" c="dimmed">
												none
											</Text>
										) : (
											<TagGroupMark name={tag.groupName} />
										)}
									</Table.Td>
									<Table.Td>
										<Text span size="sm" c="dimmed" ff="monospace">
											{tag.position}
										</Text>
									</Table.Td>
									<Table.Td>
										<TagMarks tags={[tag.name]} />
									</Table.Td>
									<Table.Td>
										<Text span size="sm" c="dimmed" ff="monospace">
											{tag.color ?? "none"}
										</Text>
									</Table.Td>
									<Table.Td>
										<Group gap={4} justify="flex-end" wrap="nowrap">
											<EditTagButton tag={tag} tags={tags} />
											<DeleteButton
												title="Delete tag"
												message={`Delete the tag "${tag.name}"? The tasks keep the name, in grey.`}
												onConfirm={() =>
													deleteMutation.mutate(tag.name, {
														onSuccess: () => notifications.show({ message: "Tag deleted", color: "green" }),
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
				</Table.ScrollContainer>
			)}
		</Paper>
	);
}
