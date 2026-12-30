import { AUTHORIZE_PATH } from "./paths.ts";
import { callEngine } from "./runtime.ts";
import { followEngine } from "./follow.ts";
import { isScripted } from "./http.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { STATUS } from "./status.ts";
import type { Tenant } from "./tenant.ts";
import { unrecognised } from "./messages.ts";
import { z } from "zod";

const maxAgeSchema = z.coerce.number().int().nonnegative();

/** The parameters passed on. Anything else is dropped rather than left to be interpreted. */
const requestSchema = z.object({
	client_id: z.string(),
	code_challenge: z.string().optional(),
	code_challenge_method: z.string().optional(),
	max_age: maxAgeSchema.optional(),
	nonce: z.string().optional(),
	prompt: z.string().optional(),
	redirect_uri: z.string(),
	response_type: z.literal("code"),
	scope: z.string(),
	state: z.string().min(1),
});

type AuthorizeRequest = z.infer<typeof requestSchema>;

/** A request for a sign-in that names a real tenant and one of its own callbacks. */
interface CheckedRequest {
	readonly params: AuthorizeRequest;
	readonly tenant: Tenant;
}

function checkRequest(url: string, runtime: Runtime): CheckedRequest | undefined {
	const { searchParams } = new URL(url);
	const names = [...searchParams.keys()];
	// A repeated parameter could be read one way here and another way later.
	if (new Set(names).size !== names.length) {
		return undefined;
	}
	const { data } = requestSchema.safeParse(Object.fromEntries(searchParams));
	const tenant = runtime.tenants.get(data?.client_id ?? "");
	return data !== undefined && tenant?.redirectUris.includes(data.redirect_uri) === true
		? { params: data, tenant }
		: undefined;
}

/**
 * A tenant without single sign-on always asks for a PIN, whatever the request says.
 *
 * @param checked - The request and its tenant.
 * @returns The prompt to pass on, if any.
 */
function effectivePrompt(checked: CheckedRequest): string | undefined {
	if (!checked.tenant.sso) {
		return "login";
	}
	const { prompt } = checked.params;
	return prompt === "login" || prompt === "none" ? prompt : undefined;
}

function engineQuery(checked: CheckedRequest, longestSession: number): URLSearchParams {
	const { max_age: maxAge, ...rest } = checked.params;
	const wanted = {
		...rest,
		// Better Auth extends a session for as long as it is used. This is what ends it for good.
		max_age: String(Math.min(maxAge ?? longestSession, longestSession)),
		prompt: effectivePrompt(checked),
	};
	const query = new URLSearchParams();
	for (const [name, value] of Object.entries(wanted)) {
		if (value !== undefined) {
			query.set(name, value);
		}
	}
	return query;
}

/**
 * Starts a sign-in. The tenant and its exact callback are checked before Better Auth sees the
 * request, so an error can never send anybody to an address no tenant registered.
 *
 * @param request - The visitor's request.
 * @param runtime - The deployment.
 * @returns A redirect to the site, or to a page of this provider.
 */
async function handleAuthorize(request: Request, runtime: Runtime): Promise<Response> {
	// Browser extensions and prefetchers also fetch this page. That is not somebody signing in.
	if (request.method === "HEAD" || isScripted(request)) {
		return new Response(undefined, {
			headers: { "Cache-Control": "no-store" },
			status: STATUS.noContent,
		});
	}
	const checked = checkRequest(request.url, runtime);
	if (checked === undefined) {
		return respond(request, unrecognised());
	}
	const query = engineQuery(checked, runtime.settings.sessionAbsoluteSeconds);
	const response = await callEngine(runtime, request, {
		path: `${AUTHORIZE_PATH}?${query.toString()}`,
	});
	return followEngine(request, runtime, response);
}

export { handleAuthorize };
