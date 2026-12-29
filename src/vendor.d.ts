/**
 * Better Auth's declarations mention these runtime modules. Naming the few types they use here
 * keeps `skipLibCheck` off without pulling in Node's or Bun's globals, which clash with Workers'.
 */
declare module "bun:sqlite" {
	export class Database {
		readonly #bunSqlite: never;
	}
}

declare module "node:sqlite" {
	export class DatabaseSync {
		readonly #nodeSqlite: never;
	}
}

declare module "node:async_hooks" {
	export class AsyncLocalStorage<Store> {
		public getStore(): Store | undefined;
		public run<Result>(store: Store, callback: () => Result): Result;
	}
}
