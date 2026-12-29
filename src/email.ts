import type { AuthWorkerEnv } from "./env.ts";
import type { PinEmail } from "./pin-message.ts";
import { renderPinEmail } from "./pin-message.ts";

/**
 * Emails a sign-in code. The sender is always the provider's own address, so one verified domain
 * covers every site. The site supplies the name shown beside it.
 *
 * @param env - The deployment's bindings.
 * @param to - Who to send it to.
 * @param email - The code and its site.
 */
async function sendPinEmail(env: AuthWorkerEnv, to: string, email: PinEmail): Promise<void> {
	const { displayName, replyToEmail } = email.tenant;
	const message: Parameters<SendEmail["send"]>[0] = {
		...renderPinEmail(email),
		from: { email: env.FROM_EMAIL, name: `${displayName} sign-in` },
		to,
	};
	if (replyToEmail !== undefined) {
		message.replyTo = replyToEmail;
	}
	await env.EMAIL.send(message);
}

export { sendPinEmail };
