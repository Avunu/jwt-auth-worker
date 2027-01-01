import { answerAsProvider, SOCIAL_CREDENTIALS } from "./social.ts";
// oxlint-disable-next-line deslop/no-renamed-imports -- its own name would shadow the global Response, which this file also uses.
import { convertV4MiniflareOptions, Miniflare, Response as WorkerResponse } from "miniflare";
import { ISSUER, TENANTS } from "./fleet.ts";
import { bundleWorker } from "#scripts/bundle.ts";
import path from "node:path";
import { readMigrations } from "#scripts/migrations.ts";
import type { V4MiniflareOptions } from "miniflare";
import { z } from "zod";

const COMPATIBILITY = {
	compatibilityDate: "2026-07-10",
	compatibilityFlags: ["nodejs_compat"],
};

// Stands in for the Email Sending binding and hands every message to the test.
const MAILBOX_SOURCE = `
	import { WorkerEntrypoint } from "cloudflare:workers";
	class Mailbox extends WorkerEntrypoint {
		async send(message) {
			await fetch("https://mailbox.test/", { body: JSON.stringify(message), method: "POST" });
		}
	}
	export { Mailbox };
	export default {};
`;

const PLENTY = 1000;

/** An email the provider sent. */
interface SentEmail {
	readonly from: { readonly email: string; readonly name: string };
	readonly replyTo?: string | undefined;
	readonly text: string;
	readonly to: string;
}

const emailSchema: z.ZodType<SentEmail> = z.object({
	from: z.object({ email: z.string(), name: z.string() }),
	replyTo: z.string().optional(),
	text: z.string(),
	to: z.string(),
});

type Database = Awaited<ReturnType<Miniflare["getD1Database"]>>;

/** The provider, running in the real Workers runtime. */
interface Provider {
	readonly database: () => Promise<Database>;
	readonly dispose: () => Promise<void>;
	readonly emails: readonly SentEmail[];
	/** Sends a request to a path of the issuer, never following redirects. */
	readonly fetch: (target: string, init?: RequestInit) => Promise<Response>;
}

/** What a test may change about the deployment. */
interface ProviderOptions {
	/** Certificate to sign in at Microsoft with, instead of a secret. */
	readonly certificate?: string;
	/** Requests per minute per address and per IP. High by default, so tests don't meet it. */
	readonly limit?: number;
	/** Give the deployment credentials for every outside provider. */
	readonly social?: boolean;
	readonly tenants?: typeof TENANTS;
	/** Answer of the stubbed Turnstile. */
	readonly turnstile?: boolean;
}

type Workers = Extract<V4MiniflareOptions, { workers: unknown }>["workers"];

function mailbox(receive: (email: SentEmail) => void): Workers[number] {
	return {
		...COMPATIBILITY,
		modules: [{ contents: MAILBOX_SOURCE, path: "mailbox.js", type: "ESModule" }],
		name: "mailbox",
		outboundService: async (request): Promise<WorkerResponse> => {
			receive(emailSchema.parse(await request.json()));
			return new WorkerResponse();
		},
	};
}

async function deployment(options: ProviderOptions): Promise<Workers[number]> {
	const {
		certificate,
		limit = PLENTY,
		social = false,
		tenants = TENANTS,
		turnstile = true,
	} = options;
	const entrypoint = path.join(import.meta.dir, "../worker/index.ts");
	const contents = await bundleWorker({ entrypoint, externalPackages: false });
	const simple = { limit, period: 60 as const };
	return {
		...COMPATIBILITY,
		bindings: {
			AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
			...(social ? SOCIAL_CREDENTIALS : undefined),
			...(certificate !== undefined && { MICROSOFT_CERTIFICATE: certificate }),
			FROM_EMAIL: "login@auth.test",
			ISSUER,
			TENANTS: JSON.stringify(tenants),
			TURNSTILE_SECRET_KEY: "turnstile-secret",
			TURNSTILE_SITE_KEY: "turnstile-site",
		},
		d1Databases: ["DB"],
		durableObjects: { LOGIN_GUARD: { className: "LoginGuard", useSQLite: true } },
		modules: [{ contents, path: "index.js", type: "ESModule" }],
		name: "provider",
		outboundService: async (request) =>
			new URL(request.url).hostname === "challenges.cloudflare.com"
				? WorkerResponse.json({ success: turnstile })
				: answerAsProvider(request.url, request),
		ratelimits: {
			RL_EMAIL: { namespace_id: "1", simple },
			RL_IP: { namespace_id: "2", simple },
		},
		serviceBindings: { EMAIL: { entrypoint: "Mailbox", name: "mailbox" } },
	};
}

// Applies the committed migrations, as `wrangler d1 migrations apply` would.
async function migrate(database: Database): Promise<void> {
	const migrations = await readMigrations();
	const statements = migrations
		.flatMap((sql) => sql.split(";"))
		.filter((statement) => statement.trim() !== "");
	await database.batch(statements.map((statement) => database.prepare(statement)));
}

/**
 * Starts the provider the way a deployment would: bundled, migrated and behind its own tenants.
 *
 * Bun's `fetch` ignores the dispatcher Miniflare's own `dispatchFetch` relies on, so requests go to
 * its port instead, and `upstream` gives them the issuer's address.
 *
 * @param options - What differs from an ordinary deployment.
 * @returns The running provider.
 */
async function startProvider(options: ProviderOptions = {}): Promise<Provider> {
	const emails: SentEmail[] = [];
	const workers = [
		await deployment(options),
		mailbox((email) => {
			emails.push(email);
		}),
	];
	const server = new Miniflare(convertV4MiniflareOptions({ upstream: ISSUER, workers }));
	const { origin } = await server.ready;
	const database = async (): Promise<Database> => server.getD1Database("DB", "provider");
	await migrate(await database());
	return {
		database,
		dispose: async () => server.dispose(),
		emails,
		// Never reuses a connection: on a slow machine the server may just be closing an idle one.
		fetch: async (target, init) =>
			fetch(`${origin}${target}`, { keepalive: false, redirect: "manual", ...init }),
	};
}

export type { Provider };

export { startProvider };
