import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { claims, comeBack, confirm, press } from "./visitor.ts";
import { codeFor, PERSONAL } from "./social.ts";
import { ALPHA } from "./fleet.ts";
import { Browser } from "./browser.ts";
import { DAY_MS } from "#src/time.ts";
import { makeCertificate } from "#test/certificate.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider({ social: true });
});
afterAll(async () => provider.dispose());

describe("the buttons", () => {
	test("are offered for every provider with credentials", async () => {
		const page = await new Browser(provider).authorize();
		for (const label of ["Google", "Microsoft", "Facebook", "LinkedIn"]) {
			expect(page.html).toContain(`Continue with ${label}`);
		}
	});

	test.each([
		["google", "https://accounts.google.com", "google-id"],
		["microsoft", "https://login.microsoftonline.com", "microsoft-id"],
		["facebook", "https://www.facebook.com", "facebook-id"],
		["linkedin", "https://www.linkedin.com", "linkedin-id"],
	])("lead to %s, asking for no more than an identity", async (name, origin, clientId) => {
		const away = await press(new Browser(provider), name);
		expect(away.origin).toBe(origin);
		expect(away.searchParams.get("client_id")).toBe(clientId);
		expect(away.searchParams.get("redirect_uri")).toBe(`https://auth.test/callback/${name}`);
		const scopes = new Set((away.searchParams.get("scope") ?? "").split(/[ ,]/u));
		expect(scopes.isSubsetOf(new Set(["openid", "email", "profile", "public_profile"]))).toBeTrue();
	});

	test("are refused from another site", async () => {
		const browser = new Browser(provider);
		const start = await browser.authorize();
		const headers = { "Sec-Fetch-Site": "cross-site" };
		const forged = await browser.submit({ ...start, path: "/sign-in/google" }, {}, headers);
		expect(forged.status).toBe(410);
	});

	test("do not exist without credentials", async () => {
		const plain = await startProvider();
		const browser = new Browser(plain);
		const start = await browser.authorize();
		expect(start.html).not.toContain("Continue with");
		const pressed = await browser.submit({ ...start, path: "/sign-in/google" });
		const returned = await browser.open("/callback/google?code=a&state=b");
		expect([pressed.status, returned.status]).toEqual([404, 404]);
		await plain.dispose();
	});
});

describe("an address the provider runs itself", () => {
	test.each([
		["google", "a@gmail.com", { email_verified: true, sub: "g1" }],
		["google", "b@workspace.test", { email_verified: true, hd: "workspace.test", sub: "g2" }],
		["microsoft", "c@outlook.com", { oid: "m1", tid: PERSONAL }],
	])("signs in with %s as %s at once", async (name, email, profile) => {
		const page = await comeBack(new Browser(provider), name, { ...profile, email, name: "Ann" });
		expect(page.leftFor?.origin).toBe(ALPHA);
		expect(page.leftFor?.searchParams.get("state")).toBe("site-state");
		expect(await claims(provider, page)).toMatchObject({ email, email_verified: true });
	});

	test("is the same person as with a code", async () => {
		const email = "same@gmail.com";
		const typed = await claims(provider, await new Browser(provider).signIn(email));
		const profile = { email, email_verified: true, sub: "g-same" };
		const pressed = await claims(
			provider,
			await comeBack(new Browser(provider), "google", profile),
		);
		const typedAgain = await claims(provider, await new Browser(provider).signIn(email));
		expect([pressed.sub, typedAgain.sub]).toEqual([typed.sub, typed.sub]);
	});

	test("leaves no token of the provider behind", async () => {
		const profile = { email: "tokens@gmail.com", email_verified: true, sub: "g-tokens" };
		await comeBack(new Browser(provider), "google", profile);
		await comeBack(new Browser(provider), "google", profile);
		const database = await provider.database();
		const row = await database
			.prepare(
				'SELECT "accessToken", "refreshToken", "idToken" FROM "account" WHERE "accountId" = ?',
			)
			.bind("g-tokens")
			.first();
		expect(Object.values(row ?? { missing: true }).some(Boolean)).toBeFalse();
	});
});

describe("a callback that is not what it seems", () => {
	test("cannot bring an identity of its own", async () => {
		const browser = new Browser(provider);
		const away = await press(browser, "google");
		const identity = JSON.stringify({
			accountId: "forged",
			email: "victim@people.test",
			expiresAt: Date.now() + DAY_MS,
			provider: "google",
		});
		const query = new URLSearchParams({
			error: "confirm_address",
			error_description: identity,
			state: away.searchParams.get("state") ?? "",
		});
		const page = await browser.open(`/callback/google?${query.toString()}`);
		expect(page.html).not.toContain("Confirm your email address");
		expect(page.html).not.toContain("forged");
		expect(page.html).toContain("work. Try again");
	});

	test("is refused in a browser that did not start it", async () => {
		const away = await press(new Browser(provider), "google");
		const query = new URLSearchParams({
			code: codeFor({ email: "mallory@gmail.com", email_verified: true, sub: "g-csrf" }),
			state: away.searchParams.get("state") ?? "",
		});
		const victim = new Browser(provider);
		const page = await victim.open(`/callback/google?${query.toString()}`);
		expect(page.leftFor).toBeUndefined();
		expect(victim.cookie).not.toContain("session_token");
	});

	test("without an open sign-in says it has expired", async () => {
		const page = await new Browser(provider).open("/callback/google?code=a&state=b");
		expect(page.status).toBe(410);
	});
});

test("carries on by email when somebody changes their mind at the provider", async () => {
	const browser = new Browser(provider);
	const away = await press(browser, "linkedin");
	const query = new URLSearchParams({
		error: "user_cancelled_login",
		error_description: "<b>nope</b>",
		state: away.searchParams.get("state") ?? "",
	});
	const page = await browser.open(`/callback/linkedin?${query.toString()}`);
	expect(page.html).toContain("Signing in with LinkedIn didn");
	expect(page.html).not.toContain("nope");
	const done = await confirm(browser, page, "changed-mind@people.test");
	expect(done.leftFor?.origin).toBe(ALPHA);
});

test("asks for an address when the provider has none", async () => {
	const page = await comeBack(new Browser(provider), "facebook", { id: "f-phone", name: "P" });
	expect(page.html).toContain("share an email address");
});

test("replaces the session of whoever was signed in before", async () => {
	const browser = new Browser(provider);
	await browser.signIn("first@people.test");
	const old = browser.cookie;
	const profile = { email: "second@gmail.com", email_verified: true, sub: "g-second" };
	const page = await comeBack(browser, "google", profile);
	expect(await claims(provider, page)).toMatchObject({ email: "second@gmail.com" });
	browser.cookie = old;
	const silent = await browser.authorize({ prompt: "none" });
	expect(silent.leftFor?.searchParams.get("error")).toBe("login_required");
});

test("signs in with Microsoft using a certificate instead of a secret", async () => {
	const { pem: certificate } = await makeCertificate();
	const certified = await startProvider({ certificate, social: true });
	const profile = { email: "cert@outlook.com", name: "C", oid: "m-cert", tid: PERSONAL };
	const page = await comeBack(new Browser(certified), "microsoft", profile);
	expect(page.leftFor?.origin).toBe(ALPHA);
	await certified.dispose();
});
