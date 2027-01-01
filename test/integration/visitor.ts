import type { Browser, Page } from "./browser.ts";
import { codeFor } from "./social.ts";
import { decodeJwt } from "jose";
import type { JWTPayload } from "jose";
import type { Profile } from "./social.ts";
import type { Provider } from "./provider.ts";
import { redeem } from "./browser.ts";
import { z } from "zod";

const tokensSchema = z.object({ id_token: z.string() });

// Presses a provider's button and returns where it leads.
async function press(browser: Browser, name: string): Promise<URL> {
	// Without this, somebody who is signed in already would be sent straight back to the site.
	const start = await browser.authorize({ prompt: "login" });
	const away = await browser.submit({ ...start, path: `/sign-in/${name}` });
	return away.leftFor ?? new URL("https://nowhere.test");
}

// Comes back from a provider that says this about the visitor.
async function comeBack(browser: Browser, name: string, profile: Profile): Promise<Page> {
	const away = await press(browser, name);
	const state = away.searchParams.get("state") ?? "";
	const query = new URLSearchParams({ code: codeFor(profile), state });
	return browser.open(`/callback/${name}?${query.toString()}`);
}

// Asks for the code on a page that wants an address confirmed, and returns the page to enter it on.
async function askForCode(
	browser: Browser,
	page: Page,
	email: string,
): Promise<{ readonly entry: Page; readonly link: string; readonly pin: string }> {
	const values = { "cf-turnstile-response": "token", email };
	const entry = await browser.submit({ ...page, path: "/sign-in" }, values);
	const text = browser.provider.emails.findLast((sent) => sent.to === email)?.text ?? "";
	const link = /https:\S+/u.exec(text)?.[0] ?? "";
	return {
		entry,
		link: link.replace("https://auth.test", ""),
		pin: /\d{6}/u.exec(text)?.[0] ?? "",
	};
}

async function confirm(browser: Browser, page: Page, email: string): Promise<Page> {
	const { entry, pin } = await askForCode(browser, page, email);
	return browser.submit(entry, { pin });
}

async function claims(provider: Provider, page: Page): Promise<JWTPayload> {
	const response = await redeem(provider, page);
	return decodeJwt(tokensSchema.parse(await response.json()).id_token);
}

export { askForCode, claims, comeBack, confirm, press };
