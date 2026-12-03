import { BN, utils } from "@coral-xyz/anchor";
import { Buffer } from "buffer";
import {
  PublicKey,
  SystemProgram,
  Transaction,
  type Connection,
} from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import {
  base,
  PROGRAM_ID,
  DEPLOYED_ID,
  program,
  readAccount,
  resolveEr,
  rpcDeadline,
  submit,
  submitSession,
  type GameSession,
} from "./chain";
import { assertExtractionSchedule, extractionStorageKey } from "./extraction-recovery";
import { ROOMS, type Item } from "../game/extraction-rules";

export const COMPETITION_RULES = 1;
// The routed ER accepted an earlier 292-byte run at this funding level. A later
// base-rent-minimum account was repeatedly rejected during ER cloning. Fund the
// run before delegation so the delegation snapshot contains the buffer.
export const EXTRACTION_RUN_SPACE = 292;
export const EXTRACTION_DELEGATION_RENT_FLOOR = 2_133_600;
export function extractionRentBuffer(baseMinimum: number) {
  if (!Number.isSafeInteger(baseMinimum) || baseMinimum <= 0)
    throw new Error("Cannot verify extraction run rent before delegation");
  return Math.max(0, EXTRACTION_DELEGATION_RENT_FLOOR - baseMinimum);
}
export const competitionEnabled =
  process.env.NEXT_PUBLIC_EXTRACTION_COMPETITION_ENABLED === "true" &&
  process.env.NEXT_PUBLIC_NETWORK === "devnet" &&
  DEPLOYED_ID === PROGRAM_ID.toBase58();
export type CompetitionPhase =
  | "prepared"
  | "active"
  | "extracted"
  | "dead"
  | "timedOut";
export type CompetitionCommand =
  | { start: object }
  | { move: { path: number[] } }
  | { enter: { room: number } }
  | { leave: object }
  | { beginChallenge: object }
  | { open: { heal: boolean } }
  | { chooseItem: { slot: number } }
  | { beginExtract: object }
  | { cancelExtract: object }
  | { finishExtract: object }
  | { observe: object };
export type CompetitionEvent = {
  organizer: PublicKey;
  index: BN;
  seed: number[];
  startsAt: BN;
  endsAt: BN;
  rules: number;
  bump: number;
};
export type CompetitionRun = {
  authority: PublicKey;
  event: PublicKey;
  organizer: PublicKey;
  seed: number[];
  rules: number;
  eventStarts: BN;
  eventEnds: BN;
  phase: Record<CompetitionPhase, object>;
  x: number;
  y: number;
  chamber: number;
  arenaX: number;
  arenaY: number;
  hp: number;
  opened: number;
  cursed: boolean;
  items: Item[];
  offer: Item;
  rewards: number[];
  startedAt: BN;
  endedAt: BN;
  lastTick: BN;
  hazardMs: number;
  immuneUntilMs: number;
  lastMoveSecond: BN;
  movesThisSecond: number;
  challengeRoom: number;
  challengeStarted: BN;
  extractStarted: BN;
  nonce: BN;
  sessionSigner: PublicKey;
  sessionExpires: BN;
  banked: number;
  bump: number;
};
export type CompetitionReceipt = {
  event: PublicKey;
  authority: PublicKey;
  run: PublicKey;
  rules: number;
  phase: Record<CompetitionPhase, object>;
  banked: number;
  elapsedMs: number;
  endedAt: BN;
  opened: number;
  bump: number;
};
export type CompetitionSnapshot = {
  address: PublicKey;
  state: CompetitionRun;
  phase: CompetitionPhase;
  delegated: boolean;
  endpoint?: string;
  receipt: CompetitionReceipt | null;
};
export type CompetitionScore = {
  address: PublicKey;
  run: PublicKey;
  authority: PublicKey;
  banked: number;
  elapsedMs: number;
  phase: CompetitionPhase;
};
const pda = (...seeds: Uint8Array[]) =>
  PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
export const competitionRunAddress = (event: PublicKey, player: PublicKey) =>
  pda(Buffer.from("extract-run-v1"), event.toBytes(), player.toBytes());
export const competitionEntryAddress = (event: PublicKey, player: PublicKey) =>
  pda(Buffer.from("extract-entry-v1"), event.toBytes(), player.toBytes());
export const competitionReceiptAddress = (run: PublicKey) =>
  pda(Buffer.from("extract-receipt-v1"), run.toBytes());
