/** Parameterized recovery runner. No automatic events, registrations, rerolls or retry runs. */
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { base, program, PROGRAM_ID, createGameSession, revokeGameSession, resolveEr } from "../src/lib/chain";
import { prepareCompetition, competitionSession, competitionAction, collectCompetition, readCompetition, readCompetitionScores, readCompetitionRegistration, type CompetitionCommand, encodeCompetitionCommand } from "../src/lib/extraction-chain";
import { argumentsFor, assertDevnet, existingSigner, testSigner, walletFor, ReleaseJournal, validateLiveEvent } from "./extraction-live-support";
import { verifyRuntimeBinary } from "./hunt-release";
import { CHAMBERS } from "../src/game/extraction-chambers";
import { QUESTS } from "../src/game/hunt-rules";
import { MAP } from "../src/game/model";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
async function main() {
  assertDevnet();
  const args = argumentsFor(), scenario = args.get("scenario", "recover");
  if (!["recover", "three-room", "other-rooms", "timeout", "death", "session-expiry", "verify"].includes(scenario)) throw Error("Unknown scenario");
  const event = new PublicKey(args.get("event")), organizer = new PublicKey(args.get("organizer"));
  const payer = existingSigner(), key = args.has("tag") ? testSigner(payer, args.get("tag")) : payer;
  const wallet = walletFor(key), player = new PublicKey(args.get("player", key.publicKey.toBase58()));
  if (!player.equals(key.publicKey)) throw Error("Player does not match the selected recoverable signer");
  const journal = new ReleaseJournal(args.get("evidence-dir"));
  journal.acquire();
  await journal.reconcile();
  const rules = await validateLiveEvent(wallet, event, organizer, journal);
  const file = resolve(journal.directory, `run-${event}-${player}.json`);
  const report: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { event: event.toBase58(), player: player.toBase58(), organizer: organizer.toBase58(), scenario, rules: 1, tag: args.has("tag") ? args.get("tag") : null };
  const save = () => writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
  let label = scenario;
  const drop = args.has("drop-response-on") ? args.get("drop-response-on") : undefined;
  if (drop && !["commit", "move", "open"].includes(drop)) throw Error("Unsupported controlled response drop");
  const restore = journal.installTransport(() => label, drop);
  const state = async () => { const s = await readCompetition(wallet, event); if (!s) throw Error("Run unavailable; await propagation"); return s; };
  let session: Awaited<ReturnType<typeof createGameSession>>["session"] | undefined;
  async function step(name: string, fn: () => Promise<unknown>) { label = `${scenario}:${name}`; journal.note({ operation: "step", label, event: event.toBase58(), player: player.toBase58() }); await fn(); await journal.reconcile(); }
  async function action(command: CompetitionCommand) { await step(Object.keys(command)[0], async () => competitionAction(wallet, await state(), command, session)); }
  async function simulateRejection(name: string, command: CompetitionCommand, options: { signer?: PublicKey; token?: PublicKey; nonce?: import("@coral-xyz/anchor").BN } = {}) {
    const before = await state(), route = await resolveEr(before.address);
    if (!route.connection) throw Error("Cannot test active ER rejection without routed runtime");
    const instruction = await program(route.connection, wallet).methods
      .extractionAction(before.state.event, options.nonce ?? before.state.nonce, encodeCompetitionCommand(command))
      .accountsPartial({ run: before.address, signer: options.signer ?? wallet.publicKey, sessionToken: options.token ?? PROGRAM_ID }).transaction();
    instruction.feePayer = wallet.publicKey;
    instruction.recentBlockhash = (await route.connection.getLatestBlockhash()).blockhash;
    const simulation = await route.connection.simulateTransaction(new VersionedTransaction(instruction.compileMessage()), { sigVerify: false, commitment: "confirmed" });
    if (!simulation.value.err) throw Error(`Unsafe action accepted by simulation: ${name}`);
    const after = await state();
    if (!after.state.nonce.eq(before.state.nonce) || after.phase !== before.phase) throw Error(`Rejected action changed state: ${name}`);
    journal.note({ check: "live-rejection", name, run: before.address.toBase58(), nonce: before.state.nonce.toString(), error: simulation.value.err, unchanged: true });
  }
  async function closeSession() {
    const s = await state();
    if (!s.state.sessionSigner.equals(PublicKey.default)) await step("revoke-runtime-session", () => competitionSession(wallet, s, null));
    if (session) await simulateRejection("old-session-key-after-revocation", { observe: {} }, { signer: session.signer.publicKey, token: session.token });
    const metadata = report.session as { token: string } | undefined;
    if (metadata && await base.getAccountInfo(new PublicKey(metadata.token))) await step("close-token", () => revokeGameSession(wallet, new PublicKey(metadata.token)));
  }
  async function settle() {
    await closeSession();
    const s = await state();
    if (s.receipt) return;
    const acceptedCommit = journal.data.transactions.some(t => (t.label.endsWith(`:commit:${s.address}`) || (t.label.includes("finalizeExtraction") && t.accounts?.includes(s.address.toBase58()))) && t.status === "confirmed");
    if (s.delegated && !acceptedCommit) await step(`commit:${s.address}`, () => collectCompetition(wallet, s));
    for (let i = 0; i < 60 && (await resolveEr(s.address)).delegated; i++) await pause(1000);
    if ((await resolveEr(s.address)).delegated) throw Error("Commit pending; recover the accepted intent later");
    if (!(await state()).receipt) await step("receipt", async () => collectCompetition(wallet, await state()));
  }
  try {
    let s = await readCompetition(wallet, event);
    if (scenario === "verify" || !args.has("send")) { report.observed = s; report.mode = "read-only"; save(); return; }
    process.env.NEXT_PUBLIC_EXTRACTION_COMPETITION_ENABLED = "true";
    if (!s) {
      if (await readCompetitionRegistration(wallet, event) !== "registered") throw Error("Organizer registration required; no entry created");
      await step("prepare", () => prepareCompetition(wallet, event));
      for (let i = 0; i < 30 && !(s = await readCompetition(wallet, event)); i++) await pause(1000);
    }
    s = await state();
    if (["extracted", "dead", "timedOut"].includes(s.phase)) { await settle(); }
    else {
      if (!s.delegated) throw Error("Delegation not yet visible; recover same entry");
      const route = await resolveEr(s.address); report.erBinary = await verifyRuntimeBinary(route.connection!); save();
      // Recover lost session metadata from its authorized signer; keys never leave memory.
      if (!s.state.sessionSigner.equals(PublicKey.default)) {
        const { SessionTokenManager } = await import("@magicblock-labs/gum-sdk");
        const { PROGRAM_ID } = await import("../src/lib/chain");
        const token = PublicKey.findProgramAddressSync([Buffer.from("session_token_v2"), PROGRAM_ID.toBytes(), s.state.sessionSigner.toBytes(), wallet.publicKey.toBytes()], new SessionTokenManager(wallet, base).program.programId)[0];
        report.session = { token: token.toBase58(), signer: s.state.sessionSigner.toBase58(), expiresAt: s.state.sessionExpires.toNumber() }; save();
      }
      await closeSession();
      if (scenario === "recover") {
        // Observe the existing deadline without funding another key or repeating actions.
        if (s.phase === "active") await action({ observe: {} });
        if (["extracted", "dead", "timedOut"].includes((await state()).phase)) await settle();
        else { report.status = "recovered-existing-entry"; report.observed = await state(); save(); return; }
      } else {
        if (s.phase === "active") throw Error("Use --scenario=recover for an interrupted active entry; never replay its route");
        await step("session-create", async () => { session = (await createGameSession(wallet)).session; report.session = { token: session.token.toBase58(), signer: session.signer.publicKey.toBase58(), expiresAt: session.expiresAt }; save(); });
        await step("session-bind", () => competitionSession(wallet, s!, session!));
        if (scenario === "session-expiry") {
          while (Date.now() / 1000 <= session!.expiresAt + 1) await pause(1000);
          let rejected = false; try { await action({ start: {} }); } catch { rejected = true; }
          if (!rejected || (await state()).phase !== "prepared") throw Error("Expired session was not safely rejected");
          report.expiryRejected = true; await closeSession(); report.status = "prepared-expiry-verified"; save(); return;
        }
        while (Date.now() / 1000 < rules.startsAt.toNumber() + 1) await pause(1000);
        await action({ start: {} });
        if (scenario === "death") {
          await simulateRejection("wrong-wallet", { observe: {} }, { signer: testSigner(payer, "phase5-unauthorized").publicKey });
          await simulateRejection("stale-nonce", { observe: {} }, { nonce: (await state()).state.nonce.subn(1) });
          await simulateRejection("remote-room", { enter: { room: 5 } });
          await simulateRejection("premature-extraction", { finishExtract: {} });
        }
        async function walkTo(tx: number, ty: number) {
          for (let guard = 0; guard < 100; guard++) {
            const s = await state(), { x, y, chamber } = s.state;
            if (s.phase !== "active") return;
            if (x === tx && y === ty) return;
            const map = chamber === 255 ? MAP : CHAMBERS[chamber].map;
            const queue: [number, number, number[]][] = [[x, y, []]], seen = new Set([`${x},${y}`]); let path: number[] | undefined;
            for (let i = 0; i < queue.length; i++) { const [cx, cy, p] = queue[i]; if (cx === tx && cy === ty) { path = p; break; } for (const [d, dx, dy] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) { const nx = cx + dx, ny = cy + dy, k = `${nx},${ny}`; if (map[ny]?.[nx] !== "." || seen.has(k)) continue; seen.add(k); queue.push([nx, ny, [...p, d]]); } }
            if (!path?.length) throw Error("No legal approach"); await pause(1050); await action({ move: { path: path.slice(0, 4) } });
          }
          throw Error("Walk bounded out");
        }
        if (scenario === "timeout") {
          while ((await state()).state.startedAt.toNumber() + 181 > Date.now() / 1000) await pause(1000);
          await action({ observe: {} });
        } else if (scenario === "death") {
          await walkTo(7, 4);
          while ((await state()).phase === "active") { await pause(1000); await action({ observe: {} }); }
        } else {
          for (const id of scenario === "three-room" ? [0, 2, 4] : [1, 3, 5]) {
            const q = QUESTS[id]; await walkTo(q.x - 1, q.y); await action({ enter: { room: id } }); await walkTo(11, 2);
            if (id === 1 || id === 5) { await action({ beginChallenge: {} }); await pause(1100); }
            await action({ open: { heal: false } });
            if ((await state()).state.offer.room !== 255) await action({ chooseItem: { slot: 0 } });
            await walkTo(2, 7); await action({ leave: {} });
          }
          await walkTo(13, 8); await action({ beginExtract: {} }); await pause(3100); await action({ finishExtract: {} });
        }
        await settle();
      }
    }
    report.scores = await readCompetitionScores(wallet, event, rules);
    report.final = await state(); report.status = "settled";
    if (report.error) { report.resolvedError = report.error; delete report.error; }
    const final = report.final as Awaited<ReturnType<typeof readCompetition>>;
    const scores = report.scores as Awaited<ReturnType<typeof readCompetitionScores>>;
    if (!final?.receipt) throw Error("Confirmed base receipt missing");
    if (final.phase === "dead" || final.phase === "timedOut") {
      if (final.receipt.banked !== 0 || scores.some(row => row.run.equals(final.address) && row.phase === "extracted")) throw Error("Failed entry has banked gold or ranks");
    } else if (final.phase === "extracted" && !scores.some(row => row.run.equals(final.address))) throw Error("Extracted entry missing from ranking");
    report.idempotentCollection = await collectCompetition(wallet, await state()); save();
  } catch (e) { report.status = "needs-recovery"; report.error = String(e); save(); throw e; }
  finally { restore(); }
}
main().catch(e => { console.error(String(e)); process.exitCode = 1; });
