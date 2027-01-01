import { endPreviousSession, returnToSite } from "./return-to-site.ts";
import { explainUnchecked, explainWrong, startOver, verifyFormSchema } from "./explain-pin.ts";
import { callEngine } from "./runtime.ts";
import { engineTarget } from "./follow.ts";
import { guardFor } from "./sign-in-step.ts";
import { respond } from "./pages.ts";
import type { Submission } from "./sign-in-step.ts";
import { unsealIdentity } from "./identity.ts";
import type { VerifyForm } from "./explain-pin.ts";

/**
 * Remembers the account at a provider whose address the code confirmed. The code is good either
 * way, so a failure only means being asked again next time.
 *
 * @param submission - The submitted form.
 * @param form - The fields it was read into.
 */
async function rememberIdentity(submission: Submission, form: VerifyForm): Promise<void> {
	const { engine, settings } = submission.runtime;
	const identity = await unsealIdentity(settings, form.identity ?? "");
	// The address can be changed on the page. The code then says nothing about the account.
	if (identity?.email !== form.email) {
		return;
	}
	try {
		await engine.linkIdentity(identity);
	} catch (error) {
		console.error("linking a confirmed account failed", error);
	}
}

async function arrive(submission: Submission, signedIn: Response): Promise<Response> {
	const { request, runtime } = submission;
	await endPreviousSession(request, runtime);
	const target = await engineTarget(signedIn, runtime.settings.issuer);
	return target === undefined
		? respond(request, startOver(submission))
		: returnToSite({ request, runtime, signedIn, target });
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
	await Promise.all([guard.succeed(), rememberIdentity(submission, form)]);
	return arrive(submission, signedIn);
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
