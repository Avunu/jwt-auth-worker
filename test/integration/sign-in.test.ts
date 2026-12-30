import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ALPHA_CALLBACK, BETA_CALLBACK } from "./fleet.ts";
import { authorizePath, Browser } from "./browser.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider();
});
afterAll(async () => provider.dispose());

describe("starting a sign-in", () => {
	test("shows the site's own name on a hardened page", async () => {
		const page = await new Browser(provider).authorize();
		expect(page.status).toBe(200);
		expect(page.html).toContain("Alpha Site");
		const policy = page.headers.get("Content-Security-Policy") ?? "";
		expect(policy).toContain("frame-ancestors 'none'");
		// Chrome would apply it to the redirect that returns people to their site.
		expect(policy).not.toContain("form-action");
		expect(page.headers.get("Cache-Control")).toBe("private, no-cache");
	});

	test("allows exactly the script it contains", async () => {
		const page = await new Browser(provider).authorize();
		const inline = /<script>(?<code>.*?)<\/script>/su.exec(page.html)?.groups?.["code"] ?? "";
		expect(inline).not.toBe("");
		const digest = new Bun.CryptoHasher("sha256").update(inline).digest("base64");
		expect(page.headers.get("Content-Security-Policy")).toContain(`'sha256-${digest}'`);
	});

	test.each([
		["an unknown client", { client_id: "nobody" }],
		["another tenant's callback", { redirect_uri: BETA_CALLBACK }],
		["an unregistered callback", { redirect_uri: "https://evil.test/" }],
		["a longer callback", { redirect_uri: `${ALPHA_CALLBACK}&next=evil` }],
		["a missing state", { state: "" }],
		["another response type", { response_type: "token" }],
	])("refuses %s without leaving the provider", async (_name, params) => {
		const page = await new Browser(provider).authorize(params);
		expect(page.status).toBe(400);
		expect(page.leftFor).toBeUndefined();
	});

	test("refuses a repeated parameter", async () => {
		const path = `${authorizePath()}&redirect_uri=${encodeURIComponent("https://evil.test/")}`;
		const page = await new Browser(provider).open(path);
		expect(page.status).toBe(400);
	});

	test("sends a request without PKCE back to the site with an error", async () => {
		const page = await new Browser(provider).authorize({
			code_challenge: "",
			code_challenge_method: "",
		});
		expect(page.leftFor?.origin).toBe("https://alpha.test");
		expect(page.leftFor?.searchParams.get("error")).toBe("invalid_request");
	});

	test("ignores scripts and probes", async () => {
		const scripted = await provider.fetch(authorizePath(), {
			headers: { "Sec-Fetch-Mode": "cors" },
		});
		const probed = await provider.fetch(authorizePath(), { method: "HEAD" });
		expect([scripted.status, probed.status]).toEqual([204, 204]);
	});
});

