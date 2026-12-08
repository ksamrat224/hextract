/** Real RPC browser acceptance. Wallet Standard automation is not manual Phantom evidence. */
import { chromium, expect } from "@playwright/test";
import { PublicKey } from "@solana/web3.js";
import { SessionTokenManager } from "@magicblock-labs/gum-sdk";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { argumentsFor, assertDevnet, existingSigner, testSigner, walletFor, ReleaseJournal, validateLiveEvent } from "./extraction-live-support";
import { installExtractionWallet } from "./extraction-browser-wallet";
import { readCompetition, readCompetitionScores, competitionRunAddress } from "../src/lib/extraction-chain";
import { base, PROGRAM_ID } from "../src/lib/chain";
import { MAP } from "../src/game/model";
import { CHAMBERS } from "../src/game/extraction-chambers";
import { QUESTS } from "../src/game/hunt-rules";
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
async function main() {
  assertDevnet(); const args = argumentsFor();
  if (!args.has("send")) throw Error("Explicit --send required for real browser transactions");
  const event = new PublicKey(args.get("event")), organizer = new PublicKey(args.get("organizer"));
  const key = testSigner(existingSigner(), args.get("tag")), wallet = walletFor(key), journal = new ReleaseJournal(args.get("evidence-dir"));
  journal.acquire();
  await journal.reconcile(); const rules = await validateLiveEvent(wallet, event, organizer, journal);
  const url = new URL(args.get("url", "http://localhost:3240/extraction/competition"));
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw Error("Automated signer only permits localhost");
  const runAddress = competitionRunAddress(event, wallet.publicKey);
  let existing = await readCompetition(wallet, event);
  const baseRun = await base.getAccountInfo(runAddress, "confirmed");
  if (!existing && baseRun) {
    for (let i = 0; i < 60 && !existing; i++) {
      await pause(1000);
      existing = await readCompetition(wallet, event);
    }
    if (!existing) {
      journal.note({ check: "delegated-entry-propagation", passed: false, player: wallet.publicKey.toBase58(), run: runAddress.toBase58(), baseOwner: baseRun.owner.toBase58(), recovery: "Wait for the router-selected ER to expose this existing run; do not prepare again" });
      throw Error("Existing delegated entry is not visible on its routed ER; recover the same entry later");
    }
  }
  if (existing && (!args.has("resume-prepared") || existing.phase !== "prepared")) throw Error("Existing entry: only explicit --resume-prepared is allowed before gameplay starts");
  const browser = await chromium.launch({ headless: true }); const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(30000);
  const controls = await installExtractionWallet(page, key, journal, runAddress);
  const main = page.locator("main.extraction-competition"), menu = page.getByRole("dialog", { name: "Onchain run menu" });
  async function idle() { await expect(main).toHaveAttribute("aria-busy", "false", { timeout: 30000 }); }
  async function openMenu() { if (!await menu.isVisible()) await page.getByRole("button", { name: "Run menu", exact: true }).click(); }
  async function closeMenu() { if (await menu.isVisible()) await page.getByRole("button", { name: "Close run menu" }).click(); }
  async function recover() { await openMenu(); await menu.getByRole("button", { name: "Recover / refresh entry" }).click(); await idle(); }
  const snapshot = async () => { const s = await readCompetition(wallet, event); if (!s) throw Error("Missing entry"); return s; };
  async function recordPublicSession() {
    const current = await snapshot(), signer = current.state.sessionSigner;
    if (signer.equals(PublicKey.default)) throw Error("Session authorization not visible on the run");
    const manager = new SessionTokenManager(wallet, base);
    const token = PublicKey.findProgramAddressSync(
      [Buffer.from("session_token_v2"), PROGRAM_ID.toBuffer(), signer.toBuffer(), wallet.publicKey.toBuffer()],
      manager.program.programId,
    )[0];
    const info = await base.getAccountInfo(token, "confirmed");
    if (!info?.owner.equals(manager.program.programId)) throw Error("Authorized session token not visible on base");
    const file = resolve(journal.directory, `run-${event}-${wallet.publicKey}.json`);
    const report = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { event: event.toBase58(), player: wallet.publicKey.toBase58(), tag: args.get("tag"), rules: 1 };
    report.session = { token: token.toBase58(), signer: signer.toBase58(), expiresAt: current.state.sessionExpires.toNumber() };
    writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
    journal.note({ check: "session-public-recovery-metadata", run: current.address.toBase58(), ...report.session });
  }
  async function click(name: string, scope = page.getByRole("main")) { await scope.getByRole("button", { name, exact: true }).click(); await idle(); }
  try {
    async function connect() {
      await openMenu();
      const select = menu.getByRole("button", { name: /Select Wallet/ });
      if (await select.count()) { await select.click(); await page.getByRole("button", { name: /Extraction Test Wallet/ }).click(); }
      const button = page.getByRole("button", { name: /Connect$/ });
      if (await button.count()) await button.click();
      await openMenu();
      await expect(menu.getByText("Wallet connected", { exact: true })).toBeVisible({ timeout: 30000 });
      await recover();
    }
    await page.goto(url.toString()); await connect(); await closeMenu();
    if (!existing) {
      await expect(page.getByRole("button", { name: "Prepare entry", exact: true })).toBeEnabled();
      controls.rejectNext("createExtraction"); await click("Prepare entry");
      if (await readCompetition(wallet, event)) throw Error("Rejected preparation created an entry");
      journal.note({ check: "preparation-rejection", passed: true, player: key.publicKey.toBase58() });
      await recover(); await closeMenu(); await click("Prepare entry");
      for (let i = 0; i < 60 && !(await readCompetition(wallet, event)); i++) {
        await pause(1000);
        await recover();
      }
      existing = await readCompetition(wallet, event);
      if (!existing) throw Error("Prepared entry is not visible on its routed ER; recover this entry later");
    }
    if (existing.phase !== "prepared")
      throw Error("Resume requires the same unstarted entry");
    if (!existing.state.sessionSigner.equals(PublicKey.default)) {
      // A prior browser process may have died after binding a memory-only key.
      // Remove that exact authorization and its public token before renewal.
      await openMenu(); await click("End gameplay session", menu);
      await click("Close session token", menu);
      await recover();
      existing = await readCompetition(wallet, event);
      if (!existing || !existing.state.sessionSigner.equals(PublicKey.default))
        throw Error("Previous gameplay session remains authorized; recover it first");
    }
    await openMenu(); controls.rejectNext("authorizeExtraction"); await click("Authorize gameplay session", menu);
    await expect(menu.getByRole("alert")).toContainText("rejected");
    const funded = journal.data.transactions.filter(t => t.label === "browser:session-token").length;
    await recover(); await click("Authorize gameplay session", menu);
    await recordPublicSession();
    if (funded !== journal.data.transactions.filter(t => t.label === "browser:session-token").length) throw Error("Rejected binding funded a duplicate session");
    journal.note({ check: "binding-rejection-reuses-key", passed: true });
    if (!args.has("resume-prepared")) {
      // Fresh candidate checks reload, revocation rejection and renewal.
      await page.reload(); await connect();
      await recover(); controls.rejectNext("revokeExtraction"); await click("End gameplay session", menu);
      await expect(menu.getByRole("alert")).toContainText("rejected"); await recover(); await click("End gameplay session", menu);
      await click("Close session token", menu); await click("Authorize gameplay session", menu);
      await recordPublicSession();
    }
    await closeMenu();
    while (Date.now() / 1000 < rules.startsAt.toNumber() + 1) await pause(500);
    await click("Start registered run");
    async function moveTo(tx: number, ty: number) {
      for (let guard = 0; guard < 150; guard++) {
        const x = Number(await main.getAttribute("data-run-x")), y = Number(await main.getAttribute("data-run-y"));
        const chamber = Number(await main.getAttribute("data-run-chamber")), phase = await main.getAttribute("data-run-phase");
        const nonce = await main.getAttribute("data-run-nonce");
        if (phase !== "active") throw Error(`Run ended during browser route: ${phase}`);
        if (x === tx && y === ty) return;
        const map = chamber === 255 ? MAP : CHAMBERS[chamber].map;
        const queue: [number, number, number[]][] = [[x, y, []]], seen = new Set([`${x},${y}`]); let path: number[] | undefined;
        for (let i = 0; i < queue.length; i++) { const [cx, cy, p] = queue[i]; if (cx === tx && cy === ty) { path = p; break; } for (const [d, dx, dy] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) { const nx = cx + dx, ny = cy + dy, k = `${nx},${ny}`; if (map[ny]?.[nx] !== "." || seen.has(k)) continue; seen.add(k); queue.push([nx, ny, [...p, d]]); } }
        if (!path?.length) throw Error("No route");
        const steps = path.slice(0, 4);
        await page.evaluate((directions) => {
          const labels = ["Move up", "Move right", "Move down", "Move left"];
          for (const direction of directions) {
            const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${labels[direction]}"]`);
            if (!button) throw Error("Movement control missing");
            button.click();
          }
        }, steps);
        await expect.poll(async () => main.getAttribute("data-run-nonce"), { timeout: 15000 }).not.toBe(nonce); await idle();
      }
      throw Error("Movement bound exceeded");
    }
    for (const id of [0, 2, 4]) {
      const q = QUESTS[id]; await moveTo(q.x - 1, q.y); await click("Enter chamber"); await moveTo(11, 2);
      await click("Inspect encounter");
      if (id === 0) controls.dropNextResponse("extractionAction");
      await click("Open room", page.getByRole("dialog", { name: new RegExp("Vault") }));
      if (id === 0) { await page.keyboard.press("Escape"); await recover(); await closeMenu(); }
      const s = await snapshot();
      if (!(s.state.opened & (1 << id))) throw Error("Room not confirmed");
      if (s.state.offer.room !== 255) { await click("Choose inventory"); await page.getByRole("button", { name: /^Replace / }).first().click(); await idle(); }
      await moveTo(2, 7); await click("Return to arena");
    }
    await moveTo(13, 8); await click("Begin extraction"); await pause(3000); await click("Finish extraction");
    const terminal = await snapshot();
    if (terminal.phase !== "extracted" || terminal.state.opened.toString(2).replaceAll("0", "").length !== 3) throw Error("Expected three-room successful extraction");
    controls.dropNextResponse("finalizeExtraction"); await click("Commit result to Solana"); await recover();
    for (let i = 0; i < 60 && (await snapshot()).delegated; i++) { await pause(1000); await recover(); }
    // A commit may briefly disappear from the ER before base ownership returns.
    // Refresh after routing changes so the client sees the exact same terminal run.
    await recover(); await closeMenu(); await click("Confirm base receipt");
    const scores = await readCompetitionScores(wallet, event, rules);
    journal.note({ check: "fresh-wallet-browser", passed: true, player: key.publicKey.toBase58(), event: event.toBase58(), state: await snapshot(), scores, limitation: "Automated Wallet Standard; manual Phantom still pending" });
    await openMenu(); if (await menu.getByRole("button", { name: "End gameplay session", exact: true }).count()) await click("End gameplay session", menu);
    if (await menu.getByRole("button", { name: "Close session token", exact: true }).count()) await click("Close session token", menu);
    const file = resolve(journal.directory, `run-${event}-${wallet.publicKey}.json`);
    const report = JSON.parse(readFileSync(file, "utf8"));
    const cleaned = await snapshot();
    if (!cleaned.state.sessionSigner.equals(PublicKey.default) ||
        !cleaned.receipt || await base.getAccountInfo(new PublicKey(report.session.token), "confirmed"))
      throw Error("Session or receipt cleanup not independently confirmed");
    report.status = "settled";
    report.receipt = { banked: cleaned.receipt.banked, elapsedMs: cleaned.receipt.elapsedMs, opened: cleaned.receipt.opened, phase: cleaned.phase };
    report.sessionCleanupConfirmed = true;
    writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
  } catch (e) {
    journal.note({ check: "fresh-wallet-browser", passed: false, player: key.publicKey.toBase58(), event: event.toBase58(), error: String(e), recovery: "Resume this same entry using --scenario=recover" });
    await page.screenshot({ path: `${journal.directory}/browser-failure-${Date.now()}.png` }); throw e;
  } finally { await browser.close(); }
}
main().catch(e => { console.error(String(e)); process.exitCode = 1; });
