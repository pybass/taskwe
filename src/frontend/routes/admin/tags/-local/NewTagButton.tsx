import { Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { api } from "@/api/index.ts";
import { TagModal } from "./TagModal.tsx";

/** The "New tag" button: opens the tag modal and creates the tag. */
export function NewTagButton() {
	const createMutation = api.mutations.useCreateTag();
	const [opened, { open, close }] = useDisclosure(false, { onClose: createMutation.reset });
	return (
		<>
			<Button onClick={open}>New tag</Button>
			<TagModal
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
