import { z } from "zod";

/** One site that signs people in through this provider. */
interface Tenant {
	/** `#rrggbb` colour of the buttons on its sign-in pages. */
	readonly accentColor?: string | undefined;
	/** OIDC `client_id`. It becomes the `aud` of every ID token, which is what separates sites. */
	readonly clientId: string;
	/**
	 * Base64url SHA-256 of the client secret. Present for a client that authenticates with a secret,
	 * such as Frappe. The secret itself never enters this file.
	 */
	readonly clientSecretHash?: string | undefined;
	/** Name people recognise, shown on the pages and in the email. */
	readonly displayName: string;
	/** Logo shown above the form. */
	readonly logoUrl?: string | undefined;
	/** False only for a client that cannot send PKCE, which must then hold a secret. */
	readonly pkce: boolean;
	/** Extra addresses whose origin may be returned to after signing out. */
	readonly postLogoutRedirectUris: readonly string[];
	/** Callback URLs, matched exactly. */
	readonly redirectUris: readonly string[];
	/** Reply-To of its sign-in emails. */
	readonly replyToEmail?: string | undefined;
	/** False makes this site ask for a new PIN on every sign-in. */
	readonly sso: boolean;
}

/** Better Auth refuses to return a website's visitors anywhere else, so neither does this. */
const webUrl = z
	.url({ protocol: /^https$/u })
	.refine((address) => !/^https:\/\/(?:localhost|127\.|\[::1\])/iu.test(address), {
		error: "a site needs a public https address",
	});

/** A tenant as written in a deployment's tenant list, before defaults are filled in. */
interface TenantInput {
	readonly accentColor?: string | undefined;
	readonly clientId: string;
	readonly clientSecretHash?: string | undefined;
	readonly displayName: string;
	readonly logoUrl?: string | undefined;
	readonly pkce?: boolean | undefined;
	readonly postLogoutRedirectUris?: readonly string[] | undefined;
	readonly redirectUris: readonly string[];
	readonly replyToEmail?: string | undefined;
	readonly sso?: boolean | undefined;
}

const tenantSchema: z.ZodType<Tenant, TenantInput> = z
	.strictObject({
		accentColor: z
			.string()
			.regex(/^#[\da-f]{6}$/iu)
			.optional(),
		clientId: z.string().regex(/^[\w.-]{1,128}$/u),
		clientSecretHash: z
			.string()
			.regex(/^[\w-]{43}$/u)
			.optional(),
		displayName: z.string().min(1),
		logoUrl: webUrl.optional(),
		pkce: z.boolean().default(true),
		postLogoutRedirectUris: z.array(webUrl).readonly().default([]),
		redirectUris: z.array(webUrl).min(1).readonly(),
		replyToEmail: z.email().optional(),
		sso: z.boolean().default(true),
	})
	.refine((tenant) => tenant.pkce || tenant.clientSecretHash !== undefined, {
		error: "a tenant without PKCE needs a clientSecretHash",
		path: ["pkce"],
	});

const tenantListSchema = z
	.array(tenantSchema)
	.min(1)
	.superRefine((tenants, context) => {
		const clientIds = new Set<string>();
		const redirectUris = new Set<string>();
		for (const tenant of tenants) {
			if (clientIds.has(tenant.clientId)) {
				context.addIssue({ code: "custom", message: `duplicate clientId ${tenant.clientId}` });
			}
			clientIds.add(tenant.clientId);
			for (const uri of tenant.redirectUris) {
				if (redirectUris.has(uri)) {
					context.addIssue({ code: "custom", message: `redirect URI ${uri} is claimed twice` });
				}
				redirectUris.add(uri);
			}
		}
	});

/** Read-only index of the fleet. */
class TenantRegistry {
	readonly #byClientId: ReadonlyMap<string, Tenant>;
	readonly #byOrigin: ReadonlyMap<string, Tenant>;

	public constructor(tenants: readonly Tenant[]) {
		this.#byClientId = new Map(tenants.map((tenant) => [tenant.clientId, tenant]));
		this.#byOrigin = new Map(
			tenants.flatMap((tenant) =>
				[...tenant.redirectUris, ...tenant.postLogoutRedirectUris].map((uri): [string, Tenant] => [
					new URL(uri).origin,
					tenant,
				]),
			),
		);
	}

	/**
	 * Finds the tenant registered under an OIDC `client_id`.
	 *
	 * @param clientId - The client id.
	 * @returns The tenant, if there is one.
	 */
	public get(clientId: string): Tenant | undefined {
		return this.#byClientId.get(clientId);
	}

	/**
	 * Finds a tenant that owns the origin of an address people may return to after signing out.
	 *
	 * @param address - The address to return to.
	 * @returns The tenant, if any owns it.
	 */
	public forReturnAddress(address: string): Tenant | undefined {
		return URL.canParse(address) ? this.#byOrigin.get(new URL(address).origin) : undefined;
	}
}

/**
 * Validates the fleet as a whole, so a half-valid list never serves anybody.
 *
 * @param tenants - The tenants as written.
 * @returns The index of the fleet.
 * @throws {z.ZodError} When any tenant is malformed, or two tenants collide.
 */
function parseTenants(tenants: readonly TenantInput[]): TenantRegistry {
	return new TenantRegistry(tenantListSchema.parse(tenants));
}

export type { Tenant, TenantInput };

export { TenantRegistry, parseTenants };
