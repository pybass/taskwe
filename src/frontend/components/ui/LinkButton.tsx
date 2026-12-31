import { Button, type ButtonProps } from "@mantine/core";
import { createLink } from "@tanstack/react-router";
import type { Ref } from "react";

type MantineButtonProps = Omit<ButtonProps, "component"> & { ref?: Ref<HTMLAnchorElement> };

const MantineButton = (props: MantineButtonProps) => <Button component="a" {...props} />;

/** A router `Link` that looks like a Mantine `Button`; `to` and `params` are typed against the route tree. */
export const LinkButton = createLink(MantineButton);
