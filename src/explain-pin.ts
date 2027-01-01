import { alreadySignedIn, locked } from "./messages.ts";
import { askForEmail } from "./sign-in-step.ts";
import type { AttemptResult } from "./guard-state.ts";
import { emailSchema } from "./address.ts";
import { pinScreen } from "./pages.ts";
import { readCookies } from "./http.ts";
import type { Screen } from "./pages.ts";
import { STATUS } from "./status.ts";
import type { Submission } from "./sign-in-step.ts";
import { z } from "zod";

/** The form a code is entered on, once it is known to be complete. */
interface VerifyForm {
	/** Identifies the page the code was sent for. */
	readonly challenge: string;
	readonly email: string;
	/** Sealed account at a provider that the code confirms the address of. */
	readonly identity?: string | undefined;
	readonly pin: string;
}

const verifyFormSchema: z.ZodType<VerifyForm> = z.object({
	challenge: z.uuid(),
	email: emailSchema,
	identity: z.string().optional(),
	pin: z.string().regex(/^\d{6}$/u),
});

/**
 * Asks for a new code because this one can never work.
 *
 * @param submission - The submitted form.
 * @returns The page.
 */
function startOver(submission: Submission): Screen {
	return askForEmail(submission.runtime, submission.signed, {
		error: "That code can no longer be used. Please request a new one.",
		status: STATUS.unauthorized,
	});
}

/**
 * Explains a code that was not even checked.
 *
 * @param submission - The submitted form.
 * @param form - The fields it was read into.
 * @param outcome - Why it was not checked.
 * @returns The page.
 */
async function explainUnchecked(
	submission: Submission,
	form: VerifyForm,
	outcome: AttemptResult["outcome"],
): Promise<Screen> {
	if (outcome === "unknown") {
		const current = await submission.runtime.engine.currentEmail(readCookies(submission.request));
		if (current === form.email) {
			return alreadySignedIn(submission.signed.tenant);
		}
	}
	return startOver(submission);
}

/**
 * Explains a code that was checked and is wrong.
 *
 * @param submission - The submitted form.
 * @param form - The fields it was read into.
 * @param locksFor - Minutes the address is now locked for, or zero.
 * @returns The page.
 */
function explainWrong(submission: Submission, form: VerifyForm, locksFor: number): Screen {
	const { signed } = submission;
	return locksFor > 0
		? locked(signed.tenant, locksFor)
		: pinScreen({
				...signed,
				challenge: form.challenge,
				email: form.email,
				error: "That code is incorrect or has expired. Please try again.",
				identity: form.identity,
				status: STATUS.unauthorized,
			});
}

export type { VerifyForm };

export { explainUnchecked, explainWrong, startOver, verifyFormSchema };
