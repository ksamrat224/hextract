/** Public-only release journal shared by organizer, CLI and browser checks. */
import { BN, utils } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction, SystemProgram, SystemInstruction } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, openSync, closeSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { base, DEPLOYED_ID, PROGRAM_ID, resolveEr } from "../src/lib/chain";
import { competitionEvent, competitionRunAddress } from "../src/lib/extraction-chain";
import { verifyRuntimeBinary } from "./hunt-release";

export const MAX_SPEND = 320_000_000;
export function argumentsFor(args = process.argv.slice(2)) {
  const flags = new Map<string, string>();
  for (const arg of args) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (!match || flags.has(match[1])) throw Error("Invalid or duplicate argument: " + arg);
    flags.set(match[1], match[2] ?? "true");
  }
  return {
    get: (key: string, fallback?: string) => {
      const value = flags.get(key) ?? fallback;
      if (!value || value === "true") throw Error(`Supply --${key}=VALUE`);
      return value;
    },
    has: (key: string) => flags.has(key),
  };
}
export function assertDevnet() {
  if (process.env.NEXT_PUBLIC_NETWORK !== "devnet" || DEPLOYED_ID !== PROGRAM_ID.toBase58()) throw Error("Configured devnet program required");
}
export function existingSigner() {
  const path = execFileSync("solana", ["config", "get"], { encoding: "utf8", env: { ...process.env, NO_DNA: "1" } }).match(/^Keypair Path:\s*(.+)$/m)?.[1]?.trim();
  if (!path) throw Error("No configured CLI signer");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
}
export function testSigner(payer: Keypair, publicTag: string) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(publicTag)) throw Error("Invalid public recovery tag");
  return Keypair.fromSeed(createHmac("sha256", payer.secretKey).update(`hextract:extraction:phase5:${publicTag}`).digest());
}
export function walletFor(key: Keypair): AnchorWallet {
  return {
    publicKey: key.publicKey,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => {
      if (tx instanceof Transaction) tx.partialSign(key); else tx.sign([key]);
      return tx;
    },
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]> => Promise.all(txs.map(tx => walletFor(key).signTransaction(tx))),
  };
}
export type Submission = {
  signature: string; endpoint: string; lastValidBlockHeight: number;
  label: string; status: "pending" | "confirmed" | "failed" | "expired";
  accounts?: string[]; reservedLamports: number; returnedLamports?: number; feeLamports?: number; slot?: number; at: string;
};
export function assertWithinBudget(spent: number, next: number, ceiling = MAX_SPEND) {
  if (![spent, next, ceiling].every(n => Number.isSafeInteger(n) && n >= 0) || spent + next > ceiling)
    throw Error(ceiling === MAX_SPEND ? "Phase 5 0.32 devnet SOL budget reached; no transaction sent" : `V2 Devnet budget ${ceiling / 1_000_000_000} SOL reached; no transaction sent`);
}
export class ReleaseJournal {
  readonly directory: string;
  readonly file: string;
  data: { version: 1; program: string; cluster: string; transactions: Submission[] };
  constructor(directory: string, readonly ceiling = MAX_SPEND) {
    this.directory = resolve(directory); mkdirSync(this.directory, { recursive: true });
    this.file = resolve(this.directory, "transactions.json");
    this.data = existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : { version: 1, program: PROGRAM_ID.toBase58(), cluster: "devnet", transactions: [] };
    if (this.data.version !== 1 || this.data.program !== PROGRAM_ID.toBase58() || this.data.cluster !== "devnet") throw Error("Wrong release journal");
  }
  /** One live writer per evidence directory; stale locks require explicit operator review. */
  acquire() {
    const path = resolve(this.directory, ".live-writer.lock");
    let fd: number;
    try { fd = openSync(path, "wx", 0o600); }
    catch { throw Error("Release journal is locked. Reconcile the previous process before removing its .live-writer.lock."); }
    writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    closeSync(fd);
    let released = false;
    const release = () => { if (!released) { released = true; unlinkSync(path); } };
    process.once("exit", release);
    return () => { process.removeListener("exit", release); release(); };
  }
  save() { writeFileSync(this.file, JSON.stringify(this.data, null, 2) + "\n"); }
  note(value: Record<string, unknown>) { appendFileSync(resolve(this.directory, "observations.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...value }) + "\n"); }
  get reserved() { return this.data.transactions.reduce((n, t) => n + t.reservedLamports, 0); }
  async reconcile() {
    for (const tx of this.data.transactions.filter(t => t.status === "pending")) {
      const endpoint = new URL(tx.endpoint);
      if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".magicblock.app")) throw Error("Untrusted recovery endpoint");
      const connection = new Connection(tx.endpoint, "confirmed");
      const status = (await connection.getSignatureStatuses([tx.signature], { searchTransactionHistory: true })).value[0];
      if (status?.err) tx.status = "failed";
      else if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") { tx.status = "confirmed"; tx.slot = status.slot; }
      else if (!status && await connection.getBlockHeight("confirmed") > tx.lastValidBlockHeight) tx.status = "expired";
      this.save();
      if (tx.status === "pending") throw Error(`Unresolved submission ${tx.signature}; stop and recover this signature`);
    }
  }
  async recordSigned(connection: Connection, raw: Uint8Array, label: string) {
    await this.reconcile();
    const tx = Transaction.from(raw), signature = utils.bytes.bs58.encode(tx.signature!);
    if (this.data.transactions.some(t => t.signature === signature)) throw Error("Signed identity already recorded; reconcile instead of broadcasting again");
    if (!tx.feePayer || !tx.recentBlockhash) throw Error("Incomplete transaction");
    // Preserve exact bytes for simulation, never persist them or private keys.
    const before = await connection.getBalance(tx.feePayer);
    const simulation = await connection.simulateTransaction(new VersionedTransaction(tx.compileMessage()), {
      sigVerify: false, commitment: "confirmed", accounts: { encoding: "base64", addresses: [tx.feePayer.toBase58()] },
    });
    if (simulation.value.err) throw Error(`Live preflight failed: ${JSON.stringify(simulation.value.err)}`);
    const after = simulation.value.accounts?.[0]?.lamports;
    if (after === undefined) throw Error("Cannot estimate transaction cost");
    const fee = (await connection.getFeeForMessage(tx.compileMessage())).value;
    if (fee === null) throw Error("Cannot estimate fee");
    let reservedLamports = Math.max(fee, before - after);
    let returnedLamports: number | undefined;
    if (label === "sweep") {
      if (tx.instructions.length !== 1 || !tx.instructions[0].programId.equals(SystemProgram.programId)) throw Error("Sweep must be one system transfer");
      const transfer = SystemInstruction.decodeTransfer(tx.instructions[0]);
      if (!transfer.fromPubkey.equals(tx.feePayer) || !transfer.toPubkey.equals(existingSigner().publicKey)) throw Error("Sweep recipient or payer mismatch");
      returnedLamports = Number(transfer.lamports);
      if (!Number.isSafeInteger(returnedLamports) || returnedLamports < 0) throw Error("Invalid sweep amount");
      reservedLamports = fee;
    }
    assertWithinBudget(this.reserved, reservedLamports, this.ceiling);
    const block = await connection.getLatestBlockhash();
    // Conservative expiry bound: newer block cannot expire before the signed block.
    this.data.transactions.push({ signature, endpoint: connection.rpcEndpoint, lastValidBlockHeight: block.lastValidBlockHeight, label, accounts: tx.compileMessage().accountKeys.map(key => key.toBase58()), status: "pending", reservedLamports, returnedLamports, feeLamports: fee, at: new Date().toISOString() });
    this.save();
    console.log("REVIEWED_DEVNET_TRANSACTION", label, signature, "reserved lamports", reservedLamports, "total", this.reserved);
    return signature;
  }
  installTransport(label: () => string, dropResponseOn?: string) {
    let dropped = false;
    const original = Connection.prototype.sendRawTransaction;
    const record = this.recordSigned.bind(this);
    Connection.prototype.sendRawTransaction = async function (raw, options) {
      await record(this, Uint8Array.from(raw), label());
      const result = await original.call(this, raw, options);
      if (dropResponseOn && !dropped && label().includes(dropResponseOn)) {
        dropped = true;
        throw Error("Controlled client response drop after actual devnet submission: " + result);
      }
      return result;
    };
    return () => { Connection.prototype.sendRawTransaction = original; };
  }
}
export async function validateLiveEvent(wallet: AnchorWallet, event: PublicKey, organizer: PublicKey, journal: ReleaseJournal) {
  assertDevnet();
  const binary = await verifyRuntimeBinary(base);
  const rules = await competitionEvent(wallet, event, organizer);
  const route = await resolveEr(competitionRunAddress(event, wallet.publicKey));
  const erBinary = route.connection ? await verifyRuntimeBinary(route.connection) : null;
  journal.note({ check: "configuration", player: wallet.publicKey.toBase58(), event: event.toBase58(), organizer: organizer.toBase58(), rules: rules.rules, binary, erBinary });
  process.env.NEXT_PUBLIC_EXTRACTION_EVENT = event.toBase58();
  process.env.NEXT_PUBLIC_EXTRACTION_ORGANIZER = organizer.toBase58();
  return rules;
}
export function parseIndex(value: string) {
  if (!/^\d+$/.test(value)) throw Error("Expected unsigned event index");
  const n = new BN(value); if (n.bitLength() > 64) throw Error("Event index exceeds u64"); return n;
}
