import { createHash, generateKeyPair } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { promisify } from "node:util";

const LINE = 64;

/** A throwaway certificate and what belongs to it. */
interface TestCertificate {
	/** Private key and certificate in PEM, the way the worker takes them. */
	readonly pem: string;
	readonly publicKey: KeyObject;
	/** SHA-256 of the certificate, base64url. */
	readonly thumbprint: string;
}

/**
 * Makes a stand-in for a certificate. Only Microsoft looks inside one, so the public key alone does
 * and the tests need no tool that can issue real ones.
 *
 * @returns The certificate.
 */
async function makeCertificate(): Promise<TestCertificate> {
	const { privateKey, publicKey } = await promisify(generateKeyPair)("rsa", {
		modulusLength: 2048,
	});
	const der = publicKey.export({ format: "der", type: "spki" });
	const body = der.toString("base64").replaceAll(new RegExp(`.{${LINE}}`, "gu"), "$&\n");
	const key = privateKey.export({ format: "pem", type: "pkcs8" });
	return {
		pem: `${key}-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`,
		publicKey,
		thumbprint: createHash("sha256").update(der).digest("base64url"),
	};
}

export { makeCertificate };
