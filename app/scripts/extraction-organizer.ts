/** Explicit organizer operations. Defaults to unsigned review; --send is required. */
import { PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { base, submit } from "../src/lib/chain";
import { buildCompetitionEvent, buildCompetitionRegistration, competitionEventAddress, competitionEntryAddress, competitionEvent } from "../src/lib/extraction-chain";
import { argumentsFor, assertDevnet, existingSigner, walletFor, testSigner, ReleaseJournal, parseIndex } from "./extraction-live-support";
import { verifyRuntimeBinary } from "./hunt-release";
async function main() {
  assertDevnet();
  const args = argumentsFor(), command = args.get("command");
  if (!["event", "register", "fund", "sweep"].includes(command)) throw Error("Use --command=event|register|fund|sweep");
  const key = existingSigner(), organizerWallet = walletFor(key), wallet = command === "sweep" ? walletFor(testSigner(key, args.get("tag"))) : organizerWallet, journal = new ReleaseJournal(args.get("evidence-dir"));
  journal.acquire();
  await journal.reconcile(); await verifyRuntimeBinary(base);
  let transaction: Transaction;
  if (command === "event") {
    const index = parseIndex(args.get("index")), seed = args.get("seed");
    if (!/^[0-9a-f]{64}$/i.test(seed)) throw Error("Supply 32-byte public seed hex");
    const starts = Number(args.get("starts")), ends = Number(args.get("ends"));
    const slot = await base.getSlot(), now = await base.getBlockTime(slot);
    if (now === null || starts < now + 15) throw Error("Event start must leave at least 15 chain seconds for signing");
    const event = competitionEventAddress(wallet.publicKey, index);
    if (await base.getAccountInfo(event)) throw Error("Event already exists; inspect it, do not replace it");
    transaction = await buildCompetitionEvent(wallet, index, [...Buffer.from(seed, "hex")], starts, ends);
    journal.note({ operation: "review-event", event: event.toBase58(), organizer: wallet.publicKey.toBase58(), index: index.toString(), seed, starts, ends });
    console.log("EVENT", event.toBase58());
  } else {
    const player = args.has("tag") ? testSigner(key, args.get("tag")).publicKey : new PublicKey(args.get("player"));
    console.log("PLAYER", player.toBase58());
    if (command === "sweep") {
      const balance = await base.getBalance(player);
      const fee = 5000;
      if (balance <= fee) { console.log("No liquid SOL to sweep"); return; }
      transaction = new Transaction().add(SystemProgram.transfer({ fromPubkey: player, toPubkey: key.publicKey, lamports: balance - fee }));
      journal.note({ operation: "review-sweep", player: player.toBase58(), recipient: key.publicKey.toBase58(), lamports: balance - fee });
    } else if (command === "register") {
      const event = new PublicKey(args.get("event")); await competitionEvent(wallet, event, wallet.publicKey);
      if (await base.getAccountInfo(competitionEntryAddress(event, player))) { console.log("Registration already exists; no transaction"); return; }
      transaction = await buildCompetitionRegistration(wallet, event, player);
      journal.note({ operation: "review-registration", event: event.toBase58(), player: player.toBase58(), tag: args.has("tag") ? args.get("tag") : null });
    } else {
      if (!args.has("tag")) throw Error("Automated funding is restricted to recoverable tagged test wallets");
      const amount = Number(args.get("lamports", "30000000"));
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 40_000_000) throw Error("Funding must be 1–40,000,000 lamports");
      const existingBalance = await base.getBalance(player);
      if (existingBalance && !args.has("top-up")) throw Error("Test wallet already funded; inspect it before another transfer. Use explicit --top-up for a reviewed recovery transfer");
      if (!existingBalance && args.has("top-up")) throw Error("Top-up requires an existing funded test wallet");
      transaction = new Transaction().add(SystemProgram.transfer({ fromPubkey: key.publicKey, toPubkey: player, lamports: amount }));
      journal.note({ operation: args.has("top-up") ? "review-recovery-top-up" : "review-funding", payer: key.publicKey.toBase58(), player: player.toBase58(), tag: args.get("tag"), previousBalanceLamports: existingBalance, lamports: amount });
    }
  }
  transaction.feePayer = wallet.publicKey; transaction.recentBlockhash = (await base.getLatestBlockhash()).blockhash;
  const simulation = await base.simulateTransaction(transaction);
  console.log("SIMULATION", JSON.stringify(simulation.value));
  if (simulation.value.err) throw Error("Organizer simulation failed");
  if (!args.has("send")) { console.log("Review only; no transaction signed"); return; }
  const restore = journal.installTransport(() => command);
  try { await submit(base, wallet, transaction); await journal.reconcile(); } finally { restore(); }
}
main().catch(e => { console.error(String(e)); process.exitCode = 1; });
