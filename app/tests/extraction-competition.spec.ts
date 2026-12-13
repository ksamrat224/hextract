import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { BN, Program, type Idl, type AnchorProvider } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, SYSVAR_CLOCK_PUBKEY, SystemInstruction, SystemProgram } from "@solana/web3.js";
import idl from "../src/lib/loot_or_lose.json";
import { base, program } from "../src/lib/chain";
import { BorshInstructionCoder } from "@coral-xyz/anchor";
import {
  competitionRewards,
  competitionEventAddress,
  competitionRunAddress,
  competitionReceiptAddress,
  competitionEntryAddress,
  validateEvent,
  verifyCompetitionScore,
  compareCompetitionScores,
  readCompetitionScores,
  buildCompetitionPreparation,
  extractionRentBuffer,
  EXTRACTION_DELEGATION_RENT_FLOOR,
  encodeCompetitionCommand,
  type CompetitionRun,
  type CompetitionReceipt,
} from "../src/lib/extraction-chain";
import { ROOMS } from "../src/game/extraction-rules";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
const organizer = Keypair.generate().publicKey,
  authority = Keypair.generate().publicKey;
const event = {
  organizer,
  index: new BN(1),
  seed: Array(32).fill(42),
  startsAt: new BN(1000),
  endsAt: new BN(86400),
  rules: 1,
  bump: 1,
};
const address = competitionEventAddress(organizer, event.index),
  runAddress = competitionRunAddress(address, authority),
  receiptAddress = competitionReceiptAddress(runAddress);
