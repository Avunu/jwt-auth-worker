import type { TenantInput } from "#src/tenant.ts";

/** Origin of the provider under test. */
const ISSUER = "https://auth.test";

/** Origin of Alpha, where its sign-ins end. */
const ALPHA = "https://alpha.test";
const ALPHA_CALLBACK = "https://alpha.test/?jwt_auth_callback=1";
const BETA_CALLBACK = "https://beta.test/?jwt_auth_callback=1";
const FRAPPE_CALLBACK =
	"https://erp.test/api/method/frappe.integrations.oauth2_logins.custom/avunu";
const SOLO_CALLBACK = "https://solo.test/?jwt_auth_callback=1";

/** Made up for these tests. Only its hash is in the tenant list, as in a real one. */
const FRAPPE_SECRET = "frappe-test-client-secret";

const digest = new Bun.CryptoHasher("sha256").update(FRAPPE_SECRET).digest("base64url");

/** Two ordinary sites, one without single sign-on, and one that signs in the way Frappe does. */
const TENANTS: readonly TenantInput[] = [
	{
		clientId: "alpha",
		displayName: "Alpha Site",
		redirectUris: [ALPHA_CALLBACK, "https://recovery.alpha.test/?jwt_auth_callback=1"],
		replyToEmail: "owner@alpha.test",
	},
	{ clientId: "beta", displayName: "Beta Site", redirectUris: [BETA_CALLBACK] },
	{ clientId: "solo", displayName: "Solo Site", redirectUris: [SOLO_CALLBACK], sso: false },
	{
		clientId: "erp",
		clientSecretHash: digest,
		displayName: "ERP",
		pkce: false,
		redirectUris: [FRAPPE_CALLBACK],
	},
];

/** PKCE pair from RFC 7636, appendix B. */
const CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

export {
	ALPHA,
	ALPHA_CALLBACK,
	BETA_CALLBACK,
	CODE_CHALLENGE,
	CODE_VERIFIER,
	FRAPPE_CALLBACK,
	FRAPPE_SECRET,
	ISSUER,
	SOLO_CALLBACK,
	TENANTS,
};
