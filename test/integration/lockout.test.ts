import { afterAll, beforeAll, expect, test } from "bun:test";
import { Browser } from "./browser.ts";
import type { Page } from "./browser.ts";
import type { Provider } from "./provider.ts";
import { startProvider } from "./provider.ts";

let provider: Provider;
beforeAll(async () => {
	provider = await startProvider();
});
afterAll(async () => provider.dispose());

/** An open code page in its browser. */
interface Pending {
	readonly browser: Browser;
	readonly page: Page;
	readonly pin: string;
}

// Submits distinct wrong codes one after another.
async function guess(pending: Pending, times: number): Promise<Page[]> {
	const { browser, page, pin } = pending;
	const answers: Page[] = [];
	for (const attempt of Array.from({ length: times }).keys()) {
		const wrong = String((Number(pin) + attempt + 1) % 1_000_000).padStart(6, "0");
		answers.push(await browser.submit(page, { pin: wrong }));
	}
	return answers;
}

test("a code stops working after five wrong guesses", async () => {
	const browser = new Browser(provider);
	const { page, pin } = await browser.requestPin("five@people.test");
	await guess({ browser, page, pin }, 5);
	const right = await browser.submit(page, { pin });
	expect(right.leftFor).toBeUndefined();
	expect(right.html).toContain("can no longer be used");
});

test("simultaneous guesses get no more tries than patient ones", async () => {
	const browser = new Browser(provider);
	const { page, pin } = await browser.requestPin("flood@people.test");
	const answers = await Promise.all(
		Array.from({ length: 40 }, async (_value, index) =>
			browser.submit(page, { pin: String((Number(pin) + index + 1) % 1_000_000).padStart(6, "0") }),
		),
	);
	const checked = answers.filter((answer) => answer.html.includes("incorrect"));
	expect(checked).toHaveLength(5);
	const right = await browser.submit(page, { pin });
	expect(right.leftFor).toBeUndefined();
});

test("one right code signs in once, however many requests arrive together", async () => {
	const browser = new Browser(provider);
	const { page, pin } = await browser.requestPin("double@people.test");
	const answers = await Promise.all(
		Array.from({ length: 10 }, async () => new Browser(provider).submit(page, { pin })),
	);
	const succeeded = answers.filter((answer) => answer.leftFor !== undefined);
	expect(succeeded).toHaveLength(1);
});

test("asking for new codes does not reset the count", async () => {
	const address = "attacked@people.test";
	for (let round = 0; round < 2; round += 1) {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin(address);
		await guess({ browser, page, pin }, 5);
	}
	const browser = new Browser(provider);
	const { page, pin } = await browser.requestPin(address);
	const [answer] = await guess({ browser, page, pin }, 1);
	expect(answer?.status).toBe(429);
	expect(answer?.html).not.toContain(address);
});

test("a locked address is sent no code", async () => {
	const address = "locked@people.test";
	for (let round = 0; round < 3; round += 1) {
		const browser = new Browser(provider);
		await guess({ browser, ...(await browser.requestPin(address)) }, 5);
	}
	const sent = provider.emails.length;
	const { page: refused } = await new Browser(provider).requestPin(address);
	expect(refused.status).toBe(429);
	expect(provider.emails).toHaveLength(sent);
});

test("signing in clears earlier mistakes", async () => {
	const address = "fumbles@people.test";
	for (let round = 0; round < 3; round += 1) {
		const browser = new Browser(provider);
		const { page, pin } = await browser.requestPin(address);
		await guess({ browser, page, pin }, 4);
		const done = await browser.submit(page, { pin });
		expect(done.leftFor?.origin).toBe("https://alpha.test");
	}
});

test("nobody can lock an address, or use up its code, without asking for one", async () => {
	const address = "bystander@people.test";
	const victim = new Browser(provider);
	const { page, pin } = await victim.requestPin(address);
	const attacker = new Browser(provider);
	const { page: own } = await attacker.requestPin("somebody@people.test");
	await Promise.all(
		Array.from({ length: 30 }, async () =>
			attacker.submit(own, { challenge: crypto.randomUUID(), email: address, pin: "000000" }),
		),
	);
	const done = await victim.submit(page, { pin });
	expect(done.leftFor?.origin).toBe("https://alpha.test");
});
