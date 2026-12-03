import { PublicKey } from "@solana/web3.js";
import type { CompetitionSnapshot } from "./extraction-chain";

export type ExtractionStage = "registration" | "preparation" | "delegation" | "authorization" | "gameplay" | "recovery" | "commit" | "commitPending" | "receipt" | "confirmed";
export function extractionStage(input: {
  registered: boolean;
  snapshot: CompetitionSnapshot | null;
  canSign: boolean;
  uncertain: boolean;
  commitPending: boolean;
}): ExtractionStage {
  if (input.uncertain) return "recovery";
  const s = input.snapshot;
  if (s?.receipt) return "confirmed";
  // The ER may stop serving the account before base ownership is restored.
  // Keep the signed commit in recovery instead of offering a new entry.
  if (!s && input.commitPending) return "commitPending";
  if (!s) return input.registered ? "preparation" : "registration";
  if (["extracted", "dead", "timedOut"].includes(s.phase))
    return !s.delegated ? "receipt" : input.commitPending ? "commitPending" : "commit";
  if (!s.delegated) return "delegation";
  if (!input.canSign) return "authorization";
  return "gameplay";
}
export function extractionStorageKey(event: PublicKey, wallet: PublicKey, kind: "session" | "commit", program: PublicKey) {
  return `hextract:competition:v1:devnet:${program}:${event}:${wallet}:${kind}`;
}
export function assertExtractionSchedule(startsAt: number, endsAt: number, chainTime: number, starting = false) {
  if (![startsAt, endsAt, chainTime].every(Number.isSafeInteger) || endsAt - startsAt < 180 || endsAt - startsAt > 604800)
    throw new Error("Invalid competition schedule");
  if (chainTime > endsAt - 180) throw new Error("This event no longer has time for a new run. Recover an existing entry.");
  if (starting && chainTime < startsAt) throw new Error("The event has not started yet.");
}
