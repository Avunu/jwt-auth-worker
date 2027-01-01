import { expect, test } from "bun:test";
import { parseSettings } from "#src/settings.ts";

const VARS = {
	AUTH_SECRET: "s".repeat(32),
	FROM_EMAIL: "login@auth.test",
	ISSUER: "https://auth.test/",
	TURNSTILE_SECRET_KEY: "secret",
	TURNSTILE_SITE_KEY: "site",
};

test("fills in the session lengths and trims the issuer", () => {
	expect(parseSettings(VARS)).toMatchObject({
		issuer: "https://auth.test",
		sessionAbsoluteSeconds: 7_776_000,
		sessionIdleSeconds: 1_209_600,
	});
});

test("offers only the providers it has both halves of the credentials for", () => {
	const { providers } = parseSettings({
		...VARS,
		GOOGLE_CLIENT_ID: "id",
		GOOGLE_CLIENT_SECRET: "secret",
		LINKEDIN_CLIENT_SECRET: "secret",
		MICROSOFT_CLIENT_ID: "id",
	});
	expect(providers.google).toEqual({ clientId: "id", clientSecret: "secret" });
	expect([providers.facebook, providers.linkedin, providers.microsoft]).toEqual([
		undefined,
		undefined,
		undefined,
	]);
});

test.each([
	["a short secret", { AUTH_SECRET: "short" }],
	["an issuer without TLS", { ISSUER: "http://auth.test" }],
	["an issuer with a path", { ISSUER: "https://auth.test/sso" }],
	["a session that never idles out", { SESSION_IDLE_DAYS: "0" }],
	["an endless session", { SESSION_ABSOLUTE_DAYS: "9999" }],
	["a missing Turnstile key", { TURNSTILE_SECRET_KEY: "" }],
])("refuses %s", (_name, vars) => {
	expect(() => parseSettings({ ...VARS, ...vars })).toThrow();
});
