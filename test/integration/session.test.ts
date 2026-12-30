import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BETA_CALLBACK, SOLO_CALLBACK } from "./fleet.ts";
import { Browser } from "./browser.ts";
import { DAY_MS } from "#src/time.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

const BETA = { client_id: "beta", redirect_uri: BETA_CALLBACK };
const SOLO = { client_id: "solo", redirect_uri: SOLO_CALLBACK };

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider();
});
afterAll(async () => provider.dispose());

async function signedIn(email: string): Promise<Browser> {
	const browser = new Browser(provider);
	await browser.signIn(email);
	return browser;
}

describe("an existing session", () => {
	test("signs in silently at a site it was used at", async () => {
		const browser = await signedIn("silent@people.test");
		const page = await browser.authorize();
		expect(page.leftFor?.searchParams.get("code")).toBeString();
	});

	test("asks before signing in at a new site, then no longer", async () => {
		const browser = await signedIn("asks@people.test");
		const question = await browser.authorize(BETA);
		expect(question.path).toBe("/continue");
		expect(question.html).toContain("Beta Site");
		expect(question.html).toContain("asks@people.test");
		const agreed = await browser.submit(question);
		expect(agreed.leftFor?.origin).toBe("https://beta.test");
		const later = await browser.authorize(BETA);
		expect(later.leftFor?.origin).toBe("https://beta.test");
	});

	test("cannot be used at a new site by another site's form", async () => {
		const browser = await signedIn("clickjacked@people.test");
		const question = await browser.authorize(BETA);
		const forged = await browser.submit(question, {}, { "Sec-Fetch-Site": "cross-site" });
		expect(forged.status).toBe(410);
	});

	test("asks again when another tab switched accounts meanwhile", async () => {
		const browser = await signedIn("first@people.test");
		const question = await browser.authorize(BETA);
		const other = await signedIn("second@people.test");
		browser.cookie = other.cookie;
		const again = await browser.submit(question);
		expect(again.leftFor).toBeUndefined();
		expect(again.html).toContain("second@people.test");
	});

	test("goes back to asking for an address when it ended meanwhile", async () => {
		const browser = await signedIn("ended@people.test");
		const question = await browser.authorize(BETA);
		browser.cookie = "";
		const page = await browser.submit(question);
		expect(page.path).toBe("/sign-in");
	});

	test("does not count when the site asks for a new sign-in", async () => {
		const browser = await signedIn("fresh@people.test");
		const page = await browser.authorize({ prompt: "login" });
		expect(page.path).toBe("/sign-in");
		const done = await browser.signIn("fresh@people.test", { prompt: "login" });
		expect(done.leftFor?.searchParams.get("code")).toBeString();
	});

	test("never counts at a site without single sign-on", async () => {
		const browser = new Browser(provider);
		const done = await browser.signIn("solo@people.test", SOLO);
		expect(done.leftFor?.origin).toBe("https://solo.test");
		const page = await browser.authorize(SOLO);
		expect(page.path).toBe("/sign-in");
		// Nor by posting that page's request to the "Continue as" form.
		const bypass = await browser.open("/continue", {
			body: new URLSearchParams({ ...page.fields, email: "solo@people.test" }),
			headers: { "Sec-Fetch-Site": "same-origin" },
			method: "POST",
		});
		expect(bypass.path).toBe("/sign-in");
	});

	test("ends after its longest lifetime, however recently it was used", async () => {
		const browser = await signedIn("old@people.test");
		const database = await provider.database();
		const longAgo = new Date(Date.now() - 91 * DAY_MS).toISOString();
		await database
			.prepare(
				`UPDATE "session" SET "createdAt" = ? WHERE "userId" = (SELECT "id" FROM "user" WHERE "email" = ?)`,
			)
			.bind(longAgo, "old@people.test")
			.run();
		const page = await browser.authorize();
		expect(page.path).toBe("/sign-in");
	});

	test("is replaced, not kept beside the new one, when somebody else signs in", async () => {
		const browser = await signedIn("before@people.test");
		const { cookie } = browser;
		await browser.signIn("after@people.test", { prompt: "login" });
		const old = new Browser(provider);
		old.cookie = cookie;
		const page = await old.authorize();
		expect(page.path).toBe("/sign-in");
	});

	test("answers a site that wants no questions with an error", async () => {
		const page = await new Browser(provider).authorize({ prompt: "none" });
		expect(page.leftFor?.searchParams.get("error")).toBe("login_required");
	});
});

function signOutPath(target: string): string {
	return `/oauth2/end-session?${new URLSearchParams({ post_logout_redirect_uri: target }).toString()}`;
}
describe("signing out", () => {
	test("ends the session everywhere and returns to the site", async () => {
		const browser = await signedIn("out@people.test");
		const { cookie } = browser;
		const page = await browser.open(signOutPath("https://alpha.test/"));
		expect(page.leftFor?.href).toBe("https://alpha.test/");
		browser.cookie = cookie;
		const after = await browser.authorize();
		expect(after.path).toBe("/sign-in");
	});

	test.each(["https://evil.test/", "https://alpha.test.evil.test/", "//evil.test", ""])(
		"never returns to %p",
		async (target) => {
			const browser = await signedIn("open@people.test");
			const page = await browser.open(signOutPath(target));
			expect(page.leftFor).toBeUndefined();
			expect(page.html).toContain("signed out");
			expect(browser.cookie).not.toContain("session_token");
		},
	);
});
