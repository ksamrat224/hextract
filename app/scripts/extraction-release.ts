import type { CompetitionSnapshot } from "../src/lib/extraction-chain";
export type ExtractionReleaseStage = "er" | "settled";
export function extractionReleaseStage(args: string[]): ExtractionReleaseStage {
  const flags = args.filter((value) => value.startsWith("--stage="));
  if (
    flags.length !== 1 ||
    !["--stage=er", "--stage=settled"].includes(flags[0])
  )
    throw new Error(
      "Specify exactly one --stage=er or --stage=settled; they prove different lifecycle states"
    );
  return flags[0].slice(8) as ExtractionReleaseStage;
}
export function assertExtractionStage(
  stage: ExtractionReleaseStage,
  snapshot: CompetitionSnapshot
) {
  if (snapshot.state.rules !== 1)
    throw new Error("Expected extraction competition rules 1");
  if (stage === "er") {
    if (
      !snapshot.delegated ||
      !snapshot.endpoint ||
      snapshot.phase === "prepared" ||
      snapshot.state.nonce.isZero() ||
      snapshot.receipt
    )
      throw new Error(
        "ER check needs an observed gameplay update on a delegated run, not a prepared or settled account"
      );
  } else if (
    snapshot.delegated ||
    !snapshot.receipt ||
    !["extracted", "dead", "timedOut"].includes(snapshot.phase)
  )
    throw new Error(
      "Receipt check needs a terminal base-settled run, not pending ER state"
    );
}
