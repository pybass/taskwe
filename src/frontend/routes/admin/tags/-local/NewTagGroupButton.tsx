import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import type { TagGroup } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { TagGroupModal } from "./TagGroupModal.tsx";

/** The "New group" button: opens the group modal and creates the group; `groups` is every group, for the modal's suggestions. */
export function NewTagGroupButton({ groups }: { groups: TagGroup[] }) {
	const createMutation = api.mutations.useCreateTagGroup();
	const [opened, setOpened] = useState(false);
	const close = () => {
		setOpened(false);
		createMutation.reset();
	};
	return (
		<>
			<Button variant="default" onClick={() => setOpened(true)}>
				New group
			</Button>
			<TagGroupModal
				groups={groups}
				opened={opened}
				onClose={close}
				pending={createMutation.isPending}
				error={createMutation.error}
				onSubmit={(input) =>
					createMutation.mutate(input, {
						onSuccess: (group) => {
							notifications.show({ message: `Group "${group.name}" created`, color: "green" });
							close();
						},
					})
				}
			/>
		</>
	);
}
