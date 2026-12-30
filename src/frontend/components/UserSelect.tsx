import { Select, type SelectProps } from "@mantine/core";
import type { User } from "#shared/models/user.ts";
import { Username } from "@/components/Username.tsx";

/**
 * A picker of one of `users`, in the order given; the value is the username. Each option is the `Username` mark; the
 * closed field shows the bare name, as Mantine's Select does.
 */
export function UserSelect({ users, ...props }: Omit<SelectProps, "data" | "renderOption"> & { users: User[] }) {
	return (
		<Select
			data={users.map((user) => user.username)}
			searchable
			renderOption={({ option }) => <Username username={option.value} />}
			{...props}
		/>
	);
}
