import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { askForCode, claims, comeBack, confirm } from "./visitor.ts";
import { ALPHA } from "./fleet.ts";
import { Browser } from "./browser.ts";
import { DAY_MS } from "#src/time.ts";
import type { Page } from "./browser.ts";
import { PERSONAL } from "./social.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

const COMPANY = "11111111-2222-3333-4444-555555555555";

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider({ social: true });
});
afterAll(async () => provider.dispose());

// Makes the last confirmation of an account this many days old.
async function age(accountId: string, days: number): Promise<void> {
	const database = await provider.database();
	await database
		.prepare('UPDATE "account" SET "updatedAt" = ? WHERE "accountId" = ?')
		.bind(new Date(Date.now() - days * DAY_MS).toISOString(), accountId)
		.run();
}

describe("any other address", () => {
	test.each([
		["google", { email_verified: true, sub: "x1" }],
		["google", { email_verified: false, hd: "people.test", sub: "x2" }],
		["microsoft", { email_verified: true, oid: "x3", tid: COMPANY, xms_edov: true }],
		["microsoft", { oid: "x4", tid: PERSONAL }],
		["facebook", { email_verified: true, id: "x5" }],
		["linkedin", { email_verified: true, sub: "x6" }],
	])("is never taken from %s alone: %o", async (name, profile) => {
		const email = "admin@people.test";
		await new Browser(provider).signIn(email);
		const browser = new Browser(provider);
		const page = await comeBack(browser, name, { ...profile, email, name: "Mallory" });
		expect(page.leftFor).toBeUndefined();
		expect(page.html).toContain("Confirm your email address");
		expect(browser.cookie).not.toContain("session_token");
	});

	test("creates nobody until it is confirmed", async () => {
		const email = "nobody@people.test";
		await comeBack(new Browser(provider), "facebook", { email, id: "f-nobody", name: "N" });
		const database = await provider.database();
		const found = database.prepare('SELECT "id" FROM "user" WHERE "email" = ?').bind(email);
		expect(await found.first()).toBeNull();
	});

	test.each([
		["facebook", { id: "once-f" }],
		["linkedin", { sub: "once-l" }],
		["microsoft", { oid: "once-m", tid: COMPANY }],
	])("needs one code with %s, and none after that", async (name, ids) => {
		const email = `once-${name}@people.test`;
		const profile = { ...ids, email, name: "Ann" };
		const browser = new Browser(provider);
		const first = await confirm(browser, await comeBack(browser, name, profile), email);
		expect(first.leftFor?.origin).toBe(ALPHA);
		const second = await comeBack(new Browser(provider), name, profile);
		expect(second.leftFor?.origin).toBe(ALPHA);
		const [before, after] = [await claims(provider, first), await claims(provider, second)];
		expect(after.sub).toBe(before.sub ?? "");
	});

	test("can be confirmed with the emailed link, also after a wrong code", async () => {
		const email = "link@people.test";
		const profile = { email, id: "f-link", name: "L" };
		const browser = new Browser(provider);
		const asked = await askForCode(browser, await comeBack(browser, "facebook", profile), email);
		const wrong = await browser.submit(asked.entry, {
			pin: asked.pin === "000000" ? "1" : "000000",
		});
		expect(wrong.fields["identity"]).toBe(asked.entry.fields["identity"] ?? "");
		await browser.open(asked.link);
		const again = await comeBack(new Browser(provider), "facebook", profile);
		expect(again.leftFor?.origin).toBe(ALPHA);
	});

	test.each([
		["still counts", 89, ALPHA],
		["has to be confirmed again", 91, undefined],
	])("%s %i days after the code", async (_name, days, origin) => {
		const email = `aged-${days}@people.test`;
		const profile = { email, id: `f-aged-${days}`, name: "O" };
		const browser = new Browser(provider);
		await confirm(browser, await comeBack(browser, "facebook", profile), email);
		await age(profile.id, days);
		const later = await comeBack(browser, "facebook", profile);
		expect(later.leftFor?.origin).toBe(origin);
	});

	test("counts anew once it is confirmed again", async () => {
		const profile = { email: "renewed@people.test", id: "f-renewed", name: "R" };
		const browser = new Browser(provider);
		const ask = async (): Promise<Page> => comeBack(browser, "facebook", profile);
		await confirm(browser, await ask(), profile.email);
		await age(profile.id, 91);
		await confirm(browser, await ask(), profile.email);
		const later = await ask();
		expect(later.leftFor?.origin).toBe(ALPHA);
	});

	test("links nothing when a code for a different address is used", async () => {
		const profile = { email: "victim@people.test", id: "f-mallory", name: "M" };
		const browser = new Browser(provider);
		const page = await comeBack(browser, "facebook", profile);
		const other = await confirm(browser, page, "mallory@people.test");
		expect(other.leftFor?.origin).toBe(ALPHA);
		const again = await comeBack(new Browser(provider), "facebook", profile);
		expect(again.leftFor).toBeUndefined();
	});

	test("moves an account along when its address changes", async () => {
		const ids = { id: "f-moved", name: "M" };
		const browser = new Browser(provider);
		const before = { ...ids, email: "before@people.test" };
		const after = { ...ids, email: "after@people.test" };
		await confirm(browser, await comeBack(browser, "facebook", before), before.email);
		const moved = await comeBack(new Browser(provider), "facebook", after);
		expect(moved.leftFor).toBeUndefined();
		await confirm(browser, await comeBack(browser, "facebook", after), after.email);
		const page = await comeBack(new Browser(provider), "facebook", after);
		expect(await claims(provider, page)).toMatchObject({ email: after.email });
	});
});
