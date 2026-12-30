/** HTTP statuses this worker answers with. */
const STATUS = {
	badGateway: 502,
	badRequest: 400,
	forbidden: 403,
	found: 302,
	gone: 410,
	noContent: 204,
	notFound: 404,
	ok: 200,
	serverError: 500,
	tooManyRequests: 429,
	unauthorized: 401,
} as const;

export { STATUS };
