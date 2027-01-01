import { redirect } from "./http.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { unrecognised } from "./messages.ts";
import { z } from "zod";

const engineRedirectSchema = z.object({ url: z.string() });

async function addressInBody(response: Response): Promise<string | undefined> {
	// A plain redirect claims to be JSON too, but is empty.
	const body = await response.text();
	return body === "" ? undefined : engineRedirectSchema.safeParse(JSON.parse(body)).data?.url;
}

/**
 * Reads the address Better Auth wants to go to next, from JSON or from a redirect. After a sign-in
 * at a provider its answer has both, and the redirect is the one from before the site was asked
 * for.
 *
 * @param response - Better Auth's answer.
 * @param issuer - Origin that relative addresses belong to.
 * @returns The absolute address, or nothing when Better Auth refused.
 */
async function engineTarget(response: Response, issuer: string): Promise<string | undefined> {
	const redirectTo = response.headers.get("Location") ?? undefined;
	const refused = redirectTo === undefined && !response.ok;
	const address = refused ? undefined : ((await addressInBody(response)) ?? redirectTo);
	return address === undefined ? undefined : new URL(address, issuer).href;
}

/**
 * Sends the browser where Better Auth wants it, with the cookies set on the way.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @param response - Better Auth's answer.
 * @returns A redirect, or an error page when Better Auth refused.
 */
async function followEngine(
	request: Request,
	runtime: Runtime,
	response: Response,
): Promise<Response> {
	const target = await engineTarget(response, runtime.settings.issuer);
	return target === undefined
		? respond(request, unrecognised())
		: redirect(request, target, response.headers.getSetCookie());
}

export { engineTarget, followEngine };
