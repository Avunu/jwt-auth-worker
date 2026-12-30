import { explainUnchecked, explainWrong, startOver, verifyFormSchema } from "./explain-pin.ts";
import { mergeCookies, readCookies, redirect } from "./http.ts";
import { callEngine } from "./runtime.ts";
import { CONTINUE_PATH } from "./paths.ts";
import { engineTarget } from "./follow.ts";
import { guardFor } from "./sign-in-step.ts";
import { respond } from "./pages.ts";
import type { Submission } from "./sign-in-step.ts";
import type { VerifyForm } from "./explain-pin.ts";

/**
 * Sends somebody who just proved their address on to the site.
 *
 * @param submission - The submitted form.
 * @param signedIn - Better Auth's answer to the right code.
 * @returns The redirect.
 */
async function returnToSite(submission: Submission, signedIn: Response): Promise<Response> {
	const { request, runtime } = submission;
	const cookies = signedIn.headers.getSetCookie();
	const target = await engineTarget(signedIn, runtime.settings.issuer);
	return target === undefined
		? respond(request, startOver(submission))
		: redirect(request, await agree(submission, signedIn, target), cookies);
}

/**
 * Entering a PIN on a site's own page is agreement enough to sign in there, so the "Continue as"
 * question Better Auth asks next is answered on the spot.
 *
 * @param submission - The submitted form.
 * @param signedIn - Better Auth's answer to the right code.
 * @param target - Where Better Auth wants to go next.
 * @returns Where to go instead.
 */
async function agree(submission: Submission, signedIn: Response, target: string): Promise<string> {
	const { request, runtime } = submission;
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
 * @param submission - The submitted form.
 */
async function endPreviousSession(submission: Submission): Promise<void> {
	const { request, runtime } = submission;
	if ((await runtime.engine.currentEmail(readCookies(request))) !== undefined) {
		await callEngine(runtime, request, { body: {}, path: "/sign-out" });
	}
}

/**
 * Checks a complete code, whether it was typed or came with the emailed link.
 *
 * @param submission - The sign-in it belongs to.
 * @param form - The code and what it was sent for.
 * @returns A redirect to the site, or a page that says what was wrong.
 */
async function checkPin(submission: Submission, form: VerifyForm): Promise<Response> {
	const { request, runtime, signed } = submission;
	const guard = await guardFor(runtime, form.email);
	const attempt = await guard.attempt(form.challenge);
	if (attempt.outcome !== "allowed") {
		return respond(request, await explainUnchecked(submission, form, attempt.outcome));
	}
	const signedIn = await callEngine(runtime, request, {
		body: { email: form.email, oauth_query: signed.query, otp: form.pin },
		path: "/sign-in/email-otp",
	});
	if (!signedIn.ok) {
		return respond(request, explainWrong(submission, form, attempt.locksFor));
	}
	await Promise.all([guard.succeed(), endPreviousSession(submission)]);
	return returnToSite(submission, signedIn);
}

/**
 * Checks a PIN and, if it is right, signs the person in and returns them to the site.
 *
 * @param submission - The submitted form.
 * @returns A redirect to the site, or a page that says what was wrong.
 */
async function verifyPin(submission: Submission): Promise<Response> {
	const form = verifyFormSchema.safeParse(submission.fields).data;
	return form === undefined
		? respond(submission.request, startOver(submission))
		: checkPin(submission, form);
}

export { checkPin, verifyPin };
