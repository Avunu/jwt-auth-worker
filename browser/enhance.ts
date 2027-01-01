/**
 * Submits the sign-in forms with `fetch` and swaps in the answer. It only adds to forms that work
 * without it: if anything here fails, the browser submits the form itself.
 */

/** The parts of Cloudflare's Turnstile script this uses. */
interface Turnstile {
	readonly render: (element: HTMLElement, options: { readonly sitekey: string }) => void;
}

declare global {
	/** Called by the Turnstile script once it has loaded. */
	var authTurnstileReady: (() => void) | undefined;
	/** Set by the Turnstile script. */
	var turnstile: Turnstile | undefined;
}

function renderWidgets(): void {
	for (const element of document.querySelectorAll<HTMLElement>(
		".cf-turnstile:not([data-rendered])",
	)) {
		const { sitekey } = element.dataset;
		if (globalThis.turnstile !== undefined && sitekey !== undefined) {
			element.dataset["rendered"] = "1";
			globalThis.turnstile.render(element, { sitekey });
		}
	}
}

async function submit(form: HTMLFormElement, card: Element): Promise<void> {
	// `form.action` would be a form field if one were ever named "action", so read the attribute.
	const response = await fetch(form.getAttribute("action") ?? "", {
		body: new FormData(form),
		headers: { "X-Partial": "1" },
		method: "POST",
	});
	const next = response.headers.get("X-Auth-Redirect");
	if (next === null) {
		card.outerHTML = await response.text();
		renderWidgets();
	} else {
		globalThis.location.assign(next);
	}
}

async function submitOrFallBack(form: HTMLFormElement, card: Element): Promise<void> {
	const button = form.querySelector("button");
	button?.setAttribute("disabled", "");
	try {
		await submit(form, card);
	} catch {
		button?.removeAttribute("disabled");
		HTMLFormElement.prototype.submit.call(form);
	}
}

/** Takes over the forms on this page and draws its Turnstile widgets. */
function enhance(): void {
	globalThis.authTurnstileReady = renderWidgets;
	// Coming back from a provider with the back button restores the page with its button disabled.
	globalThis.addEventListener("pageshow", () => {
		for (const button of document.querySelectorAll("button")) {
			button.removeAttribute("disabled");
		}
	});
	document.addEventListener("submit", (event) => {
		const card = document.querySelector("#card");
		const form = event.target;
		if (!(form instanceof HTMLFormElement) || card === null) {
			return;
		}
		event.preventDefault();
		void submitOrFallBack(form, card);
	});
}

export { enhance };
