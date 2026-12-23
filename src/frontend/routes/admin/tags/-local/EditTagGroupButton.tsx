import { ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import type { TagGroup } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { TagGroupModal } from "./TagGroupModal.tsx";

/** A pencil that opens the group modal on the group and saves its changes; `groups` is every group, for the modal's suggestions. */
export function EditTagGroupButton({ group, groups }: { group: TagGroup; groups: TagGroup[] }) {
	const updateMutation = api.mutations.useUpdateTagGroup(group.name);
	const [opened, setOpened] = useState(false);
	const close = () => {
		setOpened(false);
		updateMutation.reset();
	};
	return (
		<>
			<ActionIcon variant="subtle" color="gray" onClick={() => setOpened(true)}>
				<IconPencil size={18} />
			</ActionIcon>
			<TagGroupModal
				groups={groups}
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
