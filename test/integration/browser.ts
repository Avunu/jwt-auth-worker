import { ALPHA_CALLBACK, CODE_CHALLENGE, CODE_VERIFIER, ISSUER } from "./fleet.ts";
import type { Provider } from "./provider.ts";

// Values of a page's hidden fields, by name.
function hiddenFields(html: string): Page["fields"] {
	const fields = new Map<string, string>();
	new HTMLRewriter()
		.on("input[type=hidden]", {
			element: (input) => {
				const value = input.getAttribute("value") ?? "";
				fields.set(input.getAttribute("name") ?? "", value.replaceAll("&amp;", "&"));
			},
		})
		.transform(html);
	return Object.fromEntries(fields);
}

/** Where a page came from and what it says. */
interface Page {
	readonly fields: Readonly<Record<string, string>>;
	readonly headers: Headers;
	readonly html: string;
	/** Where the browser was sent, if away from the provider. */
	readonly leftFor: URL | undefined;
	readonly path: string;
	readonly status: number;
}

// Where a response sends the browser, by redirect or through the page script.
function destination(response: Response): URL | undefined {
	const location = response.headers.get("Location") ?? response.headers.get("X-Auth-Redirect");
	return location === null ? undefined : new URL(location, ISSUER);
}

/** A browser with a cookie jar that follows redirects for as long as they stay at the provider. */
class Browser {
	readonly #cookies = new Map<string, string>();
	/** The provider this browser talks to. */
	public readonly provider: Provider;

	public constructor(provider: Provider) {
		this.provider = provider;
	}

	public get cookie(): string {
		return [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; ");
	}

	public set cookie(header: string) {
		this.#cookies.clear();
		for (const pair of header.split("; ").filter((part) => part !== "")) {
			const separator = pair.indexOf("=");
			this.#cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
		}
	}

	public async open(target: string, init: RequestInit = {}): Promise<Page> {
		const headers = new Headers(init.headers);
		headers.set("Cookie", this.cookie);
		headers.set("Sec-Fetch-Mode", headers.get("Sec-Fetch-Mode") ?? "navigate");
		const response = await this.provider.fetch(target, { ...init, headers });
		this.#keep(response.headers.getSetCookie());
		const next = destination(response);
		if (next?.origin === ISSUER) {
			return this.open(`${next.pathname}${next.search}`);
		}
		const html = await response.text();
		return {
			fields: hiddenFields(html),
			headers: response.headers,
			html,
			leftFor: next,
			path: new URL(target, ISSUER).pathname,
			status: response.status,
		};
	}

	// Fills in and submits the form on a page.
	public async submit(
		page: Page,
		values: Readonly<Record<string, string>> = {},
		headers: Readonly<Record<string, string>> = {},
	): Promise<Page> {
		return this.open(page.path, {
			body: new URLSearchParams({ ...page.fields, ...values }),
			headers: { "Sec-Fetch-Site": "same-origin", ...headers },
			method: "POST",
		});
	}

	// Starts a sign-in the way the WordPress plugin does.
	public async authorize(params: Readonly<Record<string, string>> = {}): Promise<Page> {
		return this.open(authorizePath(params));
	}

	// Asks for a code and returns the page to enter it on, with the code.
	public async requestPin(
		email: string,
		params: Readonly<Record<string, string>> = {},
		start: string = authorizePath(params),
	): Promise<{ readonly link: string; readonly page: Page; readonly pin: string }> {
		const form = await this.open(start);
		const page = await this.submit(form, { "cf-turnstile-response": "token", email });
		const sent = this.provider.emails.findLast((message) => message.to === email);
		const text = sent?.text ?? "";
		const link = /https:\S+/u.exec(text)?.[0] ?? `${ISSUER}/no-link-was-sent`;
		return { link: link.slice(ISSUER.length), page, pin: /\d{6}/u.exec(text)?.[0] ?? "" };
	}

	#keep(lines: readonly string[]): void {
		for (const line of lines) {
			const [pair = ""] = line.split(";");
			const separator = pair.indexOf("=");
			if (/max-age=0/iu.test(line)) {
				this.#cookies.delete(pair.slice(0, separator));
			} else {
				this.#cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
			}
		}
	}

	// Signs in with an emailed code.
	public async signIn(
		email: string,
		params: Readonly<Record<string, string>> = {},
		start: string = authorizePath(params),
	): Promise<Page> {
		const { page, pin } = await this.requestPin(email, params, start);
		return this.submit(page, { pin });
	}
}

// Address a site sends people to, by default the way Alpha does. Empty parameters are left out.
function authorizePath(params: Readonly<Record<string, string>> = {}): string {
	const query = new URLSearchParams(
		Object.entries({
			client_id: "alpha",
			code_challenge: CODE_CHALLENGE,
			code_challenge_method: "S256",
			redirect_uri: ALPHA_CALLBACK,
			response_type: "code",
			scope: "openid email profile",
			state: "site-state",
			...params,
		}).filter(([, value]) => value !== ""),
	);
	return `/oauth2/authorize?${query.toString()}`;
}

// What the WordPress plugin sends to redeem a code.
function redemption(page: Page, params: Readonly<Record<string, string>> = {}): RequestInit {
	return {
		body: new URLSearchParams({
			client_id: "alpha",
			code: page.leftFor?.searchParams.get("code") ?? "",
			code_verifier: CODE_VERIFIER,
			grant_type: "authorization_code",
			redirect_uri: ALPHA_CALLBACK,
			...params,
		}),
		method: "POST",
	};
}

// Redeems a code the way the WordPress plugin does.
async function redeem(
	provider: Provider,
	page: Page,
	params: Readonly<Record<string, string>> = {},
): Promise<Response> {
	return provider.fetch("/oauth2/token", redemption(page, params));
}

export type { Page };

export { Browser, authorizePath, redeem, redemption };