export const competitionEventAddress = (organizer: PublicKey, index: BN) =>
  pda(
    Buffer.from("extract-event-v1"),
    organizer.toBytes(),
    index.toArrayLike(Buffer, "le", 8)
  );
export const competitionPhase = (
  value: Record<CompetitionPhase, object>
): CompetitionPhase => {
  const keys = Object.keys(value);
  if (
    keys.length !== 1 ||
    !["prepared", "active", "extracted", "dead", "timedOut"].includes(keys[0])
  )
    throw new Error("Unsupported extraction phase");
  return keys[0] as CompetitionPhase;
};
export function configuredCompetition() {
  if (!competitionEnabled)
    throw new Error("Onchain extraction is not released on this app.");
  if (!process.env.NEXT_PUBLIC_EXTRACTION_EVENT || !process.env.NEXT_PUBLIC_EXTRACTION_ORGANIZER)
    throw new Error("Set the extraction event and organizer before preparing an entry.");
  const event = new PublicKey(process.env.NEXT_PUBLIC_EXTRACTION_EVENT);
  const organizer = new PublicKey(
    process.env.NEXT_PUBLIC_EXTRACTION_ORGANIZER!
  );
  return { event, organizer };
}
export function validateEvent(
  event: CompetitionEvent,
  address: PublicKey,
  organizer: PublicKey
) {
  if (
    event.rules !== 1 ||
    !event.organizer.equals(organizer) ||
    !competitionEventAddress(organizer, event.index).equals(address) ||
    event.seed.length !== 32 ||
    event.endsAt.sub(event.startsAt).ltn(180) ||
    event.endsAt.sub(event.startsAt).gtn(604800)
  )
    throw new Error("Unrecognized competition event");
}
export async function competitionRewards(seed: number[]) {
  if (
    seed.length !== 32 ||
    seed.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  )
    throw new Error("Invalid competition seed");
  return Promise.all(
    ROOMS.map(async (room, id) => {
      const span = room.max - room.min + 1,
        limit = 0x100000000 - (0x100000000 % span);
      for (let counter = 0; counter < 1024; counter++) {
        const bytes = Buffer.concat([
          Buffer.from("hextract:competition:v1"),
          Buffer.from(seed),
          Buffer.from([id, counter & 255, counter >> 8]),
        ]);
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const value = new DataView(digest).getUint32(0, false);
        if (value < limit) return room.min + (value % span);
      }
      throw new Error("Cannot derive competition rewards");
    })
  );
}
export async function competitionEvent(
  wallet: AnchorWallet,
  address: PublicKey,
  organizer: PublicKey
) {
  const event = await readAccount<CompetitionEvent>(
    base,
    wallet,
    address,
    "extractionEvent"
  );
  if (!event) throw new Error("Competition event is not deployed");
  validateEvent(event, address, organizer);
  return event;
}
export async function readCompetition(
  wallet: AnchorWallet,
  event: PublicKey,
  includeReceipt = true
): Promise<CompetitionSnapshot | null> {
  const address = competitionRunAddress(event, wallet.publicKey),
    route = await resolveEr(address);
  const state = await readAccount<CompetitionRun>(
    route.connection || base,
    wallet,
    address,
    "extractionCompetitionRun"
  );
  if (!state) return null;
  if (
    !state.authority.equals(wallet.publicKey) ||
    !state.event.equals(event) ||
    state.rules !== 1
  )
    throw new Error("Wrong extraction run");
  const receipt = includeReceipt
    ? await readAccount<CompetitionReceipt>(
        base,
        wallet,
        competitionReceiptAddress(address),
        "extractionReceipt"
      )
    : null;
  return {
    address,
    state,
    phase: competitionPhase(state.phase),
    delegated: route.delegated,
    endpoint: route.endpoint,
    receipt,
  };
}
export async function buildCompetitionPreparation(
  wallet: AnchorWallet,
  event: PublicKey
) {
  const address = competitionRunAddress(event, wallet.publicKey);
  if (await rpcDeadline(base.getAccountInfo(address, "confirmed")))
    throw new Error(
      "An entry already exists; recover it instead of starting again"
    );
  const p = program(base, wallet);
  const baseMinimum = await rpcDeadline(
    base.getMinimumBalanceForRentExemption(EXTRACTION_RUN_SPACE, "confirmed")
  );
  const rentBuffer = extractionRentBuffer(baseMinimum);
  const transaction = new Transaction().add(
    await p.methods
      .createExtraction()
      .accountsPartial({
        event,
        entry: competitionEntryAddress(event, wallet.publicKey),
        run: address,
        authority: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .instruction()
  );
  if (rentBuffer)
    transaction.add(SystemProgram.transfer({
      fromPubkey: wallet.publicKey,
      toPubkey: address,
      lamports: rentBuffer,
    }));
  transaction.add(
    await p.methods
      .delegateExtraction(event)
      .accountsPartial({ run: address, authority: wallet.publicKey })
      .instruction()
  );
  return transaction;
}
export async function prepareCompetition(
  wallet: AnchorWallet,
  event: PublicKey,
  guard: () => void = () => {}
) {
  const config = configuredCompetition();
  if (!config.event.equals(event)) throw new Error("Wrong configured event");
  const rules = await competitionEvent(wallet, event, config.organizer);
  const slot = await base.getSlot("confirmed");
  const time = await base.getBlockTime(slot);
  if (time === null) throw new Error("Chain time unavailable; retry preparation later");
  assertExtractionSchedule(rules.startsAt.toNumber(), rules.endsAt.toNumber(), time);
  return submit(
    base,
    wallet,
    await buildCompetitionPreparation(wallet, event),
    [],
    guard
  );
}
export async function competitionAction(
  wallet: AnchorWallet,
  snapshot: CompetitionSnapshot,
  command: CompetitionCommand,
  session?: GameSession,
  guard: () => void = () => {}
) {
  const config = configuredCompetition();
  if (!snapshot.state.event.equals(config.event) || !snapshot.state.organizer.equals(config.organizer))
    throw new Error("Wrong configured competition");
  const route = await resolveEr(snapshot.address);
  if (!route.connection)
    throw new Error(
      "Run is not delegated; reconcile before sending gameplay actions"
    );
  if (
    "move" in command &&
    snapshot.state.movesThisSecond + command.move.path.length > 4
  ) {
    let nextWindow = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      guard();
      const slot = await rpcDeadline(route.connection.getSlot("confirmed"));
      const chainSecond = await rpcDeadline(route.connection.getBlockTime(slot));
      if (chainSecond === null)
        throw new Error("Cannot confirm the ER movement clock; recover before moving");
      if (chainSecond > snapshot.state.lastMoveSecond.toNumber()) {
        nextWindow = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!nextWindow)
      throw new Error("The next movement window is not confirmed yet; recover before moving");
  }
  const tx = await program(route.connection, wallet)
    .methods.extractionAction(
      snapshot.state.event,
      snapshot.state.nonce,
      encodeCompetitionCommand(command)
    )
    .accountsPartial({
      run: snapshot.address,
      signer: session?.signer.publicKey ?? wallet.publicKey,
      sessionToken: session?.token ?? PROGRAM_ID,
    })
    .transaction();
  return session
    ? submitSession(route.connection, session, tx, guard)
    : submit(route.connection, wallet, tx, [], guard);
}
/** Anchor's IDL represents Vec<u8> as bytes and requires a Buffer at encoding. */
export function encodeCompetitionCommand(command: CompetitionCommand) {
  return "move" in command
    ? { move: { path: Buffer.from(command.move.path) } }
    : command;
}
export async function competitionSession(
  wallet: AnchorWallet,
  snapshot: CompetitionSnapshot,
  session: GameSession | null,
  guard: () => void = () => {}
) {
  const config = configuredCompetition();
  if (!snapshot.state.event.equals(config.event) || !snapshot.state.organizer.equals(config.organizer))
    throw new Error("Wrong configured competition");
  const route = await resolveEr(snapshot.address);
  const connection = route.connection || base;
  const methods = program(connection, wallet).methods;
  const builder = session
    ? methods.authorizeExtraction(
        snapshot.state.event,
        session.signer.publicKey,
        new BN(session.expiresAt)
      )
    : methods.revokeExtraction(snapshot.state.event);
  return submit(
    connection,
    wallet,
    await builder
      .accountsPartial({ run: snapshot.address, authority: wallet.publicKey })
      .transaction(),
    [],
    guard
  );
}
export async function collectCompetition(
  wallet: AnchorWallet,
  snapshot: CompetitionSnapshot,
  guard: () => void = () => {}
) {
  const config = configuredCompetition();
  if (!snapshot.state.event.equals(config.event) || !snapshot.state.organizer.equals(config.organizer))
    throw new Error("Wrong configured competition");
  if (!["extracted", "dead", "timedOut"].includes(snapshot.phase))
    throw new Error("Run has no final outcome");
  const route = await resolveEr(snapshot.address);
  if (route.connection) {
    // Scheduling is not settlement. Return after this approval and require recovery
    // to observe original ownership before allowing the separate base receipt step.
    const key = extractionStorageKey(snapshot.state.event, wallet.publicKey, "commit", PROGRAM_ID);
    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem(key);
      if (stored) {
        const saved = JSON.parse(stored) as { signature: string; endpoint: string };
        // Resolve the endpoint from the run, never from browser storage.
        const result = await route.connection.getSignatureStatuses([saved.signature], { searchTransactionHistory: true });
        if (!result.value[0]?.err)
          throw new Error("Commit already submitted. Recover until base ownership is restored; do not commit again.");
        window.localStorage.removeItem(key);
      }
    }
    const committingWallet: AnchorWallet = {
      ...wallet,
      signTransaction: async (transaction) => {
        const signed = await wallet.signTransaction(transaction);
        if (typeof window !== "undefined") {
          if (!(signed instanceof Transaction) || !signed.signature) throw new Error("Expected signed commit transaction");
          window.localStorage.setItem(key, JSON.stringify({ signature: utils.bytes.bs58.encode(signed.signature), endpoint: route.endpoint }));
        }
        return signed;
      },
    };
    return submit(
      route.connection,
      committingWallet,
      await program(route.connection, wallet)
        .methods.finalizeExtraction(snapshot.state.event)
        .accountsPartial({ run: snapshot.address, authority: wallet.publicKey })
        .transaction(),
      [],
      guard
    );
  }
  if (typeof window !== "undefined") window.localStorage.removeItem(extractionStorageKey(snapshot.state.event, wallet.publicKey, "commit", PROGRAM_ID));
  const receipt = await readAccount<CompetitionReceipt>(
    base,
    wallet,
    competitionReceiptAddress(snapshot.address),
    "extractionReceipt"
  );
  if (receipt) return null;
  return submit(
    base,
    wallet,
    await program(base, wallet)
      .methods.settleExtraction(snapshot.state.event)
      .accountsPartial({
        run: snapshot.address,
        receipt: competitionReceiptAddress(snapshot.address),
        authority: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .transaction(),
    [],
    guard
  );
}
export function verifyCompetitionScore(
  receipt: CompetitionReceipt,
  address: PublicKey,
  run: CompetitionRun,
  event: CompetitionEvent,
  eventAddress: PublicKey,
  rewards: number[]
): CompetitionScore {
  const runAddress = competitionRunAddress(eventAddress, receipt.authority),
    phase = competitionPhase(receipt.phase);
  const elapsed = run.endedAt.sub(run.startedAt).toNumber() * 1000;
  const items = run.items.filter((i) => i.room !== 255),
    total = items.reduce((sum, i) => sum + i.value, 0);
  if (
    !receipt.event.equals(eventAddress) ||
    !receipt.run.equals(runAddress) ||
    !address.equals(competitionReceiptAddress(runAddress)) ||
    !run.event.equals(eventAddress) ||
    !run.authority.equals(receipt.authority) ||
    !run.organizer.equals(event.organizer) ||
    run.rules !== 1 ||
    receipt.rules !== 1 ||
    competitionPhase(run.phase) !== phase ||
    !["extracted", "dead", "timedOut"].includes(phase) ||
    !Buffer.from(run.seed).equals(Buffer.from(event.seed)) ||
    !run.eventStarts.eq(event.startsAt) ||
    !run.eventEnds.eq(event.endsAt) ||
    run.startedAt.lt(event.startsAt) ||
    run.startedAt.gt(event.endsAt.subn(180)) ||
    elapsed < 0 ||
    elapsed > 180000 ||
    receipt.elapsedMs !== elapsed ||
    !receipt.endedAt.eq(run.endedAt) ||
    receipt.opened !== run.opened ||
    run.opened < 0 ||
    run.opened >= 64 ||
    run.opened.toString(2).replaceAll("0", "").length > 3 ||
    rewards.some((n, i) => n !== run.rewards[i]) ||
    run.rewards.length !== 6 ||
    run.items.length !== 2 ||
    new Set(items.map((i) => i.room)).size !== items.length ||
    items.some(
      (i) =>
        i.room < 0 ||
        i.room >= 6 ||
        !(run.opened & (1 << i.room)) ||
        i.value !== rewards[i.room]
    ) ||
    run.items.some((i) => i.room === 255 && i.value !== 0) ||
    run.banked !== receipt.banked ||
    receipt.banked !== (phase === "extracted" ? total : 0) ||
    run.hp < 0 ||
    run.hp > 100 ||
    (phase === "extracted" && run.hp === 0) ||
    (phase === "dead" && run.hp !== 0) ||
    (phase === "timedOut" && elapsed !== 180000)
  )
    throw new Error("Invalid committed extraction receipt");
  return {
    address,
    run: runAddress,
    authority: receipt.authority,
    phase,
    banked: receipt.banked,
    elapsedMs: elapsed,
  };
}
export const compareCompetitionScores = (
  a: CompetitionScore,
  b: CompetitionScore
) =>
  b.banked - a.banked ||
  a.elapsedMs - b.elapsedMs ||
  (a.run.toBase58() < b.run.toBase58() ? -1 : a.run.equals(b.run) ? 0 : 1);
export async function readCompetitionScores(
  wallet: AnchorWallet,
  eventAddress: PublicKey,
  event: CompetitionEvent,
  connection: Connection = base
) {
  const coder = program(connection, wallet).coder.accounts;
  const accounts = await rpcDeadline(
    connection.getProgramAccounts(PROGRAM_ID, {
      commitment: "confirmed",
      filters: [
        { memcmp: coder.memcmp("extractionReceipt") },
        { memcmp: { offset: 8, bytes: eventAddress.toBase58() } },
      ],
    })
  );
  const rewards = await competitionRewards(event.seed),
    scores: CompetitionScore[] = [];
  for (let offset = 0; offset < accounts.length; offset += 100) {
    const chunk = accounts.slice(offset, offset + 100);
    const receipts = chunk.map((a) => {
      if (!a.account.owner.equals(PROGRAM_ID))
        throw new Error("Receipt is not owned by the game program");
      return coder.decode<CompetitionReceipt>(
        "extractionReceipt",
        a.account.data
      );
    });
    const runs = await rpcDeadline(
      connection.getMultipleAccountsInfo(
        receipts.map((r) => r.run),
        "confirmed"
      )
    );
    for (let i = 0; i < chunk.length; i++) {
      const info = runs[i];
      if (!info?.owner.equals(PROGRAM_ID))
        throw new Error(
          "Committed run is unavailable; retry leaderboard later"
        );
      scores.push(
        verifyCompetitionScore(
          receipts[i],
          chunk[i].pubkey,
          coder.decode<CompetitionRun>("extractionCompetitionRun", info.data),
          event,
          eventAddress,
          rewards
        )
      );
    }
  }
  return scores.sort(compareCompetitionScores);
}

/** Organizer tools construct unsigned transactions; caller owns review and submission. */
export async function buildCompetitionEvent(
  wallet: AnchorWallet,
  index: BN,
  seed: number[],
  startsAt: number,
  endsAt: number
) {
  if (
    seed.length !== 32 ||
    seed.some((n) => !Number.isInteger(n) || n < 0 || n > 255) ||
    !Number.isSafeInteger(startsAt) ||
    !Number.isSafeInteger(endsAt) ||
    endsAt - startsAt < 180 ||
    endsAt - startsAt > 604800
  )
    throw new Error("Invalid competition schedule or seed");
  const event = competitionEventAddress(wallet.publicKey, index);
  return program(base, wallet)
    .methods.createExtractionEvent(
      index,
      seed,
      new BN(startsAt),
      new BN(endsAt)
    )
    .accountsPartial({
      event,
      organizer: wallet.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
}
export async function buildCompetitionRegistration(
  wallet: AnchorWallet,
  event: PublicKey,
  player: PublicKey
) {
  return program(base, wallet)
    .methods.registerExtraction(player)
    .accountsPartial({
      event,
      entry: competitionEntryAddress(event, player),
      organizer: wallet.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
}
export async function readCompetitionRegistration(
  wallet: AnchorWallet,
  event: PublicKey
) {
  const entry = await readAccount<{
    event: PublicKey;
    player: PublicKey;
    consumed: boolean;
  }>(
    base,
    wallet,
    competitionEntryAddress(event, wallet.publicKey),
    "extractionEntry"
  );
  if (!entry) return "unregistered";
  if (!entry.event.equals(event) || !entry.player.equals(wallet.publicKey))
    throw new Error("Wrong event registration");
  return entry.consumed ? "consumed" : "registered";
}
