import { extractionReturn } from "./staked-extraction-economy";
import { restoreExtraction, type ExtractionRun } from "./extraction-rules";

export const EXTRACTION_V2_STORAGE = "hextract:extraction-practice-v2:1";
export type PracticeV2Book = { version: 1; balanceCents: number; run: ExtractionRun | null; settledIds: string[] };
export const initialPracticeV2 = (): PracticeV2Book => ({ version: 1, balanceCents: 10_000, run: null, settledIds: [] });

export function decodePracticeV2(raw: string | null, now: number): PracticeV2Book {
  if (!raw) return initialPracticeV2();
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !Number.isSafeInteger(value.balanceCents) || value.balanceCents < 0 || value.balanceCents > 1_000_000 || !Array.isArray(value.settledIds) || value.settledIds.some((id: unknown) => typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id))) return initialPracticeV2();
    const run = value.run ? restoreExtraction(JSON.stringify(value.run), now) : null;
    if (value.run && (!run || run.version !== 5)) return initialPracticeV2();
    return { version: 1, balanceCents: value.balanceCents, run, settledIds: value.settledIds.slice(-500) };
  } catch { return initialPracticeV2(); }
}
export function startPracticeV2(book: PracticeV2Book, run: ExtractionRun): PracticeV2Book {
  const stake = run.stakeCents;
  if (run.version !== 5 || run.status !== "active" || !stake || book.run?.status === "active" || stake > book.balanceCents) throw new Error("Choose a stake within your available simulated credits.");
  return { ...book, balanceCents: book.balanceCents - stake, run };
}
export function updatePracticeV2(book: PracticeV2Book, run: ExtractionRun): PracticeV2Book {
  if (run.version !== 5 || !run.runId) throw new Error("Wrong practice rules version");
  if (book.run?.runId && book.run.runId !== run.runId) throw new Error("Wrong active run");
  if (run.status === "active" || book.settledIds.includes(run.runId)) return { ...book, run };
  const payout = extractionReturn(run.stakeCents!, run.banked, run.status === "extracted");
  return { ...book, run, balanceCents: book.balanceCents + payout, settledIds: [...book.settledIds, run.runId].slice(-500) };
}
