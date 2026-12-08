"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  WalletModalProvider,
  useWalletModal,
} from "@solana/wallet-adapter-react-ui";
import { useAnchorWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { extractionStage, extractionStorageKey } from "../lib/extraction-recovery";
import { PROGRAM_ID } from "../lib/chain";
import {
  base,
  buildGameSession,
  isGameSessionReady,
  submit,
  revokeGameSession,
  pendingSubmission,
  submissionStatus,
  clearPendingSubmission,
  type GameSession,
} from "../lib/chain";
import {
  competitionEnabled,
  competitionRewards,
  verifyCompetitionScore,
  competitionReceiptAddress,
  configuredCompetition,
  competitionEvent,
  readCompetition,
  readCompetitionRegistration,
  readCompetitionScores,
  prepareCompetition,
  competitionAction,
  competitionSession,
  collectCompetition,
  type CompetitionEvent,
  type CompetitionSnapshot,
  type CompetitionScore,
  type CompetitionCommand,
} from "../lib/extraction-chain";
const CompetitionWalletCard = dynamic(
  () => import("./HuntWalletCard").then((module) => module.HuntWalletCard),
  { ssr: false, loading: () => <p>Loading wallet controls…</p> }
);
import { PhaserBoard } from "./PhaserBoard";
import { INITIAL_DEMO, distance, type Direction } from "./model";
import { QUESTS } from "./hunt-rules";
import { ROOMS, EXTRACTION_PORTAL } from "./extraction-rules";
import { CHAMBERS } from "./extraction-chambers";
import { SLIME_PATH, SPIKE_TILE } from "./extraction-hazards";
import { formatDuration } from "./ExtractionRecords";
import { appendCompetitionMove, MAX_COMPETITION_MOVE_BATCH } from "./extraction-competition-movement";

type PublicSession = { token: string; signer: string; expiresAt: number };
const short = (key: PublicKey) =>
  `${key.toBase58().slice(0, 4)}…${key.toBase58().slice(-4)}`;
const explorer = (key: PublicKey) =>
  `https://explorer.solana.com/address/${key.toBase58()}?cluster=devnet`;
export function ExtractionCompetition() {
  const wallet = useAnchorWallet();
  return (
    <WalletModalProvider container="#competition-wallet-overlay">
      <CompetitionRuntime
        key={wallet?.publicKey.toBase58() ?? "disconnected"}
      />
    </WalletModalProvider>
  );
}
function CompetitionRuntime() {
  const { visible: walletSelectorVisible } = useWalletModal();
  const hadWalletSelector = useRef(false);
  const wallet = useAnchorWallet();
  const [commitPending, setCommitPending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [registration, setRegistration] = useState("unregistered");
  const [menuTab, setMenuTab] = useState<"session" | "results">("session");
  const [event, setEvent] = useState<CompetitionEvent | null>(null),
    [snapshot, setSnapshot] = useState<CompetitionSnapshot | null>(null),
    [scores, setScores] = useState<CompetitionScore[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [now, setNow] = useState(0),
    [uncertain, setUncertain] = useState(false),
    [session, setSession] = useState<GameSession>(),
    [metadata, setMetadata] = useState<PublicSession | null>(null);
  const refreshCount = useRef(0);
  const queuedMove = useRef<{ context: string; path: Direction[] } | null>(null);
  const moveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveContext = useRef("");
  const lock = useRef(false),
    identity = wallet?.publicKey.toBase58() ?? "",
    context = useRef(identity);
  useEffect(() => {
    context.current = identity;
    return () => {
      context.current = "";
    };
  }, [identity]);
  const built = useRef<Awaited<ReturnType<typeof buildGameSession>> | null>(
      null
    ),
    signingBlocked = useRef(false);
  const encounter = useRef<HTMLDialogElement>(null),
    leaderboard = useRef<HTMLDialogElement>(null),
    leaderboardTrigger = useRef<HTMLButtonElement>(null),
    encounterTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (walletSelectorVisible) {
      hadWalletSelector.current = true;
      timer = setTimeout(
        () =>
          leaderboard.current
            ?.querySelector<HTMLButtonElement>(".wallet-adapter-modal button")
            ?.focus(),
        0
      );
    } else if (hadWalletSelector.current) {
      hadWalletSelector.current = false;
      timer = setTimeout(
        () =>
          leaderboard.current
            ?.querySelector<HTMLButtonElement>(".wallet-adapter-button")
            ?.focus(),
        0
      );
    }
    return () => clearTimeout(timer);
  }, [walletSelectorVisible]);
  const config = useMemo(() => {
    try {
      return competitionEnabled ? configuredCompetition() : null;
    } catch {
      return null;
    }
  }, []);
  const sessionKey =
    config && identity
      ? extractionStorageKey(config.event, wallet!.publicKey, "session", PROGRAM_ID)
      : null;
  const guard = () => {
    if (context.current !== identity)
      throw new Error("Wallet changed. Recover with the original wallet.");
  };
  const remember = (value: PublicSession | null) => {
    setMetadata(value);
    if (sessionKey) {
      try {
        if (value) localStorage.setItem(sessionKey, JSON.stringify(value));
        else localStorage.removeItem(sessionKey);
        if (config) localStorage.removeItem(`hextract:competition:session:${config.event}:${identity}`);
      } catch {
        setMessage(
          "Session metadata could not be saved. Runtime authorization remains visible onchain."
        );
      }
    }
  };
  const refresh = useCallback(
    async (withScores = false) => {
      if (!wallet || !config) return;
      const address = wallet.publicKey.toBase58();
      const ticket = ++refreshCount.current;
      const e = await competitionEvent(wallet, config.event, config.organizer);
      const current = await readCompetition(wallet, config.event);
      const entry = await readCompetitionRegistration(wallet, config.event);
      if (current?.receipt)
        verifyCompetitionScore(
          current.receipt,
          competitionReceiptAddress(current.address),
          current.state,
          e,
          config.event,
          await competitionRewards(e.seed)
        );
      const rows = withScores
        ? await readCompetitionScores(wallet, config.event, e)
        : null;
      let recoveredSession: PublicSession | null = null;
      if (current && !current.state.sessionSigner.equals(PublicKey.default)) {
        const { SessionTokenManager } = await import(
          "@magicblock-labs/gum-sdk"
        );
        const manager = new SessionTokenManager(wallet, base);
        const token = PublicKey.findProgramAddressSync(
          [
            Buffer.from("session_token_v2"),
            PROGRAM_ID.toBuffer(),
            current.state.sessionSigner.toBuffer(),
            wallet.publicKey.toBuffer(),
          ],
          manager.program.programId
        )[0];
        recoveredSession = {
          token: token.toBase58(),
          signer: current.state.sessionSigner.toBase58(),
          expiresAt: current.state.sessionExpires.toNumber(),
        };
      }
      if (context.current !== address || ticket !== refreshCount.current)
        return;
      if (recoveredSession) {
        setMetadata(recoveredSession);
        try {
          localStorage.setItem(
            extractionStorageKey(config.event, wallet.publicKey, "session", PROGRAM_ID),
            JSON.stringify(recoveredSession)
          );
        } catch {
          /* Runtime authorization still permits wallet revocation. */
        }
      }
      const commitKey = extractionStorageKey(config.event, wallet.publicKey, "commit", PROGRAM_ID);
      const savedCommit = localStorage.getItem(commitKey);
      if (savedCommit && current && !current.delegated) localStorage.removeItem(commitKey);
      setCommitPending(!!savedCommit && (!current || current.delegated));
      setRegistration(entry);
      setEvent(e);
      setSnapshot(current);
      if (rows) setScores(rows);
      setUncertain(!!pendingSubmission(wallet.publicKey));
    },
    [wallet, config]
  );
  const refreshActiveRun = useCallback(async (previousNonce?: number) => {
    if (!wallet || !config) return;
    const address = wallet.publicKey.toBase58();
    const ticket = ++refreshCount.current;
    let current = await readCompetition(wallet, config.event, false);
    if (previousNonce !== undefined) {
      for (let attempt = 0; current?.state.nonce.toNumber() === previousNonce && attempt < 3; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        current = await readCompetition(wallet, config.event, false);
      }
    }
    if (context.current !== address || ticket !== refreshCount.current) return;
    if (!current || current.phase !== "active" || !current.delegated) {
      await refresh();
      return;
    }
    if (previousNonce !== undefined && current.state.nonce.toNumber() <= previousNonce)
      throw new Error("Confirmed action is not visible yet. Recover the run before another action.");
    setSnapshot(current);
    setUncertain(!!pendingSubmission(wallet.publicKey));
  }, [wallet, config, refresh]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSnapshot(null);
      setEvent(null);
      setScores([]);
      setSession(undefined);
      built.current = null;
      signingBlocked.current = false;
      setError("");
      setMessage("");
      setMetadata(null);
      setUncertain(false);
      encounter.current?.close();
      leaderboard.current?.close();
      if (sessionKey) {
        try {
          const raw = localStorage.getItem(sessionKey) ?? (config ? localStorage.getItem(`hextract:competition:session:${config.event}:${identity}`) : null);
          if (raw) {
            const m = JSON.parse(raw);
            new PublicKey(m.token);
            new PublicKey(m.signer);
            if (Number.isSafeInteger(m.expiresAt)) setMetadata(m);
          }
        } catch {
          /* Public metadata is optional; onchain authorization remains authoritative. */
        }
      }
      if (wallet && config)
        void refresh(true).catch((e) => {
          if (context.current === identity) setError(String(e));
        });
    }, 0);
    return () => clearTimeout(timer);
  }, [identity, sessionKey, wallet, config, refresh]);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (!snapshot?.delegated && !commitPending) return;
    const timer = setInterval(() => {
      if (!lock.current)
        void refreshActiveRun().catch((e) => {
          if (context.current === identity) setError(String(e));
        });
    }, 1500);
    return () => clearInterval(timer);
  }, [snapshot?.delegated, commitPending, refreshActiveRun, identity]);
  const work = async (fn: () => Promise<unknown>, success: string, activeAction = false) => {
    if (lock.current || !wallet) return;
    if (moveTimer.current) clearTimeout(moveTimer.current);
    moveTimer.current = null;
    queuedMove.current = null;
    const address = identity;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("Checking transaction state…");
    try {
      ++refreshCount.current;
      if (pendingSubmission(wallet.publicKey)) {
        setUncertain(true);
        throw new Error(
          "A signed transaction needs recovery before another approval."
        );
      }
      await fn();
      guard();
      if (activeAction && snapshot) await refreshActiveRun(snapshot.state.nonce.toNumber());
      else await refresh();
      guard();
      setMessage(success);
    } catch (e) {
      if (context.current === address) {
        setError(String(e));
        setMessage("");
        try {
          setUncertain(!!pendingSubmission(wallet.publicKey));
        } catch {
          setUncertain(true);
        }
      }
    } finally {
      lock.current = false;
      if (context.current === address) setBusy(false);
    }
  };
  const send = (command: CompetitionCommand, close = false) =>
    work(async () => {
      if (!wallet || !snapshot)
        throw new Error("Recover the current run first");
      const activeSession =
        !signingBlocked.current &&
        session &&
        session.expiresAt > Math.floor(Date.now() / 1000) &&
        snapshot.state.sessionSigner.equals(session.signer.publicKey)
          ? session
          : undefined;
      if (!activeSession)
        throw new Error(
          "Authorize a gameplay session before playing; movement never opens wallet popups."
        );
      await competitionAction(wallet, snapshot, command, activeSession, guard);
      guard();
      if (close) encounter.current?.close();
    }, "Action confirmed on the current runtime.", true);
  const authorize = () =>
    work(async () => {
      if (!wallet || !snapshot) throw new Error("Prepare an entry first");
      if (
        (!snapshot.state.sessionSigner.equals(PublicKey.default) &&
          (!built.current ||
            !snapshot.state.sessionSigner.equals(
              built.current.session.signer.publicKey
            ))) ||
        (!built.current && metadata)
      )
        throw new Error(
          "End the previous runtime session and close its token before creating a new key. Recover any uncertain transaction first."
        );
      let draft = built.current;
      if (draft && draft.session.expiresAt <= Math.floor(Date.now() / 1000)) {
        const token = await base.getAccountInfo(draft.session.token, "confirmed");
        guard();
        if (token) throw new Error("Expired session still has a token. End the session and close its token before renewal.");
      }
      if (!draft || draft.session.expiresAt <= Math.floor(Date.now() / 1000)) {
        draft = await buildGameSession(wallet);
        guard();
        built.current = draft;
        remember({
          token: draft.session.token.toBase58(),
          signer: draft.session.signer.publicKey.toBase58(),
          expiresAt: draft.session.expiresAt,
        });
      }
      if (!(await isGameSessionReady(wallet, draft.session))) {
        setMessage(
          "Approval 1 of 2: session funding (0.002 devnet SOL, plus rent and fees)."
        );
        await submit(
          base,
          wallet,
          draft.transaction,
          [draft.session.signer],
          guard
        );
      }
      guard();
      setMessage(
        "Approval 2 of 2: authorize this key on the run’s current runtime."
      );
      await competitionSession(wallet, snapshot, draft.session, guard);
      guard();
      signingBlocked.current = false;
      setSession(draft.session);
    }, "Gameplay session authorized for this run. Keys stay in memory.");
  const endSession = () => {
    signingBlocked.current = true;
    setSession(undefined);
    void work(async () => {
      if (!wallet || !snapshot) return;
      await competitionSession(wallet, snapshot, null, guard);
    }, "Run authorization removed. Close the base token separately.");
  };
  const recover = async () => {
    if (lock.current || !wallet) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const pending = pendingSubmission(wallet.publicKey);
      if (pending) {
        const status = await submissionStatus(pending);
        guard();
        if (status === "pending")
          throw new Error(
            "Transaction is still uncertain. Keep this entry; do not start again."
          );
        clearPendingSubmission(wallet.publicKey);
      }
      await refresh(true);
      guard();
      setUncertain(false);
      setMessage("Recovered the same onchain entry.");
    } catch (e) {
      if (context.current === identity) setError(String(e));
    } finally {
      lock.current = false;
      if (context.current === identity) setBusy(false);
    }
  };
  const state = snapshot?.state,
    active = snapshot?.phase === "active",
    chamber =
      state && state.chamber !== 255 ? CHAMBERS[state.chamber] : undefined;
  const near =
    state && !chamber
      ? QUESTS.find(
          (q) => distance(state, q) <= 1 && !(state.opened & (1 << q.id))
        )
      : undefined;
  const atObject =
    !!state &&
    !!chamber &&
    distance(state, chamber.encounter) <= 1 &&
    !(state.opened & (1 << chamber.id));
  const atReturn =
    !!state && !!chamber && distance(state, chamber.entrance) <= 1;
  const atPortal =
    !!state && !chamber && distance(state, EXTRACTION_PORTAL) <= 1;
  const canSign =
    !!session &&
    session.expiresAt * 1000 > now &&
    !!state?.sessionSigner.equals(session.signer.publicKey);
  const disabled = busy || uncertain || !canSign;
  const movementIdentity = `${identity}:${snapshot?.address.toBase58() ?? ""}:${state?.nonce.toString() ?? ""}:${snapshot?.endpoint ?? ""}`;
  useEffect(() => {
    moveContext.current = movementIdentity;
    return () => {
      moveContext.current = "";
      if (moveTimer.current) clearTimeout(moveTimer.current);
      moveTimer.current = null;
      queuedMove.current = null;
    };
  }, [movementIdentity]);
  const flushMove = () => {
    const pending = queuedMove.current;
    queuedMove.current = null;
    if (moveTimer.current) clearTimeout(moveTimer.current);
    moveTimer.current = null;
    if (pending?.context !== moveContext.current || disabled || lock.current || !active || document.querySelector("dialog[open]")) return;
    void send({ move: { path: pending.path } });
  };
  const move = (direction: Direction) => {
    if (disabled || lock.current || !active || !state || document.querySelector("dialog[open]")) return;
    const current = queuedMove.current?.context === movementIdentity ? queuedMove.current.path : [];
    const path = appendCompetitionMove(state.x, state.y, state.chamber, current, direction);
    if (path.length === current.length) return;
    queuedMove.current = { context: movementIdentity, path };
    setMessage(`Walking ${path.length} ${path.length === 1 ? "tile" : "tiles"}…`);
    if (moveTimer.current) clearTimeout(moveTimer.current);
    moveTimer.current = path.length === MAX_COMPETITION_MOVE_BATCH ? null : setTimeout(flushMove, 160);
    if (path.length === MAX_COMPETITION_MOVE_BATCH) flushMove();
  };
  const interact = () => {
    if (disabled || !active || document.querySelector("dialog[open]")) return;
    if (queuedMove.current) { flushMove(); return; }
    if (atReturn) void send({ leave: {} });
    else if (atObject || state?.offer.room !== 255)
      encounter.current?.showModal();
    else if (near) void send({ enter: { room: near.id } });
  };
  const terminal =
    !!snapshot && ["extracted", "dead", "timedOut"].includes(snapshot.phase);
  const remaining =
    active && state
      ? Math.max(
          0,
          Math.min(
            180,
            180 - Math.floor(now / 1000 - state.startedAt.toNumber())
          )
        )
      : terminal && state
      ? Math.max(0, 180 - state.endedAt.sub(state.startedAt).toNumber())
      : 180;
  const board = {
    ...INITIAL_DEMO,
    x: state?.x ?? 1,
    y: state?.y ?? 1,
    hp: state?.hp ?? 100,
    opened: state?.opened ?? 0,
    secondsLeft: remaining,
    outcome: active ? ("active" as const) : ("escaped" as const),
  };
  const h = state?.hazardMs ?? 0,
    step = state && state.lastTick.sub(state.startedAt).gten(90) ? 650 : 900,
    rest = step === 650 ? 1600 : 2400;
  const hazard =
    state && !chamber
      ? {
          slime: SLIME_PATH[Math.floor(h / step) % 6],
          next: SLIME_PATH[(Math.floor(h / step) + 1) % 6],
          spike: SPIKE_TILE,
          hit: undefined,
          phase:
            h % (rest + 1800) < rest
              ? ("Resting" as const)
              : h % (rest + 1800) < rest + 1200
              ? ("Warning" as const)
              : ("Active" as const),
        }
      : undefined;
  const openEncounter = () => encounter.current?.showModal();
  const stage = extractionStage({ registered: registration === "registered", snapshot, canSign, uncertain, commitPending });
  const status = stage === "commitPending" ? "Commit accepted · awaiting Solana" : stage === "delegation" ? "Entry prepared · awaiting ER delegation" : snapshot?.receipt
    ? "Base receipt confirmed"
    : terminal
    ? snapshot.delegated
      ? "Result ready to commit"
      : "Result committed · create receipt"
    : active
    ? "Explore the dungeon"
    : snapshot
    ? "Entry prepared"
    : "Registered entry required";
  const openMenu = (tab: "session" | "results" = "session") => {
    setMenuTab(tab);
    setMenuOpen(true);
    leaderboard.current?.showModal();
  };
  const primary = () => {
    if (error || uncertain) {
      openMenu();
      return;
    }
    if (!wallet || !event) {
      openMenu();
      return;
    }
    if (stage === "commitPending" || stage === "delegation") { void recover(); return; }
    if (!snapshot) {
      if (registration !== "registered") {
        openMenu();
        return;
      }
      void work(async () => {
        await prepareCompetition(wallet, config!.event, guard);
      }, "Entry prepared. Recover until its ER route is available.");
      return;
    }
    if (terminal) {
      if (snapshot.receipt) {
        openMenu("results");
        return;
      }
      void work(
        () => collectCompetition(wallet, snapshot, guard),
        snapshot.delegated
          ? "Commit scheduled. Recover until base ownership is restored."
          : "Base receipt submitted."
      );
      return;
    }
    if (!canSign) {
      openMenu();
      return;
    }
    if (snapshot.phase === "prepared") {
      void send({ start: {} });
      return;
    }
    if (state?.offer.room !== 255 || atObject) {
      openEncounter();
      return;
    }
    if (atPortal) {
      void send(
        state!.extractStarted.gtn(0)
          ? { finishExtract: {} }
          : { beginExtract: {} }
      );
      return;
    }
    interact();
  };
  const primaryLabel =
    error || uncertain
      ? "Review recovery"
      : !wallet
      ? "Connect wallet"
      : !event
      ? "Check connection"
      : !snapshot
      ? registration === "registered"
        ? "Prepare entry"
        : "View registration"
      : stage === "commitPending" || stage === "delegation"
      ? "Check propagation"
      : terminal
      ? snapshot.receipt
        ? "View confirmed result"
        : snapshot.delegated
        ? "Commit result to Solana"
        : "Confirm base receipt"
      : !canSign
      ? "Authorize gameplay session"
      : snapshot.phase === "prepared"
      ? "Start registered run"
      : state?.offer.room !== 255
      ? "Choose inventory"
      : atReturn
      ? "Return to arena"
      : atObject
      ? "Inspect encounter"
      : near
      ? "Enter chamber"
      : atPortal
      ? state!.extractStarted.gtn(0)
        ? "Finish extraction"
        : "Begin extraction"
      : "Explore";
  return (
    <main className="extraction-shell extraction-competition" aria-busy={busy} data-run-nonce={state?.nonce.toString()}
      data-run-x={state?.x}
      data-run-y={state?.y}
      data-run-chamber={state?.chamber}
      data-run-phase={snapshot?.phase}>
      <header className="extraction-header">
        <div>
          <span className="extraction-kicker">HEXTRACT · DEVNET</span>
          <h1>Onchain extraction</h1>
        </div>
        <Link className="extraction-back" href="/extraction">
          ← Local practice
        </Link>
      </header>
      {!config ? (
        <section className="extraction-panel competition-unavailable">
          <h2>Official play is not released</h2>
          <p>
            The onchain extraction upgrade and its ER lifecycle need live
            verification before entry can open. Local scores cannot be submitted
            as verified results.
          </p>
          <p>No entry fee, prize or mainnet transaction is available.</p>
          <Link className="extraction-back" href="/extraction">
            Play local practice
          </Link>
        </section>
      ) : (
        <>
          <div className="extraction-intro">
            <span>Registered devnet prototype · demo gold · no cash value</span>
            <button ref={leaderboardTrigger} onClick={() => openMenu()}>
              Run menu
            </button>
          </div>
          <section className="extraction-stats" aria-label="Competition status">
            <div>
              <span>Health</span>
              <strong>{state?.hp ?? 100} / 100</strong>
            </div>
            <div>
              <span>Estimated time left</span>
              <strong>
                {Math.floor(remaining / 60)}:
                {String(remaining % 60).padStart(2, "0")}
              </strong>
            </div>
            <div>
              <span>Encounters</span>
              <strong>
                {state?.opened.toString(2).replaceAll("0", "").length ?? 0} / 3
              </strong>
            </div>
            <div>
              <span>Carried</span>
              <strong>
                {state?.items.reduce((sum, item) => sum + item.value, 0) ?? 0}{" "}
                gold
              </strong>
            </div>
          </section>
          <div className="extraction-layout">
            <section className="extraction-board">
              <PhaserBoard
                state={board}
                onMove={move}
                onInteract={interact}
                wagerMode
                questMode
                portal={chamber ? undefined : EXTRACTION_PORTAL}
                chamber={chamber}
                extractionHazards={hazard}
                gatePhase="exploring"
                gateIndex={near?.id ?? 255}
              />
            </section>
            <aside className="extraction-panel competition-objective">
              <h2>
                {busy
                  ? "Checking this entry…"
                  : error || uncertain
                  ? "This entry needs review"
                  : status}
              </h2>
              <div className="competition-primary-actions">
                <button
                  ref={encounterTrigger}
                  className="extract-primary"
                  disabled={
                    busy ||
                    (!error &&
                      !uncertain &&
                      canSign &&
                      active &&
                      !near &&
                      !atObject &&
                      !atReturn &&
                      !atPortal &&
                      state?.offer.room === 255) ||
                    (snapshot?.phase === "prepared" &&
                      canSign &&
                      !snapshot.delegated)
                  }
                  onClick={primary}
                >
                  {primaryLabel}
                </button>
                {active && atPortal && state?.extractStarted.gtn(0) && (
                  <button
                    disabled={disabled}
                    onClick={() => void send({ cancelExtract: {} })}
                  >
                    Cancel extraction
                  </button>
                )}
              </div>
              {terminal && (
                <p>
                  {snapshot.phase === "extracted"
                    ? `${state?.banked} demo gold ${
                        snapshot.receipt ? "confirmed" : "awaiting receipt"
                      }`
                    : snapshot.phase === "dead"
                    ? "Health reached zero · 0 gold"
                    : "Deadline expired · 0 gold"}
                </p>
              )}
              {error && !menuOpen && <p role="alert">{error}</p>}
            </aside>
          </div>
          <dialog
            ref={encounter}
            className="extraction-dialog"
            aria-labelledby="competition-encounter"
            onClose={() => encounterTrigger.current?.focus()}
            onCancel={(e) => {
              if (state?.offer.room !== 255) e.preventDefault();
            }}
          >
            <h2 id="competition-encounter">
              {state?.offer.room !== 255
                ? "Inventory full"
                : chamber
                ? ROOMS[chamber.id].name
                : "Encounter"}
            </h2>
            {state?.offer.room !== 255 ? (
              <>
                <p>Found {state?.offer.value} demo gold. Choose two relics.</p>
                <div className="extraction-actions">
                  {state?.items.map((item, i) => (
                    <button
                      key={i}
                      disabled={disabled}
                      onClick={() =>
                        void send({ chooseItem: { slot: i } }, true)
                      }
                    >
                      Replace {ROOMS[item.room]?.name} · {item.value} gold
                    </button>
                  ))}
                  <button
                    disabled={disabled}
                    onClick={() =>
                      void send({ chooseItem: { slot: 255 } }, true)
                    }
                  >
                    Leave item
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>{chamber && ROOMS[chamber.id].hint}</p>
                <div className="extraction-actions">
                  {chamber?.id === 1 || chamber?.id === 5 ? (
                    <>
                      {state?.challengeRoom === 255 ? (
                        <button
                          autoFocus
                          disabled={disabled}
                          onClick={() => void send({ beginChallenge: {} })}
                        >
                          Start chain challenge
                        </button>
                      ) : (
                        <>
                          <p>
                            Stop in an odd chain second after the start. The
                            chain, not this browser, decides success.
                          </p>
                          <button
                            autoFocus
                            disabled={disabled}
                            onClick={() =>
                              void send({ open: { heal: false } }, true)
                            }
                          >
                            Stop challenge
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        autoFocus
                        className="extract-primary"
                        disabled={disabled}
                        onClick={() =>
                          void send({ open: { heal: false } }, true)
                        }
                      >
                        Open room
                      </button>
                      {chamber?.id === 2 && (
                        <button
                          disabled={disabled}
                          onClick={() =>
                            void send({ open: { heal: true } }, true)
                          }
                        >
                          Heal 30 HP
                        </button>
                      )}
                    </>
                  )}
                  <button onClick={() => encounter.current?.close()}>
                    Close encounter
                  </button>
                </div>
              </>
            )}
          </dialog>

          <dialog
            ref={leaderboard}
            className="extraction-dialog extraction-recap-dialog competition-menu"
            onCancel={(event) => {
              if (walletSelectorVisible) event.preventDefault();
            }}
            aria-labelledby="competition-menu-title"
            onClose={() => {
              setMenuOpen(false);
              leaderboardTrigger.current?.focus();
            }}
          >
            <header className="extraction-recap-header">
              <h2 id="competition-menu-title">Onchain run menu</h2>
              <button
                autoFocus
                aria-label="Close run menu"
                onClick={() => leaderboard.current?.close()}
              >
                ×
              </button>
            </header>
            <div
              className="extraction-menu-tabs competition-tabs"
              role="tablist"
              aria-label="Onchain run sections"
            >
              {(["session", "results"] as const).map((tab) => (
                <button
                  key={tab}
                  role="tab"
                  id={`competition-tab-${tab}`}
                  aria-controls={`competition-panel-${tab}`}
                  aria-selected={menuTab === tab}
                  tabIndex={menuTab === tab ? 0 : -1}
                  onClick={() => setMenuTab(tab)}
                  onKeyDown={(event) => {
                    if (
                      ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                        event.key
                      )
                    ) {
                      event.preventDefault();
                      const next =
                        event.key === "Home"
                          ? "session"
                          : event.key === "End"
                          ? "results"
                          : tab === "session"
                          ? "results"
                          : "session";
                      setMenuTab(next);
                      leaderboard.current
                        ?.querySelector<HTMLButtonElement>(
                          `#competition-tab-${next}`
                        )
                        ?.focus();
                    }
                  }}
                >
                  {tab === "session" ? "Wallet & session" : "Event & results"}
                </button>
              ))}
            </div>
            <div
              className="extraction-recap-body"
              role="tabpanel"
              id={`competition-panel-${menuTab}`}
              aria-labelledby={`competition-tab-${menuTab}`}
              tabIndex={0}
            >
              {menuTab === "session" ? (
                <>
                  <CompetitionWalletCard />
                  <div className="competition-actions">
                    {wallet &&
                      event &&
                      registration === "unregistered" &&
                      !snapshot && (
                        <p>
                          No registration for this wallet. The organizer must
                          register your public address before entry.
                        </p>
                      )}
                    {snapshot && !terminal && (
                      <>
                        <button
                          disabled={busy || uncertain || canSign}
                          onClick={authorize}
                        >
                          Authorize gameplay session
                        </button>
                        <p>
                          Up to two explicit approvals. New sessions receive
                          0.002 devnet SOL plus rent and fees. Keys stay in
                          memory. After reload, end and close the previous
                          session before creating a new key.
                        </p>
                      </>
                    )}
                    {snapshot &&
                      !state?.sessionSigner.equals(PublicKey.default) && (
                        <button
                          disabled={busy || uncertain}
                          onClick={endSession}
                        >
                          End gameplay session
                        </button>
                      )}
                    {metadata &&
                      snapshot &&
                      state?.sessionSigner.equals(PublicKey.default) && (
                        <button
                          disabled={busy || uncertain}
                          onClick={() =>
                            void work(async () => {
                              if (!wallet) return;
                              const token = new PublicKey(metadata.token);
                              const info = await base.getAccountInfo(token);
                              guard();
                              if (info) {
                                await revokeGameSession(wallet, token, guard);
                                guard();
                              }
                              remember(null);
                              built.current = null;
                            }, "Base session token closed.")
                          }
                        >
                          Close session token
                        </button>
                      )}
                    {active && (
                      <button
                        disabled={busy || uncertain}
                        onClick={() => {
                          if (canSign) void send({ observe: {} });
                          else
                            void work(async () => {
                              if (wallet && snapshot)
                                await competitionAction(
                                  wallet,
                                  snapshot,
                                  { observe: {} },
                                  undefined,
                                  guard
                                );
                            }, "Run clock and outcome checked with your wallet.");
                        }}
                      >
                        {canSign
                          ? "Check hazards / deadline"
                          : "Check outcome with wallet"}
                      </button>
                    )}
                    {wallet && (
                      <button disabled={busy} onClick={() => void recover()}>
                        Recover / refresh entry
                      </button>
                    )}
                  </div>
                  <p role="status">{message}</p>
                  {error && <p role="alert">{error}</p>}
                  <p className="competition-note">
                    Chain seconds decide timing. At most four moves per second.
                    Menus and disconnects do not pause the deadline or arena
                    hazards. Begin extraction, then finish after two chain
                    seconds. Movement, damage or cancellation interrupts it. No
                    score is accepted from browser storage.
                  </p>
                  {snapshot?.receipt && (
                    <a
                      href={explorer(snapshot.address)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Inspect committed run ↗
                    </a>
                  )}
                </>
              ) : (
                <>
                  {event && (
                    <section
                      aria-label="Published event rules"
                      className="extraction-record-details"
                    >
                      <h3>Event rules</h3>
                      <p>
                        Public seed:{" "}
                        {event.seed
                          .map((value) => value.toString(16).padStart(2, "0"))
                          .join("")}
                        . Same room values for every registered entry; not VRF.
                      </p>
                      <p>
                        Starts{" "}
                        {new Date(
                          event.startsAt.toNumber() * 1000
                        ).toISOString()}{" "}
                        · ends{" "}
                        {new Date(event.endsAt.toNumber() * 1000).toISOString()}
                        . One entry per registered wallet. Review before
                        preparing or starting.
                      </p>
                      <a
                        href={explorer(config.event)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Inspect event on Solana ↗
                      </a>
                    </section>
                  )}
                  <p>
                    Program-validated devnet receipts. One registered entry per
                    wallet; wallets are not unique people. No prizes. Timing
                    resolution: one chain second.
                  </p>
                  <p>
                    Order: gold, elapsed time, run address. Death and timeout
                    bank zero and are not ranked.
                  </p>
                  <button
                    disabled={busy || !wallet}
                    onClick={() => void recover()}
                  >
                    Refresh committed results
                  </button>
                  <ol className="extraction-record-list">
                    {scores
                      .filter((s) => s.phase === "extracted")
                      .map((s) => (
                        <li key={s.run.toBase58()}>
                          <a
                            href={explorer(s.run)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {short(s.authority)} · {s.banked} gold ·{" "}
                            {formatDuration(s.elapsedMs)} ↗
                          </a>
                        </li>
                      ))}
                  </ol>
                  {!scores.some((s) => s.phase === "extracted") && (
                    <p>No successful committed entries yet.</p>
                  )}
                  <p>
                    {scores.filter((s) => s.phase !== "extracted").length}{" "}
                    failed entries · zero banked gold
                  </p>
                </>
              )}
            </div>
            <div id="competition-wallet-overlay" />
          </dialog>
        </>
      )}
    </main>
  );
}
