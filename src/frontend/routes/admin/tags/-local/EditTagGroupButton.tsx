import { ActionIcon } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconPencil } from "@tabler/icons-react";
import type { TagGroup } from "#shared/models/tag.ts";
import { api } from "@/api/index.ts";
import { TagGroupModal } from "./TagGroupModal.tsx";

/** A pencil that opens the group modal on the group and saves its changes. */
export function EditTagGroupButton({ group }: { group: TagGroup }) {
	const updateMutation = api.mutations.useUpdateTagGroup(group.name);
	const [opened, { open, close }] = useDisclosure(false, { onClose: updateMutation.reset });
	return (
		<>
			<ActionIcon variant="subtle" color="gray" onClick={open}>
				<IconPencil size={18} />
			</ActionIcon>
			<TagGroupModal
				group={group}
				opened={opened}
				onClose={close}
				pending={updateMutation.isPending}
				error={updateMutation.error}
				onSubmit={(input) =>
					updateMutation.mutate(input, {
						onSuccess: () => {
							notifications.show({ message: "Group saved", color: "green" });
							close();
						},
					})
				}
			/>
		</>
	);
}
