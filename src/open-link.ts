import { expired, linkElsewhere } from "./messages.ts";
import { checkPin } from "./verify-pin.ts";
import { isScripted } from "./http.ts";
import { readSignedQuery } from "./signed-query.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { STATUS } from "./status.ts";
import { unsealLink } from "./link.ts";

/**
 * Signs in with the link from an email, in the browser that asked for it. It needs no confirmation:
 * anything else that opens the link lacks the cookie, and learns and changes nothing.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns A redirect to the site, or a page that says to use the code.
 */
async function openLink(request: Request, runtime: Runtime): Promise<Response> {
	if (isScripted(request)) {
		return new Response(undefined, { status: STATUS.noContent });
	}
	const pending = await unsealLink(runtime.settings, request);
	if (pending === undefined) {
		return respond(request, linkElsewhere());
	}
	const signed = readSignedQuery(runtime, pending.query);
	return signed === undefined
		? respond(request, expired())
		: checkPin({ fields: {}, request, runtime, signed }, pending);
}

export { openLink };
