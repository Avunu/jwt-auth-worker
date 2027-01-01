import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { enhance } from "#browser/enhance.ts";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const PAGE = `<main id="card"><form method="post" action="/sign-in">
<input name="action" value="trap"><input name="email" value="a@people.test">
<div class="cf-turnstile" data-sitekey="site"></div><button type="submit">Go</button>
</form></main>`;

GlobalRegistrator.register({ url: "https://auth.test/sign-in" });
enhance();

const network = spyOn(globalThis, "fetch");
const nativeSubmit = spyOn(HTMLFormElement.prototype, "submit");

// Submits the form and lets the answer arrive.
async function submit(): Promise<void> {
	const event = new Event("submit", { bubbles: true, cancelable: true });
	document.querySelector("form")?.dispatchEvent(event);
	await Bun.sleep(1);
}

beforeEach(() => {
	document.body.innerHTML = PAGE;
	network.mockReset();
	nativeSubmit.mockReset();
});
afterAll(async () => GlobalRegistrator.unregister());

test("swaps in the answer, posting to the form's own address", async () => {
	network.mockResolvedValue(new Response(`<main id="card">Enter your code</main>`));
	await submit();
	const [call] = network.mock.calls;
	expect(call?.[0]).toBe("/sign-in");
	expect(call?.[1]?.headers).toEqual({ "X-Partial": "1" });
	expect(document.body.textContent).toBe("Enter your code");
});

test("goes where the answer says", async () => {
	const headers = { "X-Auth-Redirect": "https://auth.test/sign-in#done" };
	network.mockResolvedValue(new Response("", { headers }));
	await submit();
	expect(location.hash).toBe("#done");
});

test("falls back to an ordinary submission when the request fails", async () => {
	network.mockRejectedValue(new TypeError("offline"));
	await submit();
	expect(nativeSubmit).toHaveBeenCalledTimes(1);
	expect(document.querySelector("button")?.disabled).toBeFalse();
});

test("leaves no button disabled for somebody who comes back", async () => {
	network.mockResolvedValue(new Response("", { headers: { "X-Auth-Redirect": "#away" } }));
	await submit();
	expect(document.querySelector("button")?.disabled).toBeTrue();
	globalThis.dispatchEvent(new Event("pageshow"));
	expect(document.querySelector("button")?.disabled).toBeFalse();
});

test("draws each Turnstile widget once", () => {
	const drawn: string[] = [];
	globalThis.turnstile = {
		render: (_element, options): void => {
			drawn.push(options.sitekey);
		},
	};
	globalThis.authTurnstileReady?.();
	globalThis.authTurnstileReady?.();
	expect(drawn).toEqual(["site"]);
});
