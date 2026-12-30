import { MS_PER_SECOND } from "./time.ts";
import type { Runtime } from "./runtime.ts";
import type { Tenant } from "./tenant.ts";

/** A sign-in request as Better Auth signed it. */
interface SignedQuery {
	/** The query exactly as signed. Better Auth checks the signature whenever it is used. */
	readonly query: string;
	readonly tenant: Tenant;
}

/**
 * Finds out which site a signed request is for, or nothing once it has expired.
 *
 * It does not check the signature. A forged request can therefore show the pages of a real tenant,
 * which anybody can do by starting a sign-in there, but Better Auth refuses to complete it.
 *
 * @param runtime - The deployment.
 * @param query - The query as the page carried it.
 * @returns The request and its tenant, or nothing.
 */
function readSignedQuery(runtime: Runtime, query: string): SignedQuery | undefined {
	const params = new URLSearchParams(query);
	const tenant = runtime.tenants.get(params.get("client_id") ?? "");
	const expiresAt = Number(params.get("exp")) * MS_PER_SECOND;
	return tenant !== undefined && params.has("sig") && expiresAt > Date.now()
		? { query, tenant }
		: undefined;
}

export type { SignedQuery };

export { readSignedQuery };
