import { z } from "zod";

const MAX_EMAIL_LENGTH = 254;

/** An email address, in the one spelling everything else uses. */
const emailSchema: z.ZodType<string> = z
	.string()
	.trim()
	.toLowerCase()
	.pipe(z.email().max(MAX_EMAIL_LENGTH));

export { emailSchema };
