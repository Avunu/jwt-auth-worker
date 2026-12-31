import { afterAll, beforeAll, expect, test } from "bun:test";
import { authorizePath, Browser, redemption } from "./browser.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

// The WordPress plugin remembers version 4's addresses for a day after an upgrade.
const START = authorizePath().replace("/oauth2/authorize", "/authorize");

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider();
});
afterAll(async () => provider.dispose());

test("a sign-in works at version 4's addresses", async () => {
	const browser = new Browser(provider);
	const page = await browser.signIn("upgraded@people.test", {}, START);
	const response = await provider.fetch("/token", redemption(page));
	expect(response.status).toBe(200);
	expect(await response.json()).toHaveProperty("id_token");
});

test("signing out works at version 4's address", async () => {
	const browser = new Browser(provider);
	await browser.signIn("leaving@people.test", {}, START);
	const signedOut = await browser.open("/logout?post_logout_redirect_uri=https://alpha.test/");
	expect(signedOut.leftFor?.href).toBe("https://alpha.test/");
	const again = await browser.open(START);
	expect(again.path).toBe("/sign-in");
});

test("a code from the wrong verifier is refused at version 4's address", async () => {
	const page = await new Browser(provider).signIn("refused-v4@people.test", {}, START);
	const response = await provider.fetch(
		"/token",
		redemption(page, { code_verifier: "x".repeat(43) }),
	);
	expect(response.status).toBeGreaterThanOrEqual(400);
});
