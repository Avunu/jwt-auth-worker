import { certificateAssertion, readCertificate } from "#src/certificate.ts";
import { expect, test } from "bun:test";
import { jwtVerify } from "jose";
import { makeCertificate } from "#test/certificate.ts";

const TOKEN_ENDPOINT = "https://login.microsoftonline.com/common/oauth2/v2.0/token";

test("signs what Microsoft asks for, naming the certificate", async () => {
	const { pem, publicKey, thumbprint } = await makeCertificate();
	const parts = readCertificate(pem);
	expect(parts).toBeDefined();
	const sign = certificateAssertion(parts ?? { certificate: "", privateKey: "" });
	const assertion = await sign({
		clientId: "client",
		grantType: "authorization_code",
		tokenEndpoint: TOKEN_ENDPOINT,
	});
	const { payload, protectedHeader } = await jwtVerify(assertion, publicKey, {
		algorithms: ["PS256"],
		audience: TOKEN_ENDPOINT,
		issuer: "client",
		requiredClaims: ["exp", "jti", "nbf"],
	});
	expect(payload.sub).toBe("client");
	expect(protectedHeader["x5t#S256"]).toBe(thumbprint);
});

test("needs the key as well as the certificate", async () => {
	const { pem } = await makeCertificate();
	const middle = pem.indexOf("-----BEGIN CERTIFICATE");
	expect(readCertificate(pem.slice(middle))).toBeUndefined();
	const keyAlone = pem.slice(0, middle);
	expect(readCertificate(keyAlone)).toBeUndefined();
});
