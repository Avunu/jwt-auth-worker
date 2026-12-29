import { redirect } from "./http.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { unrecognised } from "./messages.ts";
import { z } from "zod";

const engineRedirectSchema = z.object({ url: z.string() });

/**
 * Reads the address Better Auth wants to go to next, from a redirect or from JSON.
 *
 * @param response - Better Auth's answer.
 * @param issuer - Origin that relative addresses belong to.
 * @returns The absolute address, or nothing when Better Auth refused.
 */
async function engineTarget(response: Response, issuer: string): Promise<string | undefined> {
	const location =
		response.headers.get("Location") ??
		(response.ok ? engineRedirectSchema.safeParse(await response.json()).data?.url : undefined);
	return location === undefined ? undefined : new URL(location, issuer).href;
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
