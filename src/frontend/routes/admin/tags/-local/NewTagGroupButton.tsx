import { Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { api } from "@/api/index.ts";
import { TagGroupModal } from "./TagGroupModal.tsx";

/** The "New group" button: opens the group modal and creates the group. */
export function NewTagGroupButton() {
	const createMutation = api.mutations.useCreateTagGroup();
	const [opened, { open, close }] = useDisclosure(false, { onClose: createMutation.reset });
	return (
		<>
			<Button variant="default" onClick={open}>
				New group
			</Button>
			<TagGroupModal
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