const wallet = { publicKey: authority } as AnchorWallet;
test("movement encodes actual direction bytes through the generated IDL", () => {
  const coder = program(base, wallet).coder.instruction;
  const encoded = coder.encode("extractionAction", {
    event: address,
    nonce: new BN(3),
    action: encodeCompetitionCommand({ move: { path: [0, 1, 2, 3] } }),
  });
  expect([...encoded.subarray(-4)]).toEqual([0, 1, 2, 3]);
});
async function fixture() {
  const rewards = await competitionRewards(event.seed);
  const run: CompetitionRun = {
    authority,
    event: address,
    organizer,
    seed: event.seed,
    rules: 1,
    eventStarts: event.startsAt,
    eventEnds: event.endsAt,
    phase: { extracted: {} } as CompetitionRun["phase"],
    x: 14,
    y: 8,
    chamber: 255,
    arenaX: 4,
    arenaY: 1,
    hp: 100,
    opened: 1,
    cursed: false,
    items: [
      { room: 0, value: rewards[0] },
      { room: 255, value: 0 },
    ],
    offer: { room: 255, value: 0 },
    rewards,
    startedAt: new BN(1000),
    endedAt: new BN(1060),
    lastTick: new BN(1060),
    hazardMs: 1000,
    immuneUntilMs: 0,
    lastMoveSecond: new BN(1058),
    movesThisSecond: 1,
    challengeRoom: 255,
    challengeStarted: new BN(0),
    extractStarted: new BN(0),
    nonce: new BN(20),
    sessionSigner: PublicKey.default,
    sessionExpires: new BN(0),
    banked: rewards[0],
    bump: 1,
  };
  const receipt: CompetitionReceipt = {
    event: address,
    authority,
    run: runAddress,
    rules: 1,
    phase: run.phase,
    banked: run.banked,
    elapsedMs: 60000,
    endedAt: run.endedAt,
    opened: run.opened,
    bump: 1,
  };
  return { run, receipt, rewards };
}
test("competition hashing agrees with an independent oracle across seeds and room ranges", async () => {
  for (let value = 0; value < 20; value++) {
    const seed = Array(32).fill(value),
      expected = ROOMS.map((r, id) => {
        const span = r.max - r.min + 1,
          limit = 0x100000000 - (0x100000000 % span);
        for (let counter = 0; counter < 1024; counter++) {
          const bytes = Buffer.alloc(2);
          bytes.writeUInt16LE(counter);
          const draw = createHash("sha256")
            .update("hextract:competition:v1")
            .update(Buffer.from(seed))
            .update(Buffer.from([id]))
            .update(bytes)
            .digest()
            .readUInt32BE();
          if (draw < limit) return r.min + (draw % span);
        }
      });
    expect(await competitionRewards(seed)).toEqual(expected);
  }
  await expect(competitionRewards([1])).rejects.toThrow();
});
test("event identity is organizer and index bound, with one run and entry PDA per event wallet", () => {
  expect(() => validateEvent(event, address, organizer)).not.toThrow();
  for (const bad of [
    { ...event, rules: 2 },
    { ...event, index: new BN(2) },
    { ...event, endsAt: new BN(1001) },
  ])
    expect(() => validateEvent(bad, address, organizer)).toThrow();
  expect(() => validateEvent(event, address, authority)).toThrow();
  expect(competitionRunAddress(address, authority).equals(runAddress)).toBe(
    true
  );
  expect(competitionEntryAddress(address, authority).equals(runAddress)).toBe(
    false
  );
  expect(
    competitionRunAddress(PublicKey.unique(), authority).equals(runAddress)
  ).toBe(false);
});
test("committed receipt verifier rejects fabricated totals, clocks, owners' identities and versions", async () => {
  const { run, receipt, rewards } = await fixture();
  expect(
    verifyCompetitionScore(
      receipt,
      receiptAddress,
      run,
      event,
      address,
      rewards
    ).banked
  ).toBe(rewards[0]);
  const check =
    (r: Partial<CompetitionReceipt> = {}, s: Partial<CompetitionRun> = {}) =>
    () =>
      verifyCompetitionScore(
        { ...receipt, ...r },
        receiptAddress,
        { ...run, ...s },
        event,
        address,
        rewards
      );
  for (const r of [
    { banked: 999 },
    { elapsedMs: 59999 },
    { rules: 2 },
    { event: PublicKey.unique() },
    { authority: PublicKey.unique() },
    { run: PublicKey.unique() },
    { opened: 63 },
  ])
    expect(check(r)).toThrow();
  for (const s of [
    { seed: Array(32).fill(0) },
    { rewards: Array(6).fill(999) },
    { hp: 0 },
    { opened: 63 },
    { startedAt: new BN(900) },
    { eventEnds: new BN(999999) },
    {
      items: [
        { room: 0, value: rewards[0] },
        { room: 0, value: rewards[0] },
      ],
    },
    { banked: 999 },
  ])
    expect(check({}, s)).toThrow();
  const phase = { dead: {} } as CompetitionRun["phase"];
  expect(
    check({ phase, banked: 0 }, { phase, hp: 0, banked: 0 })()
  ).toMatchObject({ phase: "dead", banked: 0 });
  expect(check({ phase, banked: run.banked }, { phase, hp: 0 })).toThrow();
});
test("rankings use program amounts, whole chain seconds and deterministic run address ties", async () => {
  const { run, receipt, rewards } = await fixture(),
    score = verifyCompetitionScore(
      receipt,
      receiptAddress,
      run,
      event,
      address,
      rewards
    );
  const a = { ...score, run: PublicKey.unique() },
    b = { ...score, run: PublicKey.unique() };
  expect(
    compareCompetitionScores(a, { ...b, banked: a.banked + 1 })
  ).toBeGreaterThan(0);
  expect(
    compareCompetitionScores(a, { ...b, elapsedMs: 59000 })
  ).toBeGreaterThan(0);
  expect(compareCompetitionScores(a, b)).toBe(
    a.run.toBase58() < b.run.toBase58() ? -1 : 1
  );
  expect(compareCompetitionScores(a, a)).toBe(0);
});
test("leaderboard reads only committed program-owned runs and refuses delegated or altered accounts", async () => {
  const { run, receipt } = await fixture();
  const coder = new Program(
    idl as Idl,
    { connection: new Connection("http://localhost:8899") } as AnchorProvider
  ).coder.accounts;
  const pid = new PublicKey(idl.address),
    receiptData = await coder.encode("extractionReceipt", receipt),
    runData = await coder.encode("extractionCompetitionRun", run);
  let owner = pid,
    receiptOwner = pid;
  const connection = {
    getProgramAccounts: async (_id: PublicKey, config: { filters: unknown[] }) => {
      expect(config.filters).toEqual([
        { memcmp: coder.memcmp("extractionReceipt") },
        { memcmp: { offset: 8, bytes: address.toBase58() } },
      ]);
      return [
      {
        pubkey: receiptAddress,
        account: { owner: receiptOwner, data: receiptData },
      },
      ];
    },
    getMultipleAccountsInfo: async () => [{ owner, data: runData }],
  } as unknown as Connection;
  expect(
    (await readCompetitionScores(wallet, address, event, connection))[0].banked
  ).toBe(run.banked);
  owner = PublicKey.default;
  await expect(
    readCompetitionScores(wallet, address, event, connection)
  ).rejects.toThrow("Committed run is unavailable");
  owner = pid;
  receiptOwner = PublicKey.default;
  await expect(
    readCompetitionScores(wallet, address, event, connection)
  ).rejects.toThrow("Receipt is not owned");
});
for (const size of [
  { width: 375, height: 667 },
  { width: 768, height: 900 },
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
])
  test(`unreleased competition stays disabled without wallet or local-score submission at ${size.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    let signed = 0;
    page.on("request", (req) => {
      if (req.postData()?.includes("sendTransaction")) signed++;
    });
    await page.goto("/extraction/competition");
    await expect(
      page.getByRole("heading", { name: "Official play is not released" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Prepare entry" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Play local practice" })
    ).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight
      )
    ).toBe(true);
    expect(signed).toBe(0);
  });
test("combined extraction preparation funds the run before delegation and fits a packet", async () => {
  const original = base.getAccountInfo;
  const originalRent = base.getMinimumBalanceForRentExemption;
  base.getAccountInfo = async () => null;
  base.getMinimumBalanceForRentExemption = async () => 1_081_500;
  try {
    const transaction = await buildCompetitionPreparation(wallet, address);
    const coder = new BorshInstructionCoder(idl as Idl);
    expect(
      transaction.instructions.map((ix) => coder.decode(ix.data)?.name)
    ).toEqual(["create_extraction", undefined, "delegate_extraction"]);
    expect(transaction.instructions[1].programId.equals(SystemProgram.programId)).toBe(true);
    const transfer = SystemInstruction.decodeTransfer(transaction.instructions[1]);
    expect(transfer.fromPubkey.equals(authority)).toBe(true);
    expect(transfer.toPubkey.equals(runAddress)).toBe(true);
    expect(Number(transfer.lamports)).toBe(1_052_100);
    transaction.feePayer = authority;
    transaction.recentBlockhash = PublicKey.default.toBase58();
    expect(
      transaction.serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      }).length
    ).toBeLessThanOrEqual(1232);
    base.getAccountInfo = async () => ({} as never);
    await expect(buildCompetitionPreparation(wallet, address)).rejects.toThrow(
      "recover it instead"
    );
  } finally {
    base.getAccountInfo = original;
    base.getMinimumBalanceForRentExemption = originalRent;
  }
});
test("rent buffer is bounded by the observed ER funding floor", () => {
  expect(extractionRentBuffer(EXTRACTION_DELEGATION_RENT_FLOOR)).toBe(0);
  expect(extractionRentBuffer(EXTRACTION_DELEGATION_RENT_FLOOR + 1)).toBe(0);
  expect(() => extractionRentBuffer(0)).toThrow("Cannot verify");
});

async function candidate(
  page: import("@playwright/test").Page,
  options: {
    prepared?: boolean;
    active?: boolean;
    tamper?: boolean;
    connect?: boolean;
  } = {}
) {
  const data = await fixture(),
    eventAddress = competitionEventAddress(organizer, new BN(1));
  // Candidate test config pins a real public organizer; every RPC is intercepted.
  const pinnedOrganizer = new PublicKey(
    "FcrKifd5HL356zXZ8agnsMSyLdFZgox65Jxe4JTC3avr"
  );
  const pinnedEvent = competitionEventAddress(pinnedOrganizer, new BN(1));
  const runKey = competitionRunAddress(pinnedEvent, authority),
    receiptKey = competitionReceiptAddress(runKey);
  const e = { ...event, organizer: pinnedOrganizer };
  const r = {
    ...data.run,
    event: pinnedEvent,
    organizer: pinnedOrganizer,
    ...(options.active
      ? {
          phase: { active: {} },
          startedAt: new BN(Math.floor(Date.now() / 1000) - 30),
          endedAt: new BN(0),
        }
      : {}),
    ...(options.prepared
      ? {
          phase: { prepared: {} },
          startedAt: new BN(0),
          endedAt: new BN(0),
          items: [
            { room: 255, value: 0 },
            { room: 255, value: 0 },
          ],
          opened: 0,
          banked: 0,
        }
      : {}),
  };
  const receipt = {
    ...data.receipt,
    event: pinnedEvent,
    run: runKey,
    ...(options.tamper ? { banked: 999 } : {}),
  };
  const pid = new PublicKey(idl.address),
    coder = new Program(
      idl as Idl,
      { connection: new Connection("http://localhost:8899") } as AnchorProvider
    ).coder.accounts;
  const account = async (name: string, value: object) => ({
    owner: pid.toBase58(),
    data: [(await coder.encode(name, value)).toString("base64"), "base64"],
    executable: false,
    lamports: 10000000,
    rentEpoch: 0,
    space: 512,
  });
  const eventInfo = await account("extractionEvent", e),
    runInfo = await account("extractionCompetitionRun", r),
    receiptInfo = await account("extractionReceipt", receipt);
  let uploads = 0;
  await page.route("https://**magicblock.app/**", async (route) => {
    const req = route.request().postDataJSON(),
      method = req.method,
      params = req.params ?? [];
    let result: unknown = null;
    if (method === "getDelegationStatus")
      result = {
        isDelegated: !!(options.prepared || options.active),
        fqdn:
          options.prepared || options.active
            ? "https://devnet-as.magicblock.app/"
            : undefined,
      };
    else if (method === "getAccountInfo")
      result = {
        context: { slot: 100 },
        value:
          params[0] === SYSVAR_CLOCK_PUBKEY.toBase58()
            ? {
                owner: "Sysvar1111111111111111111111111111111111111",
                executable: false,
                lamports: 1,
                rentEpoch: 0,
                data: [(() => {
                  const data = Buffer.alloc(40);
                  data.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000)), 32);
                  return data.toString("base64");
                })(), "base64"],
              }
            : params[0] === pinnedEvent.toBase58()
            ? eventInfo
            : params[0] === runKey.toBase58()
            ? runInfo
            : params[0] === receiptKey.toBase58() &&
              !(options.prepared || options.active)
            ? receiptInfo
            : null,
      };
    else if (method === "getMultipleAccounts")
      result = { context: { slot: 100 }, value: [runInfo] };
    else if (method === "getProgramAccounts")
      result =
        options.prepared || options.active
          ? []
          : [{ pubkey: receiptKey.toBase58(), account: receiptInfo }];
    else if (method === "getLatestBlockhash")
      result = {
        context: { slot: 100 },
        value: {
          blockhash: PublicKey.default.toBase58(),
          lastValidBlockHeight: 500,
        },
      };
    else if (method === "simulateTransaction")
      result = {
        context: { slot: 100 },
        value: {
          err: null,
          logs: [],
          unitsConsumed: 120000,
          accounts: null,
          returnData: null,
        },
      };
    else if (method === "sendTransaction") {
      uploads++;
      throw new Error("Test must not broadcast");
    }
    await route.fulfill({ json: { jsonrpc: "2.0", id: req.id, result } });
  });
  await page.addInitScript(
    ({ address, bytes }) => {
      const a = {
        address,
        publicKey: new Uint8Array(bytes),
        chains: ["solana:devnet"],
        features: ["solana:signTransaction"],
      };
      const listeners = new Set<(value: object) => void>();
      const wallet = {
        version: "1.0.0",
        name: "Competition Fixture",
        icon: "data:image/svg+xml;base64,PHN2Zy8+",
        chains: ["solana:devnet"],
        accounts: [] as (typeof a)[],
        features: {
          "standard:connect": {
            version: "1.0.0",
            connect: async () => {
              wallet.accounts = [a];
              return { accounts: wallet.accounts };
            },
          },
          "standard:disconnect": {
            version: "1.0.0",
            disconnect: async () => {
              wallet.accounts = [];
              listeners.forEach((fn) => fn({ accounts: [] }));
            },
          },
          "standard:events": {
            version: "1.0.0",
            on: (_: string, fn: (value: object) => void) => {
              listeners.add(fn);
              return () => listeners.delete(fn);
            },
          },
          "solana:signTransaction": {
            version: "1.0.0",
            supportedTransactionVersions: ["legacy", 0],
            signTransaction: async () => {
              throw new Error("User rejected the request");
            },
          },
        },
      };
      window.addEventListener("wallet-standard:app-ready", ((ev: CustomEvent) =>
        ev.detail.register(wallet)) as EventListener);
      window.dispatchEvent(
        new CustomEvent("wallet-standard:register-wallet", {
          detail: ({ register }: { register: (wallet: unknown) => void }) =>
            register(wallet),
        })
      );
    },
    { address: authority.toBase58(), bytes: Array.from(authority.toBytes()) }
  );
  await page.goto("http://localhost:3102/extraction/competition");
  if (options.connect === false)
    return { uploads: () => uploads, runKey, eventAddress };
  await page.getByRole("button", { name: "Run menu", exact: true }).click();
  await page.getByRole("button", { name: /Select Wallet/ }).click();
  await page.getByRole("button", { name: /Competition Fixture/ }).click();
  const connect = page.getByRole("button", { name: /Connect$/ });
  if (await connect.count()) await connect.click();
  return { uploads: () => uploads, runKey, eventAddress };
}
test("candidate displays only committed program totals despite edited local records", async ({
  page,
}) => {
  const f = await candidate(page);
  await expect(
    page.getByRole("heading", { name: "Base receipt confirmed" })
  ).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem(
      "hextract:extraction:records:v1",
      JSON.stringify({ version: 1, runs: [{ banked: 999999 }] })
    )
  );
  await page.getByRole("button", { name: "Run menu", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Onchain run menu" });
  await dialog.getByRole("tab", { name: "Event & results" }).click();
  await expect(dialog.getByText(/gold · 1:00.000/)).toBeVisible();
  await expect(dialog).not.toContainText("999999");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Run menu", exact: true })
  ).toBeFocused();
  expect(f.uploads()).toBe(0);
});
test("candidate refuses altered receipt totals instead of showing an accepted ranking", async ({
  page,
}) => {
  const f = await candidate(page, { tamper: true });
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Invalid committed extraction receipt"
  );
  expect(f.uploads()).toBe(0);
});
test("rejected session approval remains recoverable and stores no private signer", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const f = await candidate(page, { prepared: true });
  await expect(
    page.getByRole("heading", { name: "Entry prepared" })
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Authorize gameplay session" })
    .click();
  await page
    .getByRole("dialog", { name: "Onchain run menu" })
    .getByRole("button", { name: "Authorize gameplay session", exact: true })
    .click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "rejected"
  );
  expect(f.uploads()).toBe(0);
  await expect(
    page.getByRole("button", { name: "Recover / refresh entry" })
  ).toBeEnabled();
  const stored = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith("hextract:competition:v1:devnet:") && key.endsWith(":session"))
      .map((key) => JSON.parse(localStorage.getItem(key)!))
  );
  expect(stored).toHaveLength(1);
  expect(Object.keys(stored[0]).sort()).toEqual([
    "expiresAt",
    "signer",
    "token",
  ]);
  await page.reload();
  await page.getByRole("button", { name: "Run menu", exact: true }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Onchain run menu" })
      .getByRole("button", { name: /Connect|Select Wallet/ })
  ).toBeVisible();
  expect(pageErrors.filter((message) => /hydration/i.test(message))).toEqual(
    []
  );
});

test("release gates keep ER updates distinct from base receipts", async () => {
  const { extractionReleaseStage, assertExtractionStage } = await import(
    "../scripts/extraction-release"
  );
  const { run, receipt } = await fixture();
  const settled = {
    address: runAddress,
    state: run,
    phase: "extracted" as const,
    delegated: false,
    receipt,
  };
  const er = {
    ...settled,
    phase: "active" as const,
    state: { ...run, phase: { active: {} } as CompetitionRun["phase"] },
    delegated: true,
    endpoint: "https://devnet-as.magicblock.app/",
    receipt: null,
  };
  expect(extractionReleaseStage(["--stage=er"])).toBe("er");
  expect(extractionReleaseStage(["--stage=settled"])).toBe("settled");
  for (const args of [
    [],
    ["--stage=unknown"],
    ["--stage=er", "--stage=settled"],
  ])
    expect(() => extractionReleaseStage(args)).toThrow();
  expect(() => assertExtractionStage("er", er)).not.toThrow();
  expect(() => assertExtractionStage("settled", settled)).not.toThrow();
  expect(() => assertExtractionStage("er", settled)).toThrow();
  expect(() => assertExtractionStage("settled", er)).toThrow();
  expect(() =>
    assertExtractionStage("er", { ...er, phase: "prepared" })
  ).toThrow();
  expect(() =>
    assertExtractionStage("er", { ...er, state: { ...er.state, rules: 2 } })
  ).toThrow();
});

for (const viewport of [
  { width: 375, height: 667 },
  { width: 768, height: 900 },
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
  { width: 1920, height: 1080 },
]) {
  test(`candidate active layout keeps the board and recovery accessible at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await candidate(page, { active: true });
    await expect(
      page.getByRole("heading", { name: "Explore the dungeon" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Run menu", exact: true }).click();
    const recovery = page.getByRole("button", {
      name: "Recover / refresh entry",
    });
    await recovery.scrollIntoViewIfNeeded();
    await expect(recovery).toBeVisible();
    await page.keyboard.press("Escape");
    const primary = page.locator(".competition-objective .extract-primary");
    await expect(primary).toBeVisible();
    const primaryBounds = await primary.boundingBox();
    expect(primaryBounds!.y + primaryBounds!.height).toBeLessThanOrEqual(
      viewport.height
    );
    const canvas = page.locator(".game-canvas canvas");
    await expect(canvas).toBeVisible();
    const bounds = await canvas.boundingBox();
    expect(bounds!.height).toBeGreaterThan(120);
    if (viewport.width === 375)
      expect(bounds!.width).toBeGreaterThanOrEqual(300);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight
      )
    ).toBe(true);
    await page.screenshot({
      path: `/tmp/hextract-competition-${viewport.width}.png`,
    });
  });
}

