import {
	AUTHORIZE_PATH,
	CONTINUE_PATH,
	DISCOVERY_PATH,
	ERROR_PATH,
	JWKS_PATH,
	LINK_PATH,
	SIGN_IN_PATH,
	SIGN_OUT_PATH,
	TOKEN_PATH,
	USERINFO_PATH,
} from "./paths.ts";
import { handleContinueForm, handleContinuePage } from "./continue.ts";
import { handleSignInForm, handleSignInPage } from "./sign-in.ts";
import { discoveryDocument } from "./discovery.ts";
import { handleAuthorize } from "./authorize.ts";
import { handleSignOut } from "./sign-out.ts";
import { openLink } from "./open-link.ts";
import { respond } from "./pages.ts";
import type { Runtime } from "./runtime.ts";
import { unrecognised } from "./messages.ts";

/** Answers one route. */
type Handler = (request: Request, runtime: Runtime) => Promise<Response> | Response;

const showDiscovery: Handler = (_request, runtime) => discoveryDocument(runtime.settings.issuer);

const showError: Handler = async (request) => respond(request, unrecognised());

const toEngine: Handler = async (request, runtime) => runtime.engine.dispatch(request);

/**
 * Every route there is, by method and path. Better Auth has many more, for managing users and
 * clients among other things. None of them can be reached unless it is listed here.
 */
const ROUTES: ReadonlyMap<string, Handler> = new Map([
	[`GET ${AUTHORIZE_PATH}`, handleAuthorize],
	[`HEAD ${AUTHORIZE_PATH}`, handleAuthorize],
	[`GET ${CONTINUE_PATH}`, handleContinuePage],
	[`POST ${CONTINUE_PATH}`, handleContinueForm],
	[`GET ${DISCOVERY_PATH}`, showDiscovery],
	[`GET ${ERROR_PATH}`, showError],
	[`GET ${JWKS_PATH}`, toEngine],
	[`GET ${LINK_PATH}`, openLink],
	[`GET ${SIGN_IN_PATH}`, handleSignInPage],
	[`POST ${SIGN_IN_PATH}`, handleSignInForm],
	[`GET ${SIGN_OUT_PATH}`, handleSignOut],
	[`POST ${TOKEN_PATH}`, toEngine],
	[`GET ${USERINFO_PATH}`, toEngine],
]);

export type { Handler };

export { ROUTES };
