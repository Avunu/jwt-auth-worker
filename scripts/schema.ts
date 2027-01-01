import { authOptions, authPlugins } from "#src/auth-options.ts";
import { MIGRATIONS, readMigrations } from "./migrations.ts";
import type { AuthOptionsInput } from "#src/auth-options.ts";
import { betterAuth } from "better-auth";
import { Database } from "bun:sqlite";
import { getMigrations } from "better-auth/db/migration";
import { parseTenants } from "#src/tenant.ts";
import path from "node:path";

/**
 * Keeps `migrations/` in step with the tables Better Auth needs.
 *
 * It applies the existing migrations to an empty database and asks Better Auth what is missing.
 * With `--check` any difference is an error. Otherwise the difference becomes the next migration.
 */

const NUMBER_WIDTH = 4;

const migrations = await readMigrations();
const database = new Database(":memory:");
for (const sql of migrations) {
	database.run(sql);
}

const input: AuthOptionsInput = {
	database,
	ensureClientRow: async (clientId) => {
		await Promise.resolve();
		throw new Error(`${clientId} was looked up while reading the schema.`);
	},
	settings: {
		fromEmail: "login@example.com",
		issuer: "https://auth.example.com",
		providers: {},
		secret: crypto.randomUUID() + crypto.randomUUID(),
		sessionAbsoluteSeconds: 1,
		sessionIdleSeconds: 1,
		turnstileSecretKey: "unused",
		turnstileSiteKey: "unused",
	},
	tenants: parseTenants([
		{ clientId: "schema", displayName: "Schema", redirectUris: ["https://example.com/"] },
	]),
	waitUntil: (promise) => {
		void promise;
	},
};
const { options } = betterAuth({ ...authOptions(input), plugins: authPlugins(input) });
const { compileMigrations, toBeAdded, toBeCreated } = await getMigrations(options);

if (toBeAdded.length + toBeCreated.length > 0) {
	if (Bun.argv.includes("--check")) {
		throw new Error("migrations/ is out of date. Run `bun run schema` and commit the result.");
	}
	const number = String(migrations.length + 1).padStart(NUMBER_WIDTH, "0");
	const sql = await compileMigrations();
	await Bun.write(path.join(MIGRATIONS, `${number}_better_auth.sql`), `${sql.trim()}\n`);
}
