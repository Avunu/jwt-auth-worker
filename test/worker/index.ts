import type { AuthWorkerEnv } from "#src/index.ts";
import { createAuthWorker } from "#src/index.ts";
import { env } from "cloudflare:workers";
import { z } from "zod";

const tenantSchema = z.looseObject({
	clientId: z.string(),
	displayName: z.string(),
	redirectUris: z.array(z.string()),
});
const tenantsSchema = z.array(tenantSchema);

const { TENANTS } = z.object({ TENANTS: z.string() }).parse(env);

/** A deployment for the tests. It takes its tenants from a variable, so each test can choose them. */
const worker: ExportedHandler<AuthWorkerEnv> = createAuthWorker({
	tenants: tenantsSchema.parse(JSON.parse(TENANTS)),
});

export { LoginGuard } from "#src/index.ts";
export default worker;
