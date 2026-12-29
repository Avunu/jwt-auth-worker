import { clientIp, readCookies } from "./http.ts";
import type { AuthEngine } from "./engine.ts";
import type { AuthWorkerEnv } from "./env.ts";
import type { Settings } from "./settings.ts";
import type { TenantRegistry } from "./tenant.ts";

/** Everything a handler needs besides the request. */
interface Runtime {
	readonly engine: AuthEngine;
	readonly env: AuthWorkerEnv;
	readonly settings: Settings;
	readonly tenants: TenantRegistry;
}

/** A call to one of Better Auth's own routes, made on behalf of a visitor. */
interface EngineCall {
	readonly body?: Readonly<Record<string, boolean | string>>;
	/** Cookies to send. Defaults to the visitor's own. */
	readonly cookies?: string;
	/** Path and query, starting with a slash. */
	readonly path: string;
}

/**
 * Calls Better Auth with only what it needs from the visitor's request: cookies, address and
 * browser. Calls with a body are POSTs, all others are GETs.
 *
 * @param runtime - The deployment.
 * @param request - The visitor's request.
 * @param call - The route and what to send.
 * @returns Better Auth's answer.
 */
async function callEngine(runtime: Runtime, request: Request, call: EngineCall): Promise<Response> {
	const { issuer } = runtime.settings;
	const headers = new Headers({
		Accept: "application/json",
		"CF-Connecting-IP": clientIp(request),
		Cookie: call.cookies ?? readCookies(request),
		Origin: issuer,
		"User-Agent": request.headers.get("User-Agent") ?? "",
	});
	if (call.body === undefined) {
		return runtime.engine.dispatch(new Request(`${issuer}${call.path}`, { headers }));
	}
	headers.set("Content-Type", "application/json");
	return runtime.engine.dispatch(
		new Request(`${issuer}${call.path}`, {
			body: JSON.stringify(call.body),
			headers,
			method: "POST",
		}),
	);
}

export type { EngineCall, Runtime };

export { callEngine };
