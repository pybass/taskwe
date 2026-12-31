import { Alert } from "@mantine/core";
import { type ErrorComponentProps, Navigate, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/httpClient.ts";
import { forgetSession } from "@/lib/queryClient.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";

/**
 * The error page of every route, set as the router's default. An `unauthorized` from a loader or a page means the session
 * ended: the query client has set the user to null, so forget their data and go to login, back here after. A
 * `not_found` means the record behind the URL is gone, so it gets the not-found page.
 */
export function RouteError({ error }: ErrorComponentProps) {
	// The address when the error showed: the location changes to the login URL while the navigation runs, and the
	// login URL must not become its own redirect.
	const href = useLocation({ select: (location) => location.href });
	const [from] = useState(href);
	const expired = error instanceof ApiError && error.code === "unauthorized";
	useEffect(() => {
		if (expired) forgetSession();
	}, [expired]);
	if (expired) return <Navigate to="/login" search={{ redirect: from }} replace />;
	if (error instanceof ApiError && error.code === "not_found") return <NotFoundPage />;
	return (
		<Alert color="red" title="Something went wrong" m="xl">
			{error instanceof Error ? error.message : String(error)}
		</Alert>
	);
}
