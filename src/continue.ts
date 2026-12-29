import { CONTINUE_PATH, SIGN_IN_PATH } from "./paths.ts";
import { continueScreen, respond } from "./pages.ts";
import { readCookies, redirect } from "./http.ts";
import { callEngine } from "./runtime.ts";
import { expired } from "./messages.ts";
import { followEngine } from "./follow.ts";
import { readSignedQuery } from "./signed-query.ts";
import { readSubmission } from "./sign-in-step.ts";
import type { Runtime } from "./runtime.ts";

/**
 * Asks whether to use the existing session at a site it has not been used at.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns The page, or a redirect to the sign-in page when there is no session.
 */
async function handleContinuePage(request: Request, runtime: Runtime): Promise<Response> {
	const signed = readSignedQuery(runtime, new URL(request.url).search.slice(1));
	if (signed === undefined) {
		return respond(request, expired());
	}
	const email = await runtime.engine.currentEmail(readCookies(request));
	return email === undefined
		? redirect(request, `${SIGN_IN_PATH}?${signed.query}`)
		: respond(request, continueScreen({ ...signed, email }));
}

/**
 * Signs in to the site with the existing session.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns A redirect to the site, or the page to go back to.
 */
async function handleContinueForm(request: Request, runtime: Runtime): Promise<Response> {
	const submission = await readSubmission(request, runtime);
	if (submission === undefined) {
		return respond(request, expired());
	}
	const { fields, signed } = submission;
	const email = await runtime.engine.currentEmail(readCookies(request));
	// The session may have ended since the page was shown, or another tab may have switched accounts.
	// The page knows what to do about either.
	if (email === undefined || email !== fields["email"]) {
		return redirect(request, `${CONTINUE_PATH}?${signed.query}`);
	}
	const agreed = await callEngine(runtime, request, {
		body: { accept: true, oauth_query: signed.query },
		path: "/oauth2/consent",
	});
	return followEngine(request, runtime, agreed);
}

export { handleContinueForm, handleContinuePage };