test("wallet selector remains usable inside the run menu and Escape restores focus", async ({
  page,
}) => {
  const f = await candidate(page, { connect: false });
  await page.getByRole("button", { name: "Run menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Onchain run menu" });
  const select = menu.getByRole("button", {
    name: "Select Wallet",
    exact: true,
  });
  await select.click();
  const selector = menu.locator(".wallet-adapter-modal");
  await expect(selector).toBeVisible();
  await expect(
    selector.getByRole("button", { name: /Competition Fixture/ })
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(selector).toBeHidden();
  await expect(menu).toBeVisible();
  await expect(select).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Run menu", exact: true })
  ).toBeFocused();
  expect(f.uploads()).toBe(0);
});

test("a resumed run can check its outcome without creating or funding another session", async ({
  page,
}) => {
  const f = await candidate(page, { active: true });
  await expect(
    page.getByRole("heading", { name: "Explore the dungeon" })
  ).toBeVisible();
  await page.getByRole("button", { name: "Run menu", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Onchain run menu" });
  await menu
    .getByRole("button", { name: "Check outcome with wallet", exact: true })
    .click();
  await expect(menu.getByRole("alert")).toContainText("rejected");
  expect(f.uploads()).toBe(0);
  const metadata = await page.evaluate(() =>
    Object.keys(localStorage).filter((key) =>
      key.startsWith("hextract:competition:v1:devnet:") && key.endsWith(":session")
    )
  );
  expect(metadata).toEqual([]);
});
