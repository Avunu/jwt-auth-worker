import type { AuthWorkerEnv } from "./env.ts";
import { createEngine } from "./engine.ts";
import { parseSettings } from "./settings.ts";
import { parseTenants } from "./tenant.ts";
import { PROVIDER_ROUTES } from "./provider-routes.ts";
import { ROUTES } from "./routes.ts";
import type { Runtime } from "./runtime.ts";
import { STATUS } from "./status.ts";
import type { TenantInput } from "./tenant.ts";

/** What a deployment configures in code. */
interface AuthWorkerOptions {
	/** Every site that may sign people in here. */
	readonly tenants: readonly TenantInput[];
}

/**
 * Creates the worker for a fleet of sites. An invalid tenant list throws here, which fails the
 * deployment instead of somebody's sign-in.
 *
 * @example
 * 	import { createAuthWorker } from "@avunu/jwt-auth-worker";
 * 	import tenants from "./tenants.json";
 *
 * 	export { LoginGuard } from "@avunu/jwt-auth-worker";
 * 	export default createAuthWorker({ tenants });
 *
 * @param options - What this deployment serves.
 * @returns The worker's default export.
 */
function createAuthWorker(options: AuthWorkerOptions): ExportedHandler<AuthWorkerEnv> {
	const tenants = parseTenants(options.tenants);
	const runtimes = new WeakMap<AuthWorkerEnv, Runtime>();

	function runtimeFor(env: AuthWorkerEnv): Runtime {
		const known = runtimes.get(env);
		if (known !== undefined) {
			return known;
		}
		const settings = parseSettings(env);
		const runtime = { engine: createEngine(env, settings, tenants), env, settings, tenants };
		runtimes.set(env, runtime);
		return runtime;
	}

	return {
		fetch: async (request, env): Promise<Response> => {
			const route = `${request.method} ${new URL(request.url).pathname}`;
			const handler = ROUTES.get(route) ?? PROVIDER_ROUTES.get(route);
			if (handler === undefined) {
				return new Response("Not found", { status: STATUS.notFound });
			}
			try {
				return await handler(request, runtimeFor(env));
			} catch (error) {
				console.error("request failed", error);
				return new Response("Something went wrong. Please try again.", {
					status: STATUS.serverError,
				});
			}
		},
	};
}

export type { AuthWorkerEnv } from "./env.ts";
export { LoginGuard } from "./login-guard.ts";
export type { TenantInput } from "./tenant.ts";
export type { AuthWorkerOptions };
export { createAuthWorker };
