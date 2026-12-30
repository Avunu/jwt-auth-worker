import type { AttemptResult, GuardState } from "#src/guard-state.ts";
import { countAttempt, EMPTY_STATE, openChallenge } from "#src/guard-state.ts";
import { expect, test } from "bun:test";

const MINUTE = 60_000;
const START = 1_000_000_000;

interface Spent {
	readonly last: AttemptResult;
	readonly state: GuardState;
}

interface Failed {
	readonly locksFor: number;
	readonly state: GuardState;
}

// Opens a code and spends every guess on it, returning the last answer.
function spendCode(state: GuardState, now: number): Spent {
	let current = openChallenge(state, "code", now).state;
	let last: AttemptResult = { outcome: "unknown" };
	for (let round = 0; round < 5; round += 1) {
		const next = countAttempt(current, "code", now);
		current = next.state;
		last = next.result;
	}
	return { last, state: current };
}

function fail(state: GuardState, now: number): Failed {
	const opened = openChallenge(state, "code", now);
	expect(opened.result.outcome).toBe("opened");
	const { result, state: next } = countAttempt(opened.state, "code", now);
	return { locksFor: result.outcome === "allowed" ? result.locksFor : -1, state: next };
}

test("allows five guesses per code", () => {
	const spent = spendCode(EMPTY_STATE, START);
	expect(spent.last).toEqual({ locksFor: 0, outcome: "allowed" });
	expect(countAttempt(spent.state, "code", START).result.outcome).toBe("exhausted");
});

test("does not count a guess on an unknown page", () => {
	const { state } = openChallenge(EMPTY_STATE, "code", START);
	const guess = countAttempt(state, "another", START);
	expect(guess).toEqual({ result: { outcome: "unknown" }, state });
	expect(countAttempt(EMPTY_STATE, "", START).result.outcome).toBe("unknown");
});

test("locks from the eleventh failure on, each time for longer", () => {
	let { state } = spendCode(spendCode(EMPTY_STATE, START).state, START);
	let now = START;
	const lengths: number[] = [];
	for (let round = 0; round < 5; round += 1) {
		const failed = fail(state, now);
		lengths.push(failed.locksFor);
		expect(openChallenge(failed.state, "code", now).result.outcome).toBe("locked");
		({ state } = failed);
		now += failed.locksFor * MINUTE;
	}
	expect(lengths).toEqual([1, 5, 30, 60, 60]);
});

test("does not lengthen a lockout that is already running", () => {
	const full = spendCode(spendCode(EMPTY_STATE, START).state, START);
	const { state } = fail(full.state, START);
	const during = countAttempt(state, "code", START + 1);
	expect(during.state.lockedUntil).toBe(state.lockedUntil);
	expect(during.state.failures).toBe(state.failures);
});

test("forgets a run after a quiet hour", () => {
	const full = spendCode(spendCode(EMPTY_STATE, START).state, START);
	expect(fail(full.state, START + 59 * MINUTE).locksFor).toBe(1);
	expect(fail(full.state, START + 61 * MINUTE).locksFor).toBe(0);
});
