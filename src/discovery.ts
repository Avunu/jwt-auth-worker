import { AUTHORIZE_PATH, JWKS_PATH, SIGN_OUT_PATH, TOKEN_PATH, USERINFO_PATH } from "./paths.ts";

/**
 * Describes this provider to its clients. Better Auth's own document also lists endpoints this
 * worker does not expose, such as client registration.
 *
 * @param issuer - Origin of this provider.
 * @returns The discovery document.
 */
function discoveryDocument(issuer: string): Response {
	return Response.json({
		authorization_endpoint: `${issuer}${AUTHORIZE_PATH}`,
		authorization_response_iss_parameter_supported: true,
		claims_supported: ["sub", "iss", "aud", "exp", "iat", "email", "email_verified", "name"],
		code_challenge_methods_supported: ["S256"],
		end_session_endpoint: `${issuer}${SIGN_OUT_PATH}`,
		grant_types_supported: ["authorization_code"],
		id_token_signing_alg_values_supported: ["RS256"],
		issuer,
		jwks_uri: `${issuer}${JWKS_PATH}`,
		prompt_values_supported: ["login", "none"],
		response_modes_supported: ["query"],
		response_types_supported: ["code"],
		scopes_supported: ["openid", "email", "profile"],
		subject_types_supported: ["public"],
		token_endpoint: `${issuer}${TOKEN_PATH}`,
		token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
		userinfo_endpoint: `${issuer}${USERINFO_PATH}`,
	});
}

export { discoveryDocument };
