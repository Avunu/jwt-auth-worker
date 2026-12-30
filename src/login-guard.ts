import type { AttemptResult, GuardState, OpenResult, Transition } from "./guard-state.ts";
import { countAttempt, EMPTY_STATE, openChallenge } from "./guard-state.ts";
import type { AuthWorkerEnv } from "./env.ts";
import { DAY_MS } from "./time.ts";
import { DurableObject } from "cloudflare:workers";

const STATE_KEY = "guard";

/**
 * Caps PIN guesses for one email address, across every sign-in it opens.
 *
 * Better Auth caps guesses per code, which an attacker resets by asking for another one. This
 * object counts them against the address instead, and refuses to have further codes emailed once
 * the allowance is spent. That refusal is the real ceiling on guessing a six-digit PIN.
 *
 * It also ties each code to the page that asked for it. Better Auth keys a code on the address
 * alone, so without the challenge id any script could use up somebody's attempts, or lock their
 * address, without ever solving Turnstile.
 */
class LoginGuard extends DurableObject<AuthWorkerEnv> {
	/**
	 * Registers a new code, unless the address is locked.
	 *
	 * @param challenge - Identifies the page the code is sent for.
	 * @returns Whether to send the code.
	 */
	public async open(challenge: string): Promise<OpenResult> {
		return this.#apply((state, now) => openChallenge(state, challenge, now));
	}

	/**
	 * Counts one guess before it is checked. Call {@link LoginGuard.succeed} if it was right.
	 *
	 * @param challenge - Identifies the page the guess was made on.
	 * @returns Whether to check the PIN.
	 */
	public async attempt(challenge: string): Promise<AttemptResult> {
		return this.#apply((state, now) => countAttempt(state, challenge, now));
	}

	/** Forgets everything: the person proved the address is theirs. */
	public async succeed(): Promise<void> {
		await this.ctx.storage.deleteAll();
	}

	/** Drops the state of an address that has gone quiet. */
	public override async alarm(): Promise<void> {
		await this.ctx.storage.deleteAll();
	}

	/**
	 * Reads, decides and writes without waiting in between, so no other call can interleave.
	 *
	 * @param decide - Works out the result and the next state.
	 * @returns What was decided.
	 */
	async #apply<Result>(
		decide: (state: GuardState, now: number) => Transition<Result>,
	): Promise<Result> {
		const now = Date.now();
		const stored = this.ctx.storage.kv.get<GuardState>(STATE_KEY);
		const { result, state } = decide(stored ?? EMPTY_STATE, now);
		this.ctx.storage.kv.put(STATE_KEY, state);
		// Everything is dropped a day after the last activity.
		await this.ctx.storage.setAlarm(now + DAY_MS);
		return result;
	}
}

export { LoginGuard };
