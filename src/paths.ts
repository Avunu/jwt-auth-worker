import type { ProviderName } from "./providers.ts";

/** Where a site sends people to sign in. */
const AUTHORIZE_PATH = "/oauth2/authorize";
/** Page that confirms an existing session at a site it has not been used at. */
const CONTINUE_PATH = "/continue";
/** OIDC discovery document. */
const DISCOVERY_PATH = "/.well-known/openid-configuration";
/** Where Better Auth sends requests it cannot return to a site. */
const ERROR_PATH = "/error";
/** Public signing keys. */
const JWKS_PATH = "/.well-known/jwks.json";
/** Where the link in an email leads. */
const LINK_PATH = "/link";
/** Page that asks for an address, then for the emailed code. */
const SIGN_IN_PATH = "/sign-in";
/** Where a site sends people to sign out. */
const SIGN_OUT_PATH = "/oauth2/end-session";
/**
 * Where a provider returns people to. It has to be registered there, so it can never change.
 *
 * @param provider - The provider.
 * @returns The path.
 */
function callbackPath(provider: ProviderName): string {
	return `/callback/${provider}`;
}

/**
 * Where the button of a provider leads.
 *
 * @param provider - The provider.
 * @returns The path.
 */
function providerPath(provider: ProviderName): string {
	return `${SIGN_IN_PATH}/${provider}`;
}

/** Exchanges a code for tokens. */
const TOKEN_PATH = "/oauth2/token";
/** Returns the signed-in person's claims for an access token. */
const USERINFO_PATH = "/oauth2/userinfo";
/** Version 4's addresses. The WordPress plugin remembers them for a day after an upgrade. */
const VERSION_4_AUTHORIZE_PATH = "/authorize";
const VERSION_4_SIGN_OUT_PATH = "/logout";
const VERSION_4_TOKEN_PATH = "/token";

export {
	AUTHORIZE_PATH,
	CONTINUE_PATH,
	DISCOVERY_PATH,
	ERROR_PATH,
	JWKS_PATH,
	LINK_PATH,
	SIGN_IN_PATH,
	SIGN_OUT_PATH,
	TOKEN_PATH,
	USERINFO_PATH,
	VERSION_4_AUTHORIZE_PATH,
	VERSION_4_SIGN_OUT_PATH,
	VERSION_4_TOKEN_PATH,
	callbackPath,
	providerPath,
};
