import { authOptions, authPlugins } from "./auth-options.ts";
import type { AuthOptionsInput } from "./auth-options.ts";
import type { AuthWorkerEnv } from "./env.ts";
import { betterAuth } from "better-auth";
import { linkIdentity } from "./identity.ts";
import type { PendingIdentity } from "./identity.ts";
import type { Settings } from "./settings.ts";
import type { TenantRegistry } from "./tenant.ts";
import { waitUntil } from "cloudflare:workers";

/** The parts of Better Auth the rest of the worker may use. */
interface AuthEngine {
	/** Reads the address of the signed-in person from a Cookie header. */
	readonly currentEmail: (cookie: string) => Promise<string | undefined>;
	/** Sends a request to one of Better Auth's own routes. */
	readonly dispatch: (request: Request) => Promise<Response>;
	/** Creates and stores a PIN for an address, replacing any earlier one. */
	readonly issuePin: (email: string) => Promise<string>;
	/** Remembers an account at a provider whose address was just confirmed. */
	readonly linkIdentity: (identity: PendingIdentity) => Promise<void>;
}

/**
 * Builds Better Auth for one deployment.
 *
 * @param env - The deployment's bindings.
 * @param settings - The deployment's settings.
 * @param tenants - Every site that may sign people in.
 * @returns The engine.
 */
function createEngine(env: AuthWorkerEnv, settings: Settings, tenants: TenantRegistry): AuthEngine {
	const input: AuthOptionsInput = {
		database: env.DB,
		ensureClientRow: async (clientId) => {
			await env.DB.prepare(
				`INSERT INTO "oauthClient" ("id", "clientId", "clientDiscoveryId", "redirectUris")
				 VALUES (?1, ?1, 'tenants', '[]') ON CONFLICT ("clientId") DO NOTHING`,
			)
				.bind(clientId)
				.run();
		},
		settings,
		tenants,
		waitUntil,
	};
	const auth = betterAuth({ ...authOptions(input), plugins: authPlugins(input) });
	return {
		currentEmail: async (cookie): Promise<string | undefined> => {
			const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
			return session?.user.email;
		},
		dispatch: async (request) => auth.handler(request),
		issuePin: async (email) => auth.api.createVerificationOTP({ body: { email, type: "sign-in" } }),
		linkIdentity: async (identity): Promise<void> => {
			const { internalAdapter } = await auth.$context;
			await linkIdentity(internalAdapter, identity);
		},
	};
}

export type { AuthEngine };

export { createEngine };
