import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
	ALPHA_CALLBACK,
	BETA_CALLBACK,
	FRAPPE_CALLBACK,
	FRAPPE_SECRET,
	ISSUER,
	TENANTS,
} from "./fleet.ts";
import { Browser, redeem } from "./browser.ts";
import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";
import { z } from "zod";

const tokensSchema = z.object({ access_token: z.string(), id_token: z.string() });
const errorSchema = z.object({ error: z.string() });
const discoverySchema = z.looseObject({ issuer: z.string(), jwks_uri: z.string() });
const jwkSchema = z.looseObject({ kty: z.string() });
const jwksSchema = z.object({ keys: z.array(jwkSchema) });

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider();
});
afterAll(async () => provider.dispose());

async function verify(idToken: string, audience: string): ReturnType<typeof jwtVerify> {
	const response = await provider.fetch("/.well-known/jwks.json");
	const keys = createLocalJWKSet(jwksSchema.parse(await response.json()));
	return jwtVerify(idToken, keys, { audience, issuer: ISSUER });
}

describe("discovery", () => {
	test("only names endpoints that exist", async () => {
		const response = await provider.fetch("/.well-known/openid-configuration");
		const document = discoverySchema.parse(await response.json());
		expect(document.issuer).toBe(ISSUER);
		const paths = Object.entries(document)
			.filter(([name]) => name.endsWith("_endpoint") || name === "jwks_uri")
			.map(([, address]) => new URL(String(address)).pathname);
		expect(paths).toHaveLength(5);
		const statuses = await Promise.all(
			paths.map(async (path) => {
				const read = await provider.fetch(path);
				const posted = await provider.fetch(path, { method: "POST" });
				return [read.status, posted.status];
			}),
		);
		for (const pair of statuses) {
			expect(pair).not.toEqual([404, 404]);
		}
	});
});

describe("a WordPress site", () => {
	test("gets an RS256 ID token with a verified address, for itself only", async () => {
		const page = await new Browser(provider).signIn("token@people.test");
		const response = await redeem(provider, page);
		const { id_token: idToken } = tokensSchema.parse(await response.json());
		expect(decodeProtectedHeader(idToken).alg).toBe("RS256");
		const { payload } = await verify(idToken, "alpha");
		expect(payload).toMatchObject({ email: "token@people.test", email_verified: true });
		await expect(verify(idToken, "beta")).rejects.toThrow("aud");
	});

	test("may send the empty secret its setup instructions print", async () => {
		const page = await new Browser(provider).signIn("empty@people.test");
		const response = await redeem(provider, page, { client_secret: "" });
		expect(response.status).toBe(200);
	});

	test("keeps the same subject at every visit", async () => {
		const subjects = new Set<string | undefined>();
		for (let round = 0; round < 2; round += 1) {
			const page = await new Browser(provider).signIn("same@people.test");
			const response = await redeem(provider, page);
			const { id_token: idToken } = tokensSchema.parse(await response.json());
			const { payload } = await verify(idToken, "alpha");
			subjects.add(payload.sub);
		}
		expect(subjects.size).toBe(1);
		expect(subjects).not.toContain(undefined);
	});

	test.each([
		["another tenant", { client_id: "beta", redirect_uri: BETA_CALLBACK }],
		["another tenant with the right callback", { client_id: "beta" }],
		["an unknown client", { client_id: "nobody" }],
		["the wrong verifier", { code_verifier: "x".repeat(43) }],
		["no verifier", { code_verifier: "" }],
		["another callback", { redirect_uri: "https://recovery.alpha.test/?jwt_auth_callback=1" }],
		["a secret it does not have", { client_secret: "hunter2" }],
	])("refuses a code from %s", async (_name, params) => {
		const page = await new Browser(provider).signIn("refused@people.test");
		const response = await redeem(provider, page, params);
		expect(response.status).toBeGreaterThanOrEqual(400);
		expect(errorSchema.safeParse(await response.json()).success).toBeTrue();
	});

	test("can redeem a code once, however many requests arrive together", async () => {
		const page = await new Browser(provider).signIn("race@people.test");
		const responses = await Promise.all(
			Array.from({ length: 20 }, async () => redeem(provider, page)),
		);
		const statuses = responses.map((response) => response.status);
		expect(statuses.filter((status) => status === 200)).toHaveLength(1);
		expect(new Set(statuses)).toEqual(new Set([200, 400]));
	});
});

/** Does what Frappe's `rauth` client does: a secret in the body, no PKCE, then userinfo. */
describe("a Frappe site", () => {
	const visit = { client_id: "erp", redirect_uri: FRAPPE_CALLBACK };

	async function signIn(email: string): Promise<string> {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin(email, {
			...visit,
			code_challenge: "",
			code_challenge_method: "",
		});
		const done = await browser.submit(page, { pin });
		return done.leftFor?.searchParams.get("code") ?? "";
	}

	async function exchange(code: string, secret: string): Promise<Response> {
		return provider.fetch("/oauth2/token", {
			body: new URLSearchParams({
				...visit,
				client_secret: secret,
				code,
				grant_type: "authorization_code",
			}),
			method: "POST",
		});
	}

	test("reads a verified address and a name from userinfo", async () => {
		const response = await exchange(await signIn("jo@people.test"), FRAPPE_SECRET);
		const { access_token: token } = tokensSchema.parse(await response.json());
		const claims = await provider.fetch("/oauth2/userinfo", {
			headers: { Authorization: `Bearer ${token}` },
		});
		expect(await claims.json()).toMatchObject({
			email: "jo@people.test",
			email_verified: true,
			name: "jo",
		});
	});

	test("gets nothing with the wrong secret, or none", async () => {
		const wrong = await exchange(await signIn("wrong@people.test"), "guess");
		const none = await exchange(await signIn("none@people.test"), "");
		expect([wrong.ok, none.ok]).toEqual([false, false]);
	});

	test("gets nothing from userinfo with a made-up token", async () => {
		const response = await provider.fetch("/oauth2/userinfo", {
			headers: { Authorization: "Bearer made-up" },
		});
		expect(response.status).toBe(401);
	});
});

test("signs in many people at once on a cold start", async () => {
	const cold = await startProvider();
	const pages = await Promise.all(
		Array.from({ length: 25 }, async (_value, index) =>
			new Browser(cold).signIn(`cold-${index}@people.test`),
		),
	);
	const responses = await Promise.all(pages.map(async (page) => redeem(cold, page)));
	expect(responses.map((response) => response.status)).toEqual(
		Array.from({ length: 25 }, () => 200),
	);
	await cold.dispose();
}, 30_000);

test("refuses a tenant removed from the list, though the database still knows it", async () => {
	const without = await startProvider({
		tenants: TENANTS.filter((tenant) => tenant.clientId !== "alpha"),
	});
	const copy = await without.database();
	await copy
		.prepare(
			'INSERT INTO "oauthClient" ("id", "clientId", "clientDiscoveryId", "redirectUris") VALUES (?1, ?1, ?2, ?3)',
		)
		.bind("alpha", "tenants", JSON.stringify([ALPHA_CALLBACK]))
		.run();
	const page = await new Browser(without).authorize();
	expect(page.status).toBe(400);
	const token = await redeem(without, page, { code: "made-up" });
	expect(errorSchema.parse(await token.json()).error).toBe("invalid_client");
	await without.dispose();
});
