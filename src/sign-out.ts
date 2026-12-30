import { messageScreen, respond } from "./pages.ts";
import { callEngine } from "./runtime.ts";
import { redirect } from "./http.ts";
import type { Runtime } from "./runtime.ts";

/**
 * Ends the session, so the next sign-in at any site asks for a PIN again.
 *
 * Better Auth's own version asks for confirmation unless the site sends an ID token, which the
 * WordPress plugin does not. This one signs out at once, and returns only to a tenant's own
 * origin.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns A redirect to the site, or a page that says it is done.
 */
async function handleSignOut(request: Request, runtime: Runtime): Promise<Response> {
	const signedOut = await callEngine(runtime, request, { body: {}, path: "/sign-out" });
	const cookies = signedOut.headers.getSetCookie();
	const target = new URL(request.url).searchParams.get("post_logout_redirect_uri") ?? "";
	const tenant = runtime.tenants.forReturnAddress(target);
	if (tenant !== undefined) {
		return redirect(request, target, cookies);
	}
	const response = await respond(
		request,
		messageScreen({ text: "You have been signed out.", title: "Signed out" }),
	);
	for (const cookie of cookies) {
		response.headers.append("Set-Cookie", cookie);
	}
	return response;
}

export { handleSignOut };
