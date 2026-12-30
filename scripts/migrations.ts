import path from "node:path";

const MIGRATIONS: string = path.join(import.meta.dir, "../migrations");

/**
 * Reads the committed migrations.
 *
 * @returns Their SQL, in the order they apply.
 */
async function readMigrations(): Promise<string[]> {
	const names = await Array.fromAsync(new Bun.Glob("*.sql").scan(MIGRATIONS));
	return Promise.all(
		names.toSorted().map(async (name) => Bun.file(path.join(MIGRATIONS, name)).text()),
	);
}

export { MIGRATIONS, readMigrations };
