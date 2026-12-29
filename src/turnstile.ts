import { z } from "zod";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const resultSchema = z.object({ success: z.literal(true) });

/** What Turnstile needs to judge a token. */
interface TurnstileCheck {
	readonly remoteIp: string;
	readonly secret: string;
	readonly token: string;
}

/**
 * Checks a Turnstile token. Any failure to get a clear yes counts as a no.
 *
 * @param check - The token and who sent it.
 * @returns Whether a person sent it.
 */
async function verifyTurnstile(check: TurnstileCheck): Promise<boolean> {
	try {
		const response = await fetch(SITEVERIFY_URL, {
			body: new URLSearchParams({
				remoteip: check.remoteIp,
				response: check.token,
				secret: check.secret,
			}),
			method: "POST",
		});
		return response.ok && resultSchema.safeParse(await response.json()).success;
	} catch {
		return false;
	}
}

export type { TurnstileCheck };

export { verifyTurnstile };
