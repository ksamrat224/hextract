import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { assertExtractionSchedule, extractionStage, extractionStorageKey } from "../src/lib/extraction-recovery";
import { argumentsFor, assertWithinBudget, MAX_SPEND, ReleaseJournal } from "../scripts/extraction-live-support";
import type { CompetitionSnapshot } from "../src/lib/extraction-chain";
const snapshot = (phase: string, delegated: boolean, receipt = false) => ({ phase, delegated, receipt: receipt ? {} : null, state: { nonce: new BN(2) } }) as CompetitionSnapshot;
test("recovery stage keeps accepted commits separate from receipts and gameplay", () => {
  const base = { registered: true, canSign: true, uncertain: false, commitPending: false };
  expect(extractionStage({ ...base, snapshot: null })).toBe("preparation");
  expect(extractionStage({ ...base, snapshot: null, registered: false, commitPending: true })).toBe("commitPending");
  expect(extractionStage({ ...base, snapshot: snapshot("prepared", false) })).toBe("delegation");
  expect(extractionStage({ ...base, snapshot: snapshot("active", true), canSign: false })).toBe("authorization");
  expect(extractionStage({ ...base, snapshot: snapshot("extracted", true), commitPending: true })).toBe("commitPending");
  expect(extractionStage({ ...base, snapshot: snapshot("dead", false) })).toBe("receipt");
  expect(extractionStage({ ...base, snapshot: snapshot("timedOut", false, true) })).toBe("confirmed");
  expect(extractionStage({ ...base, snapshot: snapshot("active", true), uncertain: true })).toBe("recovery");
});
test("event schedules prevent consumed entries after the latest possible start", () => {
  expect(() => assertExtractionSchedule(1000, 2000, 1820)).not.toThrow();
  expect(() => assertExtractionSchedule(1000, 2000, 1821)).toThrow("no longer");
  expect(() => assertExtractionSchedule(1000, 2000, 999, true)).toThrow("not started");
  expect(() => assertExtractionSchedule(1000, 1001, 1000)).toThrow("Invalid");
});
test("release budget includes reserved uncertain transactions and cannot be exceeded", () => {
  expect(() => assertWithinBudget(MAX_SPEND - 5000, 5000)).not.toThrow();
  expect(() => assertWithinBudget(MAX_SPEND - 5000, 5001)).toThrow("budget");
  expect(() => assertWithinBudget(0, -1)).toThrow();
});
test("CLI requires explicit identities and rejects ambiguous duplicate options", () => {
  expect(() => argumentsFor(["--event=a", "--event=b"])).toThrow("duplicate");
  expect(() => argumentsFor([]).get("event")).toThrow("Supply");
  expect(argumentsFor(["--scenario=recover"]).get("scenario")).toBe("recover");
});
test("public recovery keys isolate wallet, event and program", () => {
  const a = PublicKey.unique(), b = PublicKey.unique(), c = PublicKey.unique();
  const key = extractionStorageKey(a, b, "session", c);
  expect(key).not.toBe(extractionStorageKey(a, c, "session", c));
  expect(key).not.toBe(extractionStorageKey(b, b, "session", c));
  expect(key).not.toBe(extractionStorageKey(a, b, "commit", c));
});

test("release evidence allows only one live writer and releases the lock", () => {
  const directory = mkdtempSync(join(tmpdir(), "extraction-release-"));
  try {
    const first = new ReleaseJournal(directory), second = new ReleaseJournal(directory);
    const release = first.acquire();
    try { expect(() => second.acquire()).toThrow("locked"); } finally { release(); }
    const releaseAgain = second.acquire(); releaseAgain();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
