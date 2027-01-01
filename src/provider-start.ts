import { askForEmail, readSubmission } from "./sign-in-step.ts";
import { clientIp, withinLimit } from "./http.ts";
import { callEngine } from "./runtime.ts";
import { expired } from "./messages.ts";
import { followEngine } from "./follow.ts";
import type { ProviderName } from "./providers.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { SIGN_IN_PATH } from "./paths.ts";
import { STATUS } from "./status.ts";
import type { Submission } from "./sign-in-step.ts";

async function redirectToProvider(
	provider: ProviderName,
	submission: Submission,
): Promise<Response> {
	const { request, runtime, signed } = submission;
	// The signed request travels in this address, so a failed sign-in can carry on where it was.
	const returnTo = `${runtime.settings.issuer}${SIGN_IN_PATH}?${signed.query}`;
	const started = await callEngine(runtime, request, {
		body: {
			callbackURL: returnTo,
			errorCallbackURL: returnTo,
			oauth_query: signed.query,
			provider,
		},
		path: "/sign-in/social",
	});
	return followEngine(request, runtime, started);
}

/**
 * Sends somebody to a provider to sign in there.
 *
 * @param provider - The provider whose button was pressed.
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns A redirect to the provider, or the page to go back to.
 */
async function startAtProvider(
	provider: ProviderName,
	request: Request,
	runtime: Runtime,
): Promise<Response> {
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
	return redirectToProvider(provider, submission);
}

export { startAtProvider };
