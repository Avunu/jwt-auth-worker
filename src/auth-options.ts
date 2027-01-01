import { CONTINUE_PATH, ERROR_PATH, JWKS_PATH, SIGN_IN_PATH } from "./paths.ts";
import { DAY_SECONDS, PIN_SECONDS } from "./time.ts";
import { emailOTP, jwt } from "better-auth/plugins";
import { PROVIDER_NAMES, socialProviders } from "./providers.ts";
import type { Tenant, TenantRegistry } from "./tenant.ts";
import type { BetterAuthOptions } from "better-auth";
import type { ClientDiscovery } from "@better-auth/oauth-provider";
import { identityGate } from "./identity.ts";
import { oauthProvider } from "@better-auth/oauth-provider";
import type { Settings } from "./settings.ts";

const DISCOVERY_ID = "tenants";
const PIN_ATTEMPTS = 5;
const PAGE_SECONDS = 600;
const CODE_SECONDS = 120;
const TOKEN_SECONDS = 300;
const RSA_BITS = 2048;
/**
 * Keeps what a provider sends along out of the database. Nothing here acts for people at a provider
 * or shows their picture.
 */
const DATABASE_HOOKS = {
	account: {
		create: {
			before: async (): Promise<{
				readonly data: Readonly<Record<"accessToken" | "idToken" | "refreshToken", undefined>>;
			}> => {
				await Promise.resolve();
				return { data: { accessToken: undefined, idToken: undefined, refreshToken: undefined } };
			},
		},
	},
	user: {
		create: {
			before: async (): Promise<{ readonly data: { readonly image: undefined } }> => {
				await Promise.resolve();
				return { data: { image: undefined } };
			},
		},
	},
};

/** What the Better Auth options are built from. */
interface AuthOptionsInput {
	readonly database: NonNullable<BetterAuthOptions["database"]>;
	/** Creates the database row that tokens and consents refer to, if it is not there yet. */
	readonly ensureClientRow: (clientId: string) => Promise<void>;
	readonly settings: Settings;
	readonly tenants: TenantRegistry;
	readonly waitUntil: (promise: Promise<unknown>) => void;
}

type OauthClient = NonNullable<Awaited<ReturnType<ClientDiscovery["resolve"]>>>;

/**
 * Describes a tenant the way Better Auth describes an OAuth client.
 *
 * @param tenant - The tenant.
 * @returns The client.
 */
function toOauthClient(tenant: Tenant): OauthClient {
	return {
		applicationType: "web",
		clientDiscoveryId: DISCOVERY_ID,
		clientId: tenant.clientId,
		grantTypes: ["authorization_code"],
		name: tenant.displayName,
		redirectUris: [...tenant.redirectUris],
		requirePKCE: tenant.pkce,
		responseTypes: ["code"],
		scopes: ["openid", "email", "profile"],
		...(tenant.clientSecretHash === undefined
			? { tokenEndpointAuthMethod: "none" }
			: { clientSecret: tenant.clientSecretHash, tokenEndpointAuthMethod: "client_secret_post" }),
	};
}

/**
 * Makes the tenant list the only authority on clients. Better Auth asks here on every lookup, so a
 * changed tenant takes effect with the deployment that changes it, and a removed one is refused
 * even though its row is still in the database.
 *
 * @param input - What the deployment provides.
 * @returns The lookup Better Auth calls.
 */
function tenantDiscovery(input: AuthOptionsInput): ClientDiscovery {
	const { ensureClientRow, tenants } = input;
	return {
		id: DISCOVERY_ID,
		matches: (clientId) => tenants.get(clientId) !== undefined,
		resolve: async (_context, clientId, existing): Promise<OauthClient | null> => {
			const tenant = tenants.get(clientId);
			if (tenant === undefined) {
				// oxlint-disable-next-line unicorn/no-null -- Better Auth's contract for "no such client".
				return null;
			}
			if (existing === null) {
				await ensureClientRow(clientId);
			}
			return toOauthClient(tenant);
		},
	};
}

