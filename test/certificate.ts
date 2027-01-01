import { $ } from "bun";

/**
 * Makes a throwaway private key and certificate, the way the README says to.
 *
 * @returns Both in PEM.
 */
async function makeCertificate(): Promise<string> {
	return $`openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=test -keyout - -out -`
		.quiet()
		.text();
}

export { makeCertificate };
