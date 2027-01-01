import { importPKCS8, SignJWT } from "jose";
import type { MicrosoftOptions } from "better-auth/social-providers";

const ALGORITHM = "PS256";
const ASSERTION_LIFETIME = "2m";

/** A certificate that stands in for a client secret, and the private key that belongs to it. */
interface ClientCertificate {
	/** The certificate itself, base64 without line breaks. */
	readonly certificate: string;
	/** PKCS #8 in PEM. */
	readonly privateKey: string;
}

/**
 * Takes a PEM text with a private key and its certificate apart, in whichever order they come.
 *
 * @param pem - The text.
 * @returns Both parts, or nothing when one is missing.
 */
function readCertificate(pem: string): ClientCertificate | undefined {
	const privateKey = /-----BEGIN PRIVATE KEY-----.+?-----END PRIVATE KEY-----/su.exec(pem)?.[0];
	const certificate = /-----BEGIN CERTIFICATE-----(?<body>.+?)-----END CERTIFICATE-----/su
		.exec(pem)
		?.groups?.["body"]?.replaceAll(/\s/gu, "");
	return privateKey === undefined || certificate === undefined
		? undefined
		: { certificate, privateKey };
}

/**
 * Proves to Microsoft who is asking by signing a statement with the certificate's key. Better
 * Auth's own signer cannot name the certificate the way Microsoft requires.
 * https://learn.microsoft.com/entra/identity-platform/certificate-credentials
 *
 * @param credentials - The certificate and its key.
 * @returns The function Better Auth calls for every request.
 */
function certificateAssertion(
	credentials: ClientCertificate,
): NonNullable<MicrosoftOptions["clientAssertion"]> {
	return async ({ clientId, tokenEndpoint }) => {
		const der = Uint8Array.fromBase64(credentials.certificate);
		const thumbprint = new Uint8Array(await crypto.subtle.digest("SHA-256", der));
		return new SignJWT({ jti: crypto.randomUUID() })
			.setProtectedHeader({
				alg: ALGORITHM,
				typ: "JWT",
				"x5t#S256": thumbprint.toBase64({ alphabet: "base64url", omitPadding: true }),
			})
			.setIssuer(clientId)
			.setSubject(clientId)
			.setAudience(tokenEndpoint)
			.setIssuedAt()
			.setNotBefore("0s")
			.setExpirationTime(ASSERTION_LIFETIME)
			.sign(await importPKCS8(credentials.privateKey, ALGORITHM));
	};
}

export type { ClientCertificate };

export { certificateAssertion, readCertificate };
