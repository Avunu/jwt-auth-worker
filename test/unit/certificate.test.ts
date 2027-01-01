import { certificateAssertion, readCertificate } from "#src/certificate.ts";
import { decodeProtectedHeader, importX509, jwtVerify } from "jose";
import { expect, test } from "bun:test";
import { makeCertificate } from "#test/certificate.ts";
import { X509Certificate } from "node:crypto";

const TOKEN_ENDPOINT = "https://login.microsoftonline.com/common/oauth2/v2.0/token";

test("signs what Microsoft asks for, naming the certificate", async () => {
	const pem = await makeCertificate();
	const parts = readCertificate(pem);
	expect(parts).toBeDefined();
	const sign = certificateAssertion(parts ?? { certificate: "", privateKey: "" });
	const assertion = await sign({
		clientId: "client",
		grantType: "authorization_code",
		tokenEndpoint: TOKEN_ENDPOINT,
	});
	const certificate = new X509Certificate(pem);
	const { payload } = await jwtVerify(
		assertion,
		await importX509(certificate.toString(), "PS256"),
		{ audience: TOKEN_ENDPOINT, issuer: "client", requiredClaims: ["exp", "jti", "nbf"] },
	);
	expect(payload.sub).toBe("client");
	const thumbprint = Buffer.from(certificate.fingerprint256.replaceAll(":", ""), "hex");
	expect(decodeProtectedHeader(assertion)["x5t#S256"]).toBe(thumbprint.toString("base64url"));
});

test("needs the key as well as the certificate", async () => {
	const pem = await makeCertificate();
	const middle = pem.indexOf("-----BEGIN CERTIFICATE");
	expect(readCertificate(pem.slice(middle))).toBeUndefined();
	const keyAlone = pem.slice(0, middle);
	expect(readCertificate(keyAlone)).toBeUndefined();
});
