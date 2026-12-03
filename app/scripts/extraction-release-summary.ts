/** Public, read-only Phase 5 accounting and acceptance evidence. */
import { Connection } from "@solana/web3.js";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { argumentsFor, MAX_SPEND, type Submission } from "./extraction-live-support";
import { PROGRAM_ID } from "../src/lib/chain";

async function main() {
  const args = argumentsFor(), directory = resolve(args.get("evidence-dir"));
  const event = args.get("event"), path = resolve(directory, "transactions.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as { version: number; program: string; cluster: string; transactions: Submission[] };
  if (journal.version !== 1 || journal.program !== PROGRAM_ID.toBase58() || journal.cluster !== "devnet") throw Error("Wrong public release journal");
  const transactions = journal.transactions;
  const baseTransactions = transactions.filter(tx => tx.endpoint === "https://rpc.magicblock.app/devnet" && tx.status === "confirmed");
  const connection = new Connection("https://rpc.magicblock.app/devnet", "confirmed");
  let observedBaseFees = 0;
  const unavailableBaseFees: string[] = [];
  for (const tx of baseTransactions) {
    try {
      const receipt = await connection.getTransaction(tx.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      if (!receipt?.meta) unavailableBaseFees.push(tx.signature);
      else observedBaseFees += receipt.meta.fee;
    } catch { unavailableBaseFees.push(tx.signature); }
  }
  const files = readdirSync(directory).filter(file => file.startsWith(`run-${event}-`) && file.endsWith(".json"));
  const runs = files.map(file => {
    const value = JSON.parse(readFileSync(resolve(directory, file), "utf8")) as Record<string, unknown>;
    const final = value.final as Record<string, unknown> | undefined;
    const receipt = (final?.receipt ?? value.receipt) as Record<string, unknown> | undefined;
    return { player: value.player, tag: value.tag, scenario: value.scenario, status: value.status ?? null, phase: final?.phase ?? receipt?.phase ?? null, receipt: receipt ? { banked: receipt.banked, elapsedMs: receipt.elapsedMs, opened: receipt.opened ?? receipt.openedMask } : null };
  });
  const notesPath = resolve(directory, "observations.jsonl");
  const approvalCounts: Record<string, { automatedApprovals: number; rejected: number }> = {};
  if (existsSync(notesPath)) for (const line of readFileSync(notesPath, "utf8").split("\n")) {
    if (!line) continue;
    const note = JSON.parse(line) as { check?: string; player?: string; rejected?: boolean };
    if (note.check !== "automated-wallet-approval" || !note.player) continue;
    const row = approvalCounts[note.player] ??= { automatedApprovals: 0, rejected: 0 };
    row.automatedApprovals++;
    if (note.rejected) row.rejected++;
  }
  const summary = {
    capturedAt: new Date().toISOString(), cluster: "devnet", program: journal.program, event,
    budgetLimitLamports: MAX_SPEND,
    conservativeReservedLamports: transactions.reduce((sum, tx) => sum + tx.reservedLamports, 0),
    returnedLiquidLamports: transactions.reduce((sum, tx) => sum + (tx.returnedLamports ?? 0), 0),
    actualConfirmedBaseFeesLamports: observedBaseFees,
    baseFeeUnavailableSignatures: unavailableBaseFees,
    erFees: "ER RPC transaction metadata is not included in the base fee total; journal feeLamports is the preflight estimate.",
    pending: transactions.filter(tx => tx.status === "pending").map(tx => ({ signature: tx.signature, label: tx.label, endpoint: tx.endpoint })),
    failedOrExpired: transactions.filter(tx => tx.status === "failed" || tx.status === "expired").map(tx => ({ signature: tx.signature, label: tx.label, status: tx.status })),
    runs, approvalCounts,
    manualPhantom: "pending; automated Wallet Standard counts are not Phantom popup counts",
  };
  writeFileSync(resolve(directory, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify({ reservedLamports: summary.conservativeReservedLamports, returnedLamports: summary.returnedLiquidLamports, observedBaseFees, pending: summary.pending.length, runs: runs.length }));
}
main().catch(error => { console.error(String(error)); process.exitCode = 1; });
