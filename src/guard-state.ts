import { MS_PER_MINUTE } from "./time.ts";

/** Wrong codes accepted per emailed code. */
const ATTEMPTS_PER_CHALLENGE = 5;

/** Wrong codes forgiven before the first lockout, so mistyping two whole codes never meets it. */
const FREE_FAILURES = 10;

const FIRST_LOCKOUT_MINUTES = 1;
const SECOND_LOCKOUT_MINUTES = 5;
const THIRD_LOCKOUT_MINUTES = 30;
const LONGEST_LOCKOUT_MINUTES = 60;

const LOCKOUT_MINUTES: readonly number[] = [
	FIRST_LOCKOUT_MINUTES,
	SECOND_LOCKOUT_MINUTES,
	THIRD_LOCKOUT_MINUTES,
];

/** A run of failures is forgotten after this long without one, counted from the end of a lockout. */
const QUIET_MS = LONGEST_LOCKOUT_MINUTES * MS_PER_MINUTE;

/** What the guard remembers about one email address. */
interface GuardState {
	/** Guesses made at the current code. */
	readonly attempts: number;
	/** Identifies the page the current code was sent for. Empty when there is none. */
	readonly challenge: string;
	/** Wrong codes in the current run, across every code. */
	readonly failures: number;
	readonly lastFailureAt: number;
	readonly lockedUntil: number;
	readonly lockouts: number;
}

/** Whether a code may be emailed. */
type OpenResult =
	| { readonly minutes: number; readonly outcome: "locked" }
	| { readonly outcome: "opened" };

/** Whether a PIN may be checked. `locksFor` is the lockout, in minutes, if it turns out wrong. */
type AttemptResult =
	| { readonly locksFor: number; readonly outcome: "allowed" }
	| { readonly outcome: "exhausted" }
	| { readonly outcome: "unknown" };

/** A result, and the state to remember with it. */
interface Transition<Result> {
	readonly result: Result;
	readonly state: GuardState;
}

/** An address nothing is known about. */
const EMPTY_STATE: GuardState = {
	attempts: 0,
	challenge: "",
	failures: 0,
	lastFailureAt: 0,
	lockedUntil: 0,
	lockouts: 0,
};

function minutesLeft(state: GuardState, now: number): number {
	return Math.max(0, Math.ceil((state.lockedUntil - now) / MS_PER_MINUTE));
}

/**
 * Adds a failure to the run, starting a new run after a quiet spell.
 *
 * @param state - What is known about the address.
 * @param now - The current time.
 * @returns The state with one more failure.
 */
function countFailure(state: GuardState, now: number): GuardState {
	const quietSince = Math.max(state.lastFailureAt, state.lockedUntil);
	const run = now - quietSince > QUIET_MS ? { failures: 0, lockouts: 0 } : state;
	const failures = run.failures + 1;
	if (failures <= FREE_FAILURES) {
		return { ...state, failures, lastFailureAt: now, lockouts: run.lockouts };
	}
	const minutes = LOCKOUT_MINUTES[run.lockouts] ?? LONGEST_LOCKOUT_MINUTES;
	return {
		...state,
		failures,
		lastFailureAt: now,
		lockedUntil: now + minutes * MS_PER_MINUTE,
		lockouts: run.lockouts + 1,
	};
}

/**
 * Registers a new code, replacing any earlier one, unless the address is locked.
 *
 * @param state - What is known about the address.
 * @param challenge - Identifies the page the code is sent for.
 * @param now - The current time.
 * @returns Whether to send the code.
 */
function openChallenge(state: GuardState, challenge: string, now: number): Transition<OpenResult> {
	const minutes = minutesLeft(state, now);
	return minutes > 0
		? { result: { minutes, outcome: "locked" }, state }
		: { result: { outcome: "opened" }, state: { ...state, attempts: 0, challenge } };
}

/**
 * Counts one guess as a failure before it is checked, so simultaneous guesses cannot outrun the
 * count. A right one clears the state afterwards.
 *
 * @param state - What is known about the address.
 * @param challenge - Identifies the page the guess was made on.
 * @param now - The current time.
 * @returns Whether to check the PIN.
 */
function countAttempt(
	state: GuardState,
	challenge: string,
	now: number,
): Transition<AttemptResult> {
	if (state.challenge === "" || state.challenge !== challenge) {
		return { result: { outcome: "unknown" }, state };
	}
	if (state.attempts >= ATTEMPTS_PER_CHALLENGE) {
		return { result: { outcome: "exhausted" }, state };
	}
	const attempted = { ...state, attempts: state.attempts + 1 };
	// Guesses made during a lockout do not lengthen it. Otherwise hammering a locked address would
	// Keep its owner out for ever longer.
	const next = minutesLeft(state, now) > 0 ? attempted : countFailure(attempted, now);
	return { result: { locksFor: minutesLeft(next, now), outcome: "allowed" }, state: next };
}

export type { AttemptResult, GuardState, OpenResult, Transition };

export { EMPTY_STATE, countAttempt, openChallenge };