describe("entering a code", () => {
	test("returns to the site with a code and its state", async () => {
		const page = await new Browser(provider).signIn("returns@people.test");
		expect(page.status).toBe(302);
		expect(page.leftFor?.origin).toBe("https://alpha.test");
		expect(page.leftFor?.searchParams.get("jwt_auth_callback")).toBe("1");
		expect(page.leftFor?.searchParams.get("state")).toBe("site-state");
	});

	test("sets one hardened session cookie", async () => {
		const page = await new Browser(provider).signIn("cookie@people.test");
		const [cookie = "", ...others] = page.headers.getSetCookie();
		expect(others).toBeEmpty();
		expect(cookie).toStartWith("__Host-auth.session_token=");
		expect(cookie).toMatch(/; Path=\/; HttpOnly; Secure; SameSite=Lax$/u);
	});

	test("emails the code in the site's name", async () => {
		await new Browser(provider).requestPin("mail@people.test");
		const email = provider.emails.findLast((sent) => sent.to === "mail@people.test");
		expect(email?.from).toEqual({ email: "login@auth.test", name: "Alpha Site sign-in" });
		expect(email?.replyTo).toBe("owner@alpha.test");
	});

	test("never stores the code in readable form", async () => {
		const { pin } = await new Browser(provider).requestPin("stored@people.test");
		const database = await provider.database();
		const { results } = await database.prepare('SELECT * FROM "verification"').all();
		const stored = JSON.stringify(results);
		expect(stored).toContain("stored@people.test");
		expect(stored).not.toContain(pin);
	});

	test("treats differently typed addresses as one person", async () => {
		const browser = new Browser(provider);
		const start = await browser.authorize();
		const page = await browser.submit(start, {
			"cf-turnstile-response": "token",
			email: "  Mixed@People.TEST ",
		});
		expect(page.fields["email"]).toBe("mixed@people.test");
	});

	test("explains a wrong code and still accepts the right one", async () => {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin("typo@people.test");
		const wrong = await browser.submit(page, { pin: pin === "000000" ? "000001" : "000000" });
		expect(wrong.status).toBe(401);
		expect(wrong.html).toContain("incorrect");
		const right = await browser.submit(wrong, { pin });
		expect(right.leftFor?.origin).toBe("https://alpha.test");
	});

	test("tells somebody who submits twice that it worked", async () => {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin("twice@people.test");
		await browser.submit(page, { pin });
		const again = await browser.submit(page, { pin });
		expect(again.status).toBe(200);
		expect(again.html).toContain("already signed in");
	});

	test("does not accept a code on a page that did not ask for it", async () => {
		const { pin } = await new Browser(provider).requestPin("victim@people.test");
		const attacker = new Browser(provider);
		const { page } = await attacker.requestPin("attacker@people.test");
		const stolen = await attacker.submit(page, { email: "victim@people.test", pin });
		expect(stolen.status).toBe(401);
		expect(attacker.cookie).not.toContain("session_token");
	});

	test("answers an enhanced form with a card and an address, never a redirect", async () => {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin("enhanced@people.test");
		const card = await browser.submit(page, { pin: "abc" }, { "X-Partial": "1" });
		expect(card.html).toStartWith('<main class="card" id="card">');
		const done = await browser.submit(page, { pin }, { "X-Partial": "1" });
		expect(done.status).toBe(200);
		expect(done.headers.has("Location")).toBeFalse();
		expect(done.leftFor?.origin).toBe("https://alpha.test");
	});
});

describe("forged and stale forms", () => {
	test("refuses a form posted by another site", async () => {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin("csrf@people.test");
		const forged = await browser.submit(page, { pin }, { "Sec-Fetch-Site": "cross-site" });
		expect(forged.status).toBe(410);
		expect(browser.cookie).not.toContain("session_token");
	});

	test("refuses a request whose signature does not match", async () => {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin("tampered@people.test");
		const query = new URLSearchParams(page.fields["query"]);
		query.set("client_id", "beta");
		query.set("redirect_uri", BETA_CALLBACK);
		const tampered = await browser.submit(page, { pin, query: query.toString() });
		expect(tampered.leftFor).toBeUndefined();
		expect(browser.cookie).not.toContain("session_token");
	});

	test("refuses a page that has been open too long", async () => {
		const browser = new Browser(provider);
		const start = await browser.authorize();
		const query = new URLSearchParams(start.fields["query"]);
		query.set("exp", "1");
		const stale = await browser.submit(start, { query: query.toString() });
		expect(stale.status).toBe(410);
	});
});

test("sends nothing when Turnstile says no", async () => {
	const strict = await startProvider({ turnstile: false });
	const { page } = await new Browser(strict).requestPin("robot@people.test");
	expect(page.status).toBe(403);
	expect(strict.emails).toBeEmpty();
	await strict.dispose();
});

test("limits how many codes an address can be sent", async () => {
	const strict = await startProvider({ limit: 2 });
	const statuses: number[] = [];
	for (let round = 0; round < 3; round += 1) {
		const { page } = await new Browser(strict).requestPin("many@people.test");
		statuses.push(page.status);
	}
	expect(statuses).toEqual([200, 200, 429]);
	await strict.dispose();
});

test("exposes none of Better Auth's other routes", async () => {
	const requests = [
		["POST", "/sign-in/email-otp"],
		["POST", "/email-otp/send-verification-otp"],
		["POST", "/oauth2/register"],
		["POST", "/oauth2/consent"],
		["POST", "/oauth2/introspect"],
		["POST", "/admin/oauth2/create-client"],
		["POST", "/update-user"],
		["POST", "/change-email"],
		["GET", "/get-session"],
		["GET", "/token"],
		["GET", "/oauth2/token"],
	] as const;
	const statuses = await Promise.all(
		requests.map(async ([method, path]) => {
			const response = await provider.fetch(path, { method });
			return response.status;
		}),
	);
	expect(new Set(statuses)).toEqual(new Set([404]));
});
