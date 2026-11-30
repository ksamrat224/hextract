/** Read-only release verification. This script never loads a private key or sends transactions. */
import { DELEGATION_PROGRAM_ID } from "@magicblock-labs/ephemeral-rollups-sdk";
import {
  extractionReleaseStage,
  assertExtractionStage,
} from "./extraction-release";
import { PublicKey } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { base, resolveEr, PROGRAM_ID } from "../src/lib/chain";
import {
  competitionEvent,
  readCompetition,
  readCompetitionScores,
} from "../src/lib/extraction-chain";
import { verifyRuntimeBinary } from "./hunt-release";
function argument(name: string) {
  const matches = process.argv
    .slice(2)
    .filter((arg) => arg.startsWith(`--${name}=`));
  if (matches.length !== 1)
    throw new Error(`Specify exactly one --${name}=...`);
  return matches[0].slice(name.length + 3);
}
async function main() {
  if (argument("expect-rules") !== "1")
    throw new Error("This verifier requires extraction competition rules 1");
  if (process.env.NEXT_PUBLIC_NETWORK !== "devnet")
    throw new Error("This verifier is devnet only");
  const stage = extractionReleaseStage(process.argv.slice(2));
  const eventAddress = new PublicKey(argument("event")),
    organizer = new PublicKey(argument("organizer")),
    player = new PublicKey(argument("player"));
  const wallet: AnchorWallet = {
    publicKey: player,
    signTransaction: async () => {
      throw new Error("Read-only verifier");
    },
    signAllTransactions: async () => {
      throw new Error("Read-only verifier");
    },
  };
  const binary = await verifyRuntimeBinary(base);
  const event = await competitionEvent(wallet, eventAddress, organizer);
  const run = await readCompetition(wallet, eventAddress);
  if (!run) throw new Error("No competition run exists");
  assertExtractionStage(stage, run);
  const route = await resolveEr(run.address);
  if (route.delegated !== run.delegated || route.endpoint !== run.endpoint)
    throw new Error(
      "Routing changed during verification; reconcile and rerun the same stage"
    );
  const baseRun = await base.getAccountInfo(run.address, "confirmed");
  if (
    !baseRun?.owner.equals(stage === "er" ? DELEGATION_PROGRAM_ID : PROGRAM_ID)
  )
    throw new Error("Base ownership does not match this lifecycle stage");
  const erBinary = route.connection
    ? await verifyRuntimeBinary(route.connection)
    : null;
  if (stage === "er") {
    const erRun = await route.connection!.getAccountInfo(
      run.address,
      "confirmed"
    );
    if (!erRun?.owner.equals(PROGRAM_ID))
      throw new Error("ER run is not owned by the game program");
    console.log(
      JSON.stringify(
        {
          verification: "er-state",
          program: PROGRAM_ID.toBase58(),
          rules: 1,
          event: eventAddress.toBase58(),
          player: player.toBase58(),
          run: run.address.toBase58(),
          nonce: run.state.nonce.toString(),
          phase: run.phase,
          baseOwner: baseRun.owner.toBase58(),
          erOwner: erRun.owner.toBase58(),
          binary,
          erBinary,
          limitations:
            "Observed current state only. Record the gameplay ER transaction signatures separately; this is not a base-settlement check.",
        },
        null,
        2
      )
    );
    return;
  }
  const scores = await readCompetitionScores(wallet, eventAddress, event);
  const score = scores.find((score) => score.run.equals(run.address));
  if (!score || run.delegated || !run.receipt)
    throw new Error(
      "Entry is not base-settled; active/pending ER state is not a passed receipt check"
    );
  console.log(
    JSON.stringify(
      {
        verification: "base-receipt",
        program: PROGRAM_ID.toBase58(),
        rules: 1,
        event: eventAddress.toBase58(),
        organizer: organizer.toBase58(),
        player: player.toBase58(),
        run: run.address.toBase58(),
        receipt: score.address.toBase58(),
        phase: score.phase,
        banked: score.banked,
        elapsedMs: score.elapsedMs,
        binary,
        erBinary,
        limitations:
          "Receipt verification does not prove a particular ER history; record ER signatures and runtime binary evidence during the live run separately.",
      },
      null,
      2
    )
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
