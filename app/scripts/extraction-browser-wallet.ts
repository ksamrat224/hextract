import { BorshInstructionCoder } from "@coral-xyz/anchor";
import type { Page } from "@playwright/test";
import { Transaction, Keypair, Connection, PublicKey, SystemInstruction, SystemProgram } from "@solana/web3.js";
import { base, program, PROGRAM_ID } from "../src/lib/chain";
import { walletFor, ReleaseJournal } from "./extraction-live-support";
import { SessionTokenManager } from "@magicblock-labs/gum-sdk";

export async function installExtractionWallet(page: Page, key: Keypair, journal: ReleaseJournal, runAddress: PublicKey) {
  let reject: string | null = null;
  let drop: string | null = null;
  const coder = program(base, walletFor(key)).coder.instruction as BorshInstructionCoder;
  const sessionProgram = new SessionTokenManager(walletFor(key), base).program.programId;
  const approvedPrograms = new Set([PROGRAM_ID.toBase58(), sessionProgram.toBase58()]);
  await page.exposeFunction("extractionSign", async (bytes: number[]) => {
    const tx = Transaction.from(Buffer.from(bytes));
    const approved = tx.instructions.every(i => {
      if (approvedPrograms.has(i.programId.toBase58())) return true;
      if (!i.programId.equals(SystemProgram.programId)) return false;
      try {
        const transfer = SystemInstruction.decodeTransfer(i);
        return transfer.fromPubkey.equals(key.publicKey) && transfer.toPubkey.equals(runAddress) && transfer.lamports <= 1_052_100;
      } catch { return false; }
    });
    if (!tx.feePayer?.equals(key.publicKey) || !approved) throw Error("Outside approved extraction scope");
    const names = tx.instructions.filter(i => i.programId.equals(PROGRAM_ID)).map(i => coder.decode(i.data)?.name);
    journal.note({ check: "automated-wallet-approval", names, player: key.publicKey.toBase58(), rejected: reject !== null && names.includes(reject) });
    if (reject && names.includes(reject)) { reject = null; throw Error("User rejected the test request"); }
    tx.partialSign(key); return [...tx.serialize({ requireAllSignatures: false })];
  });
  await page.addInitScript("globalThis.__name = (fn) => fn;");
  await page.addInitScript(({ address, bytes }) => {
    const account = { address, publicKey: new Uint8Array(bytes), chains: ["solana:devnet"], features: ["solana:signTransaction"] };
    const listeners = new Set<(value: object) => void>();
    const bridge = window as unknown as { extractionSign: (value: number[]) => Promise<number[]> };
    const wallet = {
      version: "1.0.0", name: "Extraction Test Wallet", icon: "data:image/svg+xml;base64,PHN2Zy8+", chains: ["solana:devnet"], accounts: [] as (typeof account)[],
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => { wallet.accounts = [account]; return { accounts: wallet.accounts }; } },
        "standard:disconnect": { version: "1.0.0", disconnect: async () => { wallet.accounts = []; listeners.forEach(fn => fn({ accounts: [] })); } },
        "standard:events": { version: "1.0.0", on: (_: string, fn: (value: object) => void) => { listeners.add(fn); return () => listeners.delete(fn); } },
        "solana:signTransaction": { version: "1.0.0", supportedTransactionVersions: ["legacy"], signTransaction: async (...inputs: { transaction: Uint8Array }[]) => Promise.all(inputs.map(async input => ({ signedTransaction: new Uint8Array(await bridge.extractionSign([...input.transaction])) }))) },
      },
    };
    window.addEventListener("wallet-standard:app-ready", ((event: CustomEvent) => event.detail.register(wallet)) as EventListener);
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: (api: { register: (w: object) => void }) => api.register(wallet) }));
  }, { address: key.publicKey.toBase58(), bytes: [...key.publicKey.toBytes()] });
  await page.route(/https:\/\/[^/]*magicblock\.app\//, async route => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    const rpc = request.postDataJSON();
    if (rpc?.method !== "sendTransaction") return route.continue();
    const raw = Buffer.from(rpc.params[0], "base64"), tx = Transaction.from(raw);
    const names = tx.instructions.filter(i => i.programId.equals(PROGRAM_ID)).map(i => coder.decode(i.data)?.name);
    const label = names.join(",") || "session-token";
    try {
      await journal.recordSigned(new Connection(request.url(), "confirmed"), raw, `browser:${label}`);
      const response = await route.fetch({ maxRetries: 0 });
      if (drop && names.includes(drop)) { journal.note({ check: "controlled-client-response-drop", instruction: drop }); drop = null; return route.abort("failed"); }
      return route.fulfill({ response });
    } catch (e) {
      journal.note({ check: "browser-send-stopped", error: String(e) });
      return route.abort("failed");
    }
  });
  return { rejectNext: (name: string) => { reject = name; }, dropNextResponse: (name: string) => { drop = name; } };
}
