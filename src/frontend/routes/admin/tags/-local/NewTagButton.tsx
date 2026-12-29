import { Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconPlus } from "@tabler/icons-react";
import { api } from "@/api/index.ts";
import { TagModal } from "./TagModal.tsx";

/** The "Add tag" button of a section: opens the tag modal on `groupName`, null for no group, and creates the tag. */
export function NewTagButton({ groupName }: { groupName: string | null }) {
	const createMutation = api.mutations.useCreateTag();
	const [opened, { open, close }] = useDisclosure(false, { onClose: createMutation.reset });
	return (
		<>
			<Button variant="subtle" size="compact-sm" leftSection={<IconPlus size={14} />} onClick={open}>
				Add tag
			</Button>
			<TagModal
				groupName={groupName}
				opened={opened}
				onClose={close}
				pending={createMutation.isPending}
				error={createMutation.error}
				onSubmit={(input) =>
					createMutation.mutate(input, {
						onSuccess: (tag) => {
							notifications.show({ message: `Tag "${tag.name}" created`, color: "green" });
							close();
						},
					})
				}
			/>
		</>
	);
}
