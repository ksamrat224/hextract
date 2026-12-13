/** Proposed V2 demo-credit economy; no client balance is authoritative. */
export const STAKED_EXTRACTION_RULES = 2;
export const MAX_BANKED_GOLD = 390;

export function extractionReturn(stakeCents: number, bankedGold: number, extracted: boolean): number {
  if (!Number.isSafeInteger(stakeCents) || stakeCents < 100 || stakeCents > 10_000)
    throw new Error("Stake must be $1–$100 in demo credits");
  if (!Number.isInteger(bankedGold) || bankedGold < 0 || bankedGold > MAX_BANKED_GOLD)
    throw new Error("Invalid banked demo gold");
  const [numerator, denominator] = !extracted || bankedGold === 0
    ? [0, 1]
    : bankedGold < 50 ? [1, 4]
    : bankedGold < 120 ? [1, 2]
    : bankedGold < 200 ? [3, 4]
    : bankedGold < 300 ? [1, 1]
    : bankedGold < 350 ? [5, 4]
    : [3, 2];
  return Math.floor(stakeCents * numerator / denominator);
}

export function extractionReserve(stakeCents: number): number {
  return extractionReturn(stakeCents, MAX_BANKED_GOLD, true);
}
