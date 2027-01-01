import { callbackPath, providerPath } from "./paths.ts";
import type { Handler } from "./routes.ts";
import { PROVIDER_NAMES } from "./providers.ts";
import type { ProviderName } from "./providers.ts";
import { returnFromProvider } from "./provider-return.ts";
import type { Runtime } from "./runtime.ts";
import { startAtProvider } from "./provider-start.ts";
import { STATUS } from "./status.ts";

/** Answers a route of one provider. */
type ProviderHandler = (
	provider: ProviderName,
	request: Request,
	runtime: Runtime,
) => Promise<Response>;

function routeFor(provider: ProviderName, handle: ProviderHandler): Handler {
	return async (request, runtime) =>
		runtime.settings.providers[provider] === undefined
			? new Response("Not found", { status: STATUS.notFound })
			: handle(provider, request, runtime);
}

/** The routes of every provider. They exist only where a deployment has credentials for it. */
const PROVIDER_ROUTES: ReadonlyMap<string, Handler> = new Map(
	PROVIDER_NAMES.flatMap((provider): [string, Handler][] => [
		[`GET ${callbackPath(provider)}`, routeFor(provider, returnFromProvider)],
		[`POST ${providerPath(provider)}`, routeFor(provider, startAtProvider)],
	]),
);

export { PROVIDER_ROUTES };
