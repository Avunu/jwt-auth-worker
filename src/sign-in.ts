import { askForEmail, readSubmission } from "./sign-in-step.ts";
import { clientIp, withinLimit } from "./http.ts";
import { expired } from "./messages.ts";
import { readSignedQuery } from "./signed-query.ts";
import { requestPin } from "./request-pin.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { STATUS } from "./status.ts";
import { verifyPin } from "./verify-pin.ts";

/**
 * Shows the page a sign-in starts on.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns The page.
 */
async function handleSignInPage(request: Request, runtime: Runtime): Promise<Response> {
	const signed = readSignedQuery(runtime, new URL(request.url).search.slice(1));
	return respond(request, signed === undefined ? expired() : askForEmail(runtime, signed));
}

/**
 * Handles both forms of a sign-in: the one that asks for a code and the one that enters it.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns The next page, or a redirect to the site.
 */
async function handleSignInForm(request: Request, runtime: Runtime): Promise<Response> {
	const submission = await readSubmission(request, runtime);
	if (submission === undefined) {
		return respond(request, expired());
	}
	if (!(await withinLimit(runtime.env.RL_IP, clientIp(request)))) {
		const problem = {
			error: "Too many requests. Please wait a minute and try again.",
			status: STATUS.tooManyRequests,
		};
		return respond(request, askForEmail(runtime, submission.signed, problem));
	}
	return submission.fields["step"] === "verify"
		? verifyPin(submission)
		: respond(request, await requestPin(submission));
}

export { handleSignInForm, handleSignInPage };
