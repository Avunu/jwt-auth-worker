import { askForEmail, guardFor } from "./sign-in-step.ts";
import { clientIp, sha256Hex, withinLimit } from "./http.ts";
import type { Problem, Submission } from "./sign-in-step.ts";
import { locked } from "./messages.ts";
import type { PendingSignIn } from "./link.ts";
import { pinScreen } from "./pages.ts";
import type { Screen } from "./pages.ts";
import { sealLink } from "./link.ts";
import { sendPinEmail } from "./email.ts";
import { STATUS } from "./status.ts";
import { verifyTurnstile } from "./turnstile.ts";
import { z } from "zod";

const MAX_EMAIL_LENGTH = 254;

/** An email address, in the one spelling everything else uses. */
const emailSchema: z.ZodType<string> = z
	.string()
	.trim()
	.toLowerCase()
	.pipe(z.email().max(MAX_EMAIL_LENGTH));

const formSchema = z.object({
	"cf-turnstile-response": z.string().min(1),
	email: emailSchema,
});

type RequestForm = z.infer<typeof formSchema>;

/**
 * Looks for a reason not to email anybody, cheapest to abuse first.
 *
 * @param submission - The submitted form.
 * @param form - The fields it was read into.
 * @returns The problem, or nothing.
 */
async function findProblem(
	submission: Submission,
	form: RequestForm,
): Promise<Problem | undefined> {
	const { request, runtime } = submission;
	const human = await verifyTurnstile({
		remoteIp: clientIp(request),
		secret: runtime.settings.turnstileSecretKey,
		token: form["cf-turnstile-response"],
	});
	if (!human) {
		return { error: "Verification failed. Please try again.", status: STATUS.forbidden };
	}
	if (await withinLimit(runtime.env.RL_EMAIL, await sha256Hex(form.email))) {
		return undefined;
	}
	return {
		error: "Too many codes requested. Please wait a minute and try again.",
		status: STATUS.tooManyRequests,
	};
}

/**
 * Creates a code and emails it.
 *
 * @param submission - The submitted form.
 * @param destination - The email address, and the page the code is for.
 * @returns The cookie that makes the emailed link work, or nothing when no email was sent.
 */
async function sendPin(
	submission: Submission,
	destination: Pick<PendingSignIn, "challenge" | "email">,
): Promise<string | undefined> {
	const { runtime, signed } = submission;
	try {
		const pin = await runtime.engine.issuePin(destination.email);
		const { cookie, url } = await sealLink(runtime.settings, {
			...destination,
			pin,
			query: signed.query,
		});
		await sendPinEmail(runtime.env, destination.email, { pin, tenant: signed.tenant, url });
		return cookie;
	} catch (error) {
		console.error("sending a sign-in code failed", error);
		return undefined;
	}
}

/**
 * Emails a code unless the address is locked, and shows where to enter it.
 *
 * @param submission - The submitted form.
 * @param address - The email address.
 * @returns The page.
 */
async function openAndSend(submission: Submission, address: string): Promise<Screen> {
	const { runtime, signed } = submission;
	const challenge = crypto.randomUUID();
	const guard = await guardFor(runtime, address);
	const opened = await guard.open(challenge);
	if (opened.outcome === "locked") {
		return locked(signed.tenant, opened.minutes);
	}
	const cookie = await sendPin(submission, { challenge, email: address });
	return cookie === undefined
		? askForEmail(runtime, signed, {
				error: "We couldn't send the email right now. Please try again.",
				status: STATUS.badGateway,
			})
		: pinScreen({ ...signed, challenge, cookie, email: address });
}

/**
 * Emails a code, unless anything suggests it should not be sent.
 *
 * @param submission - The submitted form.
 * @returns The page that asks for the code, or one that says why there is none.
 */
async function requestPin(submission: Submission): Promise<Screen> {
	const { fields, runtime, signed } = submission;
	const form = formSchema.safeParse(fields).data;
	const problem =
		form === undefined
			? { error: "Please check your details and try again.", status: STATUS.badRequest }
			: await findProblem(submission, form);
	if (form === undefined || problem !== undefined) {
		return askForEmail(runtime, signed, problem);
	}
	return openAndSend(submission, form.email);
}

export { emailSchema, requestPin };