/** The Better Auth plugins this provider is made of. */
type AuthPlugins = [
	ReturnType<typeof emailOTP>,
	ReturnType<typeof jwt>,
	ReturnType<typeof oauthProvider>,
];

/**
 * Configures PIN sign-in, RS256 signing keys and the OIDC provider.
 *
 * @param input - What the deployment provides.
 * @returns The plugins.
 */
function authPlugins(input: AuthOptionsInput): AuthPlugins {
	return [
		emailOTP({
			allowedAttempts: PIN_ATTEMPTS,
			expiresIn: PIN_SECONDS,
			// The worker emails codes itself, because only it knows which site they are for.
			sendVerificationOTP: async () => {
				await Promise.reject(new Error("Codes are sent by the worker, not by Better Auth."));
			},
			storeOTP: "hashed",
		}),
		jwt({
			disableSettingJwtHeader: true,
			jwks: { jwksPath: JWKS_PATH, keyPairConfig: { alg: "RS256", modulusLength: RSA_BITS } },
			jwt: { issuer: input.settings.issuer },
		}),
		oauthProvider({
			accessTokenExpiresIn: TOKEN_SECONDS,
			codeExpiresIn: CODE_SECONDS,
			consentPage: CONTINUE_PATH,
			// The WordPress plugin reads the address from the ID token and never calls userinfo.
			customIdTokenClaims: ({ user }) => ({
				email: user.email,
				email_verified: user.emailVerified,
			}),
			// Frappe refuses to create a user without a first name, and takes it from here.
			customUserInfoClaims: ({ user }) => ({
				name: user.name === "" ? user.email.replace(/@.*$/u, "") : user.name,
			}),
			extensions: [{ clientDiscovery: tenantDiscovery(input) }],
			grantTypes: ["authorization_code"],
			idTokenExpiresIn: TOKEN_SECONDS,
			loginPage: SIGN_IN_PATH,
			requireOpenId: true,
			scopes: ["openid", "email", "profile"],
			signedQueryExpiresIn: PAGE_SECONDS,
			storeClientSecret: "hashed",
			storeTokens: "hashed",
		}),
	];
}

/**
 * Everything about Better Auth that is not a plugin.
 *
 * @param input - What the deployment provides.
 * @returns The options.
 */
function authOptions(input: AuthOptionsInput): Omit<BetterAuthOptions, "plugins"> {
	const { database, settings, waitUntil } = input;
	return {
		account: {
			// Naming every provider only lets their accounts reach the gate below, which is what decides.
			accountLinking: { enabled: true, trustedProviders: [...PROVIDER_NAMES] },
			updateAccountOnSignIn: false,
		},
		advanced: {
			backgroundTasks: { handler: waitUntil },
			// `__Host-` makes browsers refuse a cookie set by a sibling subdomain. It has to come first,
			// Better Auth's own `__Secure-` prefix is therefore off and the attribute is set by hand.
			cookiePrefix: "__Host-auth",
			defaultCookieAttributes: { httpOnly: true, path: "/", sameSite: "lax", secure: true },
			ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
			useSecureCookies: false,
		},
		basePath: "/",
		baseURL: settings.issuer,
		database,
		databaseHooks: DATABASE_HOOKS,
		logger: { level: "warn" },
		onAPIError: { errorURL: `${settings.issuer}${ERROR_PATH}` },
		// The worker has its own limits, which survive across isolates. This one is per isolate.
		rateLimit: { enabled: false },
		secret: settings.secret,
		session: { expiresIn: settings.sessionIdleSeconds, updateAge: DAY_SECONDS },
		socialProviders: socialProviders(settings.providers),
		telemetry: { enabled: false },
		trustedOrigins: [settings.issuer],
		user: { validateUserInfo: identityGate(settings) },
	};
}

export type { AuthOptionsInput, AuthPlugins };

export { authOptions, authPlugins };
