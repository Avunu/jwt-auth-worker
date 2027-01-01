import { mergeCookies, readCookies, redirect } from "./http.ts";
import { callEngine } from "./runtime.ts";
import { CONTINUE_PATH } from "./paths.ts";
import { engineTarget } from "./follow.ts";
import type { Runtime } from "./runtime.ts";

/** A visitor who just signed in. */
interface Arrival {
	readonly request: Request;
	readonly runtime: Runtime;
	/** Better Auth's answer, with the new session. */
	readonly signedIn: Response;
	/** Where Better Auth wants to go next. */
	readonly target: string;
}

/**
 * Signing in on a site's own page is agreement enough to sign in there, so the "Continue as"
 * question Better Auth asks next is answered on the spot.
 *
 * @param arrival - The visitor.
 * @returns Where to go instead.
 */
async function agree(arrival: Arrival): Promise<string> {
	const { request, runtime, signedIn, target } = arrival;
	const { origin, pathname, search } = new URL(target);
	if (origin !== runtime.settings.issuer || pathname !== CONTINUE_PATH) {
		return target;
	}
	const agreed = await callEngine(runtime, request, {
		body: { accept: true, oauth_query: search.slice(1) },
		cookies: mergeCookies(readCookies(request), signedIn),
		path: "/oauth2/consent",
	});
	return (await engineTarget(agreed, runtime.settings.issuer)) ?? target;
}

/**
 * Ends the session a new one replaces, instead of leaving it to run out.
 *
 * @param request - The visitor's request, with the previous session's cookie.
 * @param runtime - The deployment.
 */
async function endPreviousSession(request: Request, runtime: Runtime): Promise<void> {
	if ((await runtime.engine.currentEmail(readCookies(request))) !== undefined) {
		await callEngine(runtime, request, { body: {}, path: "/sign-out" });
	}
}

/**
 * Sends somebody who just signed in on to the site.
 *
 * @param arrival - The visitor.
 * @returns The redirect.
 */
async function returnToSite(arrival: Arrival): Promise<Response> {
	return redirect(arrival.request, await agree(arrival), arrival.signedIn.headers.getSetCookie());
}

export { endPreviousSession, returnToSite };
