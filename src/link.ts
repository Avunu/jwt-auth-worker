import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { LINK_PATH } from "./paths.ts";
import { PIN_SECONDS } from "./time.ts";
import { readCookie } from "./http.ts";
import type { Settings } from "./settings.ts";
import { z } from "zod";

const COOKIE_NAME = "__Host-auth.link";
const TOKEN_BYTES = 32;
const TOKEN_PARAM = "token";

/** A sign-in that waits for its code, which is all the emailed link stands for. */
interface PendingSignIn {
	/** Identifies the page the code was sent for. */
	readonly challenge: string;
	readonly email: string;
	/** Sealed account at a provider that the code confirms the address of. */
	readonly identity?: string | undefined;
	readonly pin: string;
	/** Better Auth's signed copy of the site's request. */
	readonly query: string;
}

/** The two halves of a link. Neither is of any use without the other. */
interface SealedLink {
	/** Set-Cookie header for the browser that asked for the code. */
	readonly cookie: string;
	/** Address for the email. */
	readonly url: string;
}

const pendingSchema: z.ZodType<PendingSignIn> = z.object({
	challenge: z.string(),
	email: z.string(),
	identity: z.string().optional(),
	pin: z.string(),
	query: z.string(),
});

function sealingKey(settings: Settings, token: string): string {
	return `${settings.secret}.link.${token}`;
}

/**
 * Makes a link that works in one browser only. The browser keeps the pending sign-in in a cookie,
 * encrypted with this provider's secret and a token that only the email contains. So the browser
 * cannot read its code without the email, and whoever else gets the email, a mail scanner included,
 * has nothing to open.
 *
 * The link submits the emailed code, nothing more. It therefore works as often and as long as the
 * code does, and using either ends both.
 *
 * @param settings - The deployment's settings.
 * @param pending - The sign-in.
 * @returns The cookie and the address.
 */
async function sealLink(settings: Settings, pending: PendingSignIn): Promise<SealedLink> {
	const token = crypto
		.getRandomValues(new Uint8Array(TOKEN_BYTES))
		.toBase64({ alphabet: "base64url", omitPadding: true });
	const sealed = await symmetricEncrypt({
		data: JSON.stringify(pending),
		key: sealingKey(settings, token),
	});
	return {
		cookie: `${COOKIE_NAME}=${sealed}; Max-Age=${PIN_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`,
		url: `${settings.issuer}${LINK_PATH}?${TOKEN_PARAM}=${token}`,
	};
}

/**
 * Puts the two halves of a link back together.
 *
 * @param settings - The deployment's settings.
 * @param request - The visitor's request for the link.
 * @returns The sign-in, or nothing in any browser but the one it was sealed for.
 */
async function unsealLink(
	settings: Settings,
	request: Request,
): Promise<PendingSignIn | undefined> {
	const sealed = readCookie(request, COOKIE_NAME);
	const token = new URL(request.url).searchParams.get(TOKEN_PARAM);
	if (sealed === undefined || token === null) {
		return undefined;
	}
	try {
		const data = await symmetricDecrypt({ data: sealed, key: sealingKey(settings, token) });
		return pendingSchema.parse(JSON.parse(data));
	} catch {
		return undefined;
	}
}

export type { PendingSignIn };

export { sealLink, unsealLink };
