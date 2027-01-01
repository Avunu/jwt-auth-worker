import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Browser, redeem } from "./browser.ts";
import { ALPHA } from "./fleet.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

const ELSEWHERE = "in the browser you started signing in with";

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider();
});
afterAll(async () => provider.dispose());

describe("in the browser that asked for it", () => {
	test("signs in with one click and returns to the site", async () => {
		const browser = new Browser(provider);
		const { link } = await browser.requestPin("click@people.test");
		const page = await browser.open(link);
		expect(page.status).toBe(302);
		expect(page.leftFor?.origin).toBe(ALPHA);
		expect(page.leftFor?.searchParams.get("state")).toBe("site-state");
		const tokens = await redeem(provider, page);
		expect(tokens.status).toBe(200);
	});

	test("works when a mail site opens it", async () => {
		const browser = new Browser(provider);
		const { link } = await browser.requestPin("webmail@people.test");
		const page = await browser.open(link, { headers: { "Sec-Fetch-Site": "cross-site" } });
		expect(page.leftFor?.origin).toBe(ALPHA);
	});

	test("works once", async () => {
		const browser = new Browser(provider);
		const { link } = await browser.requestPin("reuse@people.test");
		await browser.open(link);
		const again = await browser.open(link);
		expect(again.leftFor).toBeUndefined();
		expect(again.html).toContain("already signed in");
	});

	test("ends the code", async () => {
		const browser = new Browser(provider);
		const { link, page, pin } = await browser.requestPin("link-first@people.test");
		await browser.open(link);
		const typed = await new Browser(provider).submit(page, { pin });
		expect(typed.leftFor).toBeUndefined();
	});

	test("ends with the code", async () => {
		const browser = new Browser(provider);
		const { link, page, pin } = await browser.requestPin("code-first@people.test");
		const { cookie } = browser;
		await browser.submit(page, { pin });
		browser.cookie = cookie;
		const clicked = await browser.open(link);
		expect(clicked.leftFor).toBeUndefined();
	});

	test("signs in once when link and code arrive together", async () => {
		const browser = new Browser(provider);
		const { link, page, pin } = await browser.requestPin("race@people.test");
		const { cookie } = browser;
		const answers = await Promise.all(
			Array.from({ length: 10 }, async (_value, index) => {
				const copy = new Browser(provider);
				copy.cookie = cookie;
				return index % 2 === 0 ? copy.open(link) : copy.submit(page, { pin });
			}),
		);
		expect(answers.filter((answer) => answer.leftFor !== undefined)).toHaveLength(1);
	});

	test("stops working when a newer code is sent", async () => {
		const browser = new Browser(provider);
		const { link } = await browser.requestPin("newer@people.test");
		const { link: newer } = await browser.requestPin("newer@people.test");
		const old = await browser.open(link);
		expect(old.html).toContain(ELSEWHERE);
		const page = await browser.open(newer);
		expect(page.leftFor?.origin).toBe(ALPHA);
	});

	test("stops working after five wrong codes, like the code itself", async () => {
		const browser = new Browser(provider);
		const { link, page, pin } = await browser.requestPin("spent@people.test");
		for (let round = 1; round <= 5; round += 1) {
			await browser.submit(page, {
				pin: String((Number(pin) + round) % 1_000_000).padStart(6, "0"),
			});
		}
		const spent = await browser.open(link);
		expect(spent.leftFor).toBeUndefined();
	});
});

describe("anywhere else", () => {
	test("signs nobody in, and leaves both link and code working", async () => {
		const browser = new Browser(provider);
		const { link } = await browser.requestPin("scanned@people.test");
		const scanner = new Browser(provider);
		const visits = await Promise.all(Array.from({ length: 10 }, async () => scanner.open(link)));
		expect(visits.every((visit) => visit.html.includes(ELSEWHERE))).toBeTrue();
		expect(visits.every((visit) => visit.leftFor === undefined)).toBeTrue();
		expect(scanner.cookie).toBe("");
		const page = await browser.open(link);
		expect(page.leftFor?.origin).toBe(ALPHA);
	});

	test("does not sign in whoever started a sign-in with somebody else's address", async () => {
		const attacker = new Browser(provider);
		const { link, page } = await attacker.requestPin("target@people.test");
		const target = new Browser(provider);
		await target.open(link);
		expect(target.cookie).toBe("");
		const guess = await attacker.open("/link?token=guess");
		expect(guess.html).toContain(ELSEWHERE);
		expect(attacker.cookie).not.toContain("session_token");
		expect(page.html).not.toContain("token=");
	});

	test("does not accept another sign-in's cookie", async () => {
		const { link } = await new Browser(provider).requestPin("mine@people.test");
		const other = new Browser(provider);
		await other.requestPin("theirs@people.test");
		const crossed = await other.open(link);
		expect(crossed.html).toContain(ELSEWHERE);
	});
});

test("ignores scripts and preloading", async () => {
	const browser = new Browser(provider);
	const { link } = await browser.requestPin("preload@people.test");
	const scripted = await browser.open(link, { headers: { "Sec-Fetch-Mode": "cors" } });
	const preloaded = await browser.open(link, { headers: { "Sec-Purpose": "prefetch" } });
	expect([scripted.status, preloaded.status]).toEqual([204, 204]);
	const page = await browser.open(link);
	expect(page.leftFor?.origin).toBe(ALPHA);
});

test("keeps the pending sign-in in one hardened, unreadable cookie", async () => {
	const { page, pin } = await new Browser(provider).requestPin("jar@people.test", {
		state: "s".repeat(400),
	});
	const [cookie = "", ...others] = page.headers.getSetCookie();
	expect(others).toBeEmpty();
	expect(cookie).toStartWith("__Host-auth.link=");
	expect(cookie).toEndWith("; Max-Age=300; Path=/; HttpOnly; Secure; SameSite=Lax");
	expect(cookie).not.toContain(pin);
	expect(cookie).not.toContain("jar@people.test");
	// Browsers drop a cookie above 4096 bytes.
	expect(cookie.length).toBeLessThan(4000);
});
