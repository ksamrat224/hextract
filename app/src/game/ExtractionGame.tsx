"use client";
import Link from "next/link";
import { ExtractionMenu, type ExtractionMenuHandle } from "./ExtractionMenu";
import { prepareDaily, utcDay } from "./extraction-challenge";
import { useExtractionRecords } from "./use-extraction-records";
import { dangerStage, hazardView, stepEnvironment } from "./extraction-hazards";
import { ExtractionInventory } from "./ExtractionInventory";
import { ExtractionResult } from "./ExtractionResult";
import { useCallback, useEffect, useRef, useState } from "react";
import { PhaserBoard } from "./PhaserBoard";
import { PracticeDungeonBoard } from "./PracticeDungeonBoard";
import { distance, INITIAL_DEMO, type Direction } from "./model";
import { QUESTS } from "./hunt-rules";
import { CHAMBERS } from "./extraction-chambers";
import { EXTRACTION_PORTAL, EXTRACTION_STORAGE, ROOMS, enterChamber, leaveChamber, restoreExtraction, decideOffer, extractRun, forfeitRun, moveRun, newRun, newStakedPracticeRun, openRoom, randomValue, roomCount, timeLeft, type ExtractionRun } from "./extraction-rules";
import { EXTRACTION_V2_STORAGE, decodePracticeV2, initialPracticeV2, startPracticeV2, updatePracticeV2, type PracticeV2Book } from "./extraction-practice-v2";

function loadRun(v2: boolean): { run: ExtractionRun | null; book: PracticeV2Book; storage: boolean } {
  try {
    const raw = localStorage.getItem(EXTRACTION_STORAGE);
    const old = raw ? restoreExtraction(raw, Date.now()) : null;
    const book = decodePracticeV2(localStorage.getItem(EXTRACTION_V2_STORAGE), Date.now());
    return { run: v2 ? book.run : old, book, storage: true };
  } catch { return { run: null, book: initialPracticeV2(), storage: false }; }
}

export function ExtractionGame({v2=false}:{v2?:boolean}={}) {
  const [run, setRun] = useState<ExtractionRun | null>(null);
  const runRef = useRef<ExtractionRun | null>(null);
  const practiceBook = useRef<PracticeV2Book>(initialPracticeV2());
  const [balanceCents, setBalanceCents] = useState(10_000);
  const [stakeCents, setStakeCents] = useState(500);
  const [forfeitConfirm, setForfeitConfirm] = useState(false);
  const records = useExtractionRecords(run);
  const menu = useRef<ExtractionMenuHandle>(null);
  const starting = useRef(false);
  const preparation = useRef(0);
  const mounted = useRef(true);
  const [preparing,setPreparing] = useState(false);
  const [startError,setStartError] = useState("");
  const lastFrame = useRef(0);
  const lastStored = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [storage, setStorage] = useState(true);
  const [now, setNow] = useState(0);
  const [room, setRoom] = useState<number | null>(null);
  const [challengeAt, setChallengeAt] = useState<number | null>(null);
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const save = useCallback((next: ExtractionRun, persist = true) => {
    runRef.current = next;
    setRun(next);
    if (next.version === 5) {
      practiceBook.current = updatePracticeV2(practiceBook.current, next);
      setBalanceCents(practiceBook.current.balanceCents);
    }
    if (!persist) return;
    lastStored.current = Date.now();
    try { localStorage.setItem(next.version === 5 ? EXTRACTION_V2_STORAGE : EXTRACTION_STORAGE, JSON.stringify(next.version === 5 ? practiceBook.current : next)); }
    catch { setStorage(false); }
  }, []);
  const cancelHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    holdingRef.current = false;
    setHolding(false);
  }, []);
  useEffect(() => {
    mounted.current=true;
    const saved = loadRun(v2);
    practiceBook.current = saved.book;
    runRef.current = saved.run;
    lastFrame.current = Date.now();
    const timeout = setTimeout(() => { setStorage(saved.storage); setBalanceCents(saved.book.balanceCents); if(saved.run) save(saved.run); else setRun(null); setNow(Date.now()); setLoaded(true); }, 0);
    return () => { clearTimeout(timeout); mounted.current=false; };
  }, [save,v2]);
  useEffect(() => {
    const tick = setInterval(() => {
      const time = Date.now(); setNow(time);
      const current = runRef.current;
      if (current) {
        const next = stepEnvironment(current, time, time - lastFrame.current, !document.hidden && !document.querySelector("dialog[open]"));
        if (next !== current) {
          const important = next.hp !== current.hp || next.status !== current.status;
          if (important) cancelHold();
          save(next, important || time - lastStored.current >= 1000);
        }
      }
      lastFrame.current = time;
    }, 100);
    return () => { clearInterval(tick); if (holdTimer.current) clearTimeout(holdTimer.current); };
  }, [save, cancelHold]);
  const dialogOpen = room !== null || !!run?.offer || forfeitConfirm;
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (dialogOpen && !el.open) { returnFocus.current = document.activeElement as HTMLElement; el.showModal(); }
    if (!dialogOpen && el.open) { el.close(); returnFocus.current?.focus(); }
  }, [dialogOpen]);
  useEffect(() => {
    if (!dialogOpen) return;
    const id = setTimeout(() => dialog.current?.querySelector<HTMLButtonElement>("button")?.focus(), 0);
    return () => clearTimeout(id);
  }, [dialogOpen, room, challengeAt, run?.offer]);
  useEffect(() => {
    if (!run || run.status === "active") return;
    const id = setTimeout(() => { setRoom(null); setChallengeAt(null); }, 0);
    return () => clearTimeout(id);
  }, [run]);
  const startRun = async () => {
    if (starting.current || !records.loaded || runRef.current?.status === "active") return;
    if (runRef.current) records.recordRun(runRef.current);
    starting.current=true;
    const token=++preparation.current;
    const mode=v2?"practice":records.book.selectedMode;
    const day=utcDay(Date.now());
    setStartError("");setPreparing(true);
    try {
      const challenge=mode==="daily" ? await prepareDaily(day) : undefined;
      if(!mounted.current || token!==preparation.current) return;
      const start=Date.now();
      const next=v2?newStakedPracticeRun(start,stakeCents):newRun(start,{mode,challenge});
      if (next.version === 5) practiceBook.current=startPracticeV2(practiceBook.current,next);
      lastFrame.current=start;setNow(start);save(next);
    } catch {
      if(mounted.current && token===preparation.current) setStartError(v2?"Could not start this run. Check your simulated-credit balance and selected stake.":"Could not prepare this run. Retry or choose Practice in Run menu.");
    } finally {
      if(mounted.current && token===preparation.current){starting.current=false;setPreparing(false);}
    }
  };
  const apply = (fn: (current: ExtractionRun) => ExtractionRun) => {
    const current = runRef.current;
    if (!current) return;
    const time = Date.now();
    const next = stepEnvironment(current, time, time - lastFrame.current, !document.hidden && !document.querySelector("dialog[open]"), fn);
    lastFrame.current = time;
    if (next.hp !== current.hp || next.status !== current.status) cancelHold();
    if (next !== current) save(next);
  };
  const move = (direction: Direction) => {
    cancelHold();
    if (dialogOpen || document.querySelector("dialog[open]")) return;
    apply(current => moveRun(current, direction));
  };
  const chamber = run?.chamberId != null ? CHAMBERS[run.chamberId] : undefined;
  const atEncounter = !!run && !!chamber && distance(run, chamber.encounter) <= 1 && !(run.opened & (1 << chamber.id));
  const atReturn = !!run && !!chamber && distance(run, chamber.entrance) <= 1;
  const nearby = !chamber && run ? QUESTS.find(q => distance(run, q) <= 1 && !(run.opened & (1 << q.id))) : undefined;
  const atPortal = !chamber && !!run && distance(run, EXTRACTION_PORTAL) <= 1;
  const interact = () => {
    if (!run || run.status !== "active" || dialogOpen || document.querySelector("dialog[open]")) return;
    if (atReturn) { apply(leaveChamber); return; }
    if (chamber) {
      if (atEncounter) { setRoom(chamber.id); setChallengeAt(null); }
      return;
    }
    if (nearby) apply(current => enterChamber(current, nearby.id));
  };
  const resolve = (choice: "loot" | "heal", success = true) => {
    if (room === null) return;
    const id = room;
    apply(current => openRoom(current, id, choice, success, current.mode === "daily" ? current.challenge!.rewards[id] : randomValue(id)));
    setRoom(null); setChallengeAt(null);
  };
  const beginHold = () => {
    if (holdingRef.current || !atPortal || dialogOpen || document.querySelector("dialog[open]") || runRef.current?.status !== "active") return;
    holdingRef.current = true; setHolding(true);
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null; holdingRef.current = false; setHolding(false);
      const current = runRef.current;
      const time = Date.now();
      if (!current || document.hidden || document.querySelector("dialog[open]")) return;
      const checked = stepEnvironment(current, time, time - lastFrame.current, true);
      lastFrame.current = time;
      save(checked.hp < current.hp ? checked : extractRun(checked, time));
    }, 2000);
  };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "e" || event.repeat || !atPortal || dialogOpen || event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) return;
      event.preventDefault(); beginHold();
    };
    const keyup = (event: KeyboardEvent) => { if (event.key.toLowerCase() === "e") cancelHold(); };
    const blur = () => cancelHold();
    const visibility = () => {
      lastFrame.current = Date.now();
      if (document.hidden) { cancelHold(); if (runRef.current) save(runRef.current); }
    };
    const pagehide = () => { cancelHold(); if (runRef.current) save(runRef.current); };
    window.addEventListener("keydown", keydown, true); window.addEventListener("keyup", keyup); window.addEventListener("blur", blur); window.addEventListener("pagehide", pagehide); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("keydown", keydown, true); window.removeEventListener("keyup", keyup); window.removeEventListener("blur", blur); window.removeEventListener("pagehide", pagehide); document.removeEventListener("visibilitychange", visibility); };
  });
  const remaining = run ? timeLeft(run, run.status === "active" ? now || run.startedAt : run.endedAt ?? run.startedAt) : 180;
  const board = { ...INITIAL_DEMO, x: run?.x ?? 1, y: run?.y ?? 1, hp: run?.hp ?? 100, opened: run?.opened ?? 0, secondsLeft: remaining, outcome: run?.status === "active" ? "active" as const : "escaped" as const };
  const hazards = run?.hazards && !chamber ? hazardView(run.hazards) : undefined;
  const stage = run?.version !== 5 && run?.hazards && run.status === "active" ? dangerStage(run, now || run.startedAt) : undefined;
  const challengePhase = challengeAt === null ? 0 : (now - challengeAt) % 2000;
  const resetPractice = () => {
    if (runRef.current?.status === "active") return;
    practiceBook.current=initialPracticeV2();runRef.current=null;setRun(null);setBalanceCents(10_000);
    try { localStorage.setItem(EXTRACTION_V2_STORAGE,JSON.stringify(practiceBook.current)); } catch { setStorage(false); }
  };
  return <main className={`extraction-shell${v2 ? " extraction-v2" : ""}`}>
    <header className="extraction-header"><div><span className="extraction-kicker">HEXTRACT · LOCAL PRACTICE</span><h1>Extraction</h1></div><Link href="/" className="extraction-back">← All modes</Link></header>
    <div className="extraction-intro"><span><b>{v2 ? "Staked Practice V2" : run?.mode === "daily" ? `Daily · ${run.challenge!.day}` : run?.status === "active" && run.version < 4 ? "Legacy practice" : !run && records.book.selectedMode === "daily" ? `Daily · ${utcDay(now)}` : "Practice"}</b> · Demo gold · no cash value</span>{v2 ? <Link href="/extraction" className="extraction-back">Timed legacy Practice</Link> : <ExtractionMenu ref={menu} book={records.book} active={run?.status === "active"} preparing={preparing} persistent={records.persistent} now={now} contextMode={run?.mode} contextDay={run?.challenge?.day} chooseMode={records.chooseMode} />}</div>
    {!storage && <p role="status" className="extraction-warning">Local storage is unavailable. This run works until you leave or reload this page.</p>}
    <section className="extraction-stats" aria-label="Run status">
      <div><span>Health</span><strong>{run?.hp ?? 100} / 100</strong></div>
      <div><span>{run?.version === 5 || v2 && !run ? "Simulated credits" : <>Time remaining{stage && <span className="extraction-danger" aria-label="Danger stage"> · {stage}</span>}</>}</span><strong>{run?.version === 5 || v2 && !run ? `$${(balanceCents/100).toFixed(2)}` : run && run.status !== "active" && run.endedAt === undefined ? "—" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2,"0")}`}</strong></div>
      <div><span>Encounters</span><strong>{run ? roomCount(run) : 0} / 3</strong></div>
      <div><span>Carried</span><strong>{run?.items.reduce((n, item) => n + item.value, 0) ?? 0} gold</strong></div>
    </section>
    <div className="extraction-layout"><section className="extraction-board">{v2 ? <PracticeDungeonBoard state={board} onMove={move} onInteract={interact} portal={chamber ? undefined : EXTRACTION_PORTAL} chamber={chamber} hazards={hazards} nearbyId={nearby?.id ?? 255} run={run ? { id: run.runId ?? String(run.startedAt), hp: run.hp, status: run.status, opened: run.opened, carried: run.items.map(item => `${item.room}:${item.value}`).join("|"), scene: run.chamberId } : null} /> : <PhaserBoard atmosphere state={board} onMove={move} onInteract={interact} wagerMode questMode portal={chamber ? undefined : EXTRACTION_PORTAL} chamber={chamber} extractionHazards={hazards} gatePhase="exploring" gateIndex={nearby?.id ?? 255} />}</section>
      <aside className="extraction-panel">
        {!loaded || !records.loaded ? <p>Loading practice…</p> : !run ? (v2 ? <><h2>Ready to explore?</h2><p>Stake simulated credits, explore up to three chambers, carry two relics, then reach the portal. No run countdown.</p><label className="extraction-stake-label">Practice stake · demo credits<input type="number" min="1" max="100" step="0.01" value={(stakeCents/100).toFixed(2)} onChange={e=>setStakeCents(Math.round(Number(e.target.value)*100))} /></label><details className="extraction-payout-rules"><summary>Gold-to-return rules</summary><p>0 gold, death or forfeit: 0× · 1–49: 0.25× · 50–119: 0.5× · 120–199: 0.75× · 200–299: 1× · 300–349: 1.25× · 350–390: 1.5×. Returns include the stake, floor to cents, and depend on your choices and survival. Browser randomness is unverified.</p></details><button className="extract-primary" disabled={preparing || stakeCents < 100 || stakeCents > Math.min(10_000,balanceCents)} aria-busy={preparing} onClick={startRun}>{preparing ? "Preparing…" : "Start run"}</button><button onClick={()=>{if(runRef.current?.status!=="active"){practiceBook.current=initialPracticeV2();setBalanceCents(10_000);try{localStorage.setItem(EXTRACTION_V2_STORAGE,JSON.stringify(practiceBook.current));}catch{setStorage(false);}}}}>Reset simulated credits</button>{startError && <p role="alert">{startError}</p>}</> : <><h2>Ready to explore?</h2><p>Explore up to three chambers, carry two relics and avoid arena hazards. Hold Extract at the blue portal before time runs out.</p><button className="extract-primary" disabled={preparing} aria-busy={preparing} onClick={startRun}>{preparing ? "Preparing challenge…" : "Start run"}</button>{startError && <p role="alert">{startError}</p>}</>) : run.status !== "active" ? <ExtractionResult run={run} storageAvailable={storage} onReplay={startRun} preparing={preparing} error={startError} personalBest={records.book.bests.some(best=>best.runId===run.runId)} recordsPersistent={records.persistent} onRecords={v2?undefined:()=>menu.current?.open("records")} balanceCents={run.version===5?balanceCents:undefined} onReset={v2?resetPractice:undefined} /> : <><p className="extraction-location" role="status" aria-label="Current location">{chamber ? `Inside ${ROOMS[chamber.id].name}` : "Dungeon arena"}</p><h2>{atReturn ? "Return doorway" : atEncounter && chamber ? chamber.object : chamber ? ROOMS[chamber.id].name : atPortal ? "Extraction portal" : nearby ? ROOMS[nearby.id].name : "Explore the dungeon"}</h2><p className="extraction-objective" role="status">{hazards?.hit ? `${hazards.hit.source} hit: −${hazards.hit.damage} HP.` : stage === "Escape now" && !chamber && !atPortal ? "30 seconds remaining — reach the portal." : atReturn ? "Step through this doorway to return to the arena." : chamber ? (run.opened & (1 << chamber.id) ? "Encounter cleared. Return to the doorway." : atEncounter ? ROOMS[chamber.id].hint : "Walk to the encounter inside this chamber.") : atPortal ? "Hold Extract for two seconds to bank your carried loot." : nearby ? ROOMS[nearby.id].hint : roomCount(run) >= 3 ? "Three rooms completed. Head to the blue portal." : "Enter any numbered door. Return to the blue portal to extract."}</p>{run.cursed && <p className="extraction-warning">Cursed: attempting your next encounter costs 15 HP.</p>}<div className="extraction-live-actions">{atReturn ? <button className="extract-primary" onClick={interact}>Return to arena</button> : atEncounter ? <button className="extract-primary" onClick={interact}>Inspect encounter</button> : nearby && roomCount(run) < 3 ? <button className="extract-primary" onClick={interact}>Enter chamber</button> : null}{atPortal && <button className="extract-primary extraction-hold" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); beginHold(); }} onPointerUp={cancelHold} onPointerCancel={cancelHold} onLostPointerCapture={cancelHold} onKeyDown={e => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); beginHold(); } }} onKeyUp={e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); cancelHold(); } }} onBlur={cancelHold}>{holding ? "Extracting… keep holding" : "Hold to extract · E"}</button>}{run.version===5 && <button onClick={()=>setForfeitConfirm(true)}>Forfeit run</button>}<ExtractionInventory items={run.items} /></div></>}
      </aside></div>
    <dialog ref={dialog} className="extraction-dialog" aria-labelledby="extraction-dialog-title" onKeyDown={event => {
      if (event.key !== "Tab") return;
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (first && ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }} onCancel={e => { e.preventDefault(); if (!runRef.current?.offer) { setRoom(null); setChallengeAt(null); setForfeitConfirm(false); } }}>
      {run?.offer ? <><h2 id="extraction-dialog-title">Inventory full</h2><p>Found {ROOMS[run.offer.room].name} relic · {run.offer.value} gold. Keep two relics.</p><div className="extraction-actions">{run.items.map((item, i) => <button key={i} onClick={() => apply(current => decideOffer(current, i))}>Replace {ROOMS[item.room].name} · {item.value} gold</button>)}<button onClick={() => apply(current => decideOffer(current, null))}>Leave item</button></div></> : forfeitConfirm ? <><h2 id="extraction-dialog-title">Forfeit this run?</h2><p>Your stake and carried gold will be lost. This cannot be undone.</p><div className="extraction-actions"><button className="extract-primary" onClick={()=>{apply(current=>forfeitRun(current,Date.now()));setForfeitConfirm(false);}}>Forfeit run</button><button onClick={()=>setForfeitConfirm(false)}>Keep playing</button></div></> : room !== null && <><h2 id="extraction-dialog-title">{ROOMS[room].name}</h2><p>{ROOMS[room].hint}</p>{challengeAt !== null ? <><p>Press Stop when the indicator is in the highlighted zone. The timer continues.</p><div className="extract-meter" role="meter" aria-label="Timing challenge position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(challengePhase / 20)} aria-valuetext={challengePhase >= 700 && challengePhase < 1300 ? "Target zone" : "Outside target zone"}><span style={{ left: `${challengePhase / 20}%` }} /></div><button className="extract-primary" onClick={() => { const phase = (Date.now() - challengeAt) % 2000; resolve("loot", phase >= 700 && phase < 1300); }}>Stop</button></> : <div className="extraction-actions">{room === 2 ? <><button className="extract-primary" onClick={() => resolve("heal")}>Heal 30 HP</button><button onClick={() => resolve("loot")}>Take relic</button></> : <button className="extract-primary" onClick={() => room === 1 || room === 5 ? setChallengeAt(Date.now()) : resolve("loot")}>{room === 1 || room === 5 ? "Start challenge" : "Open room"}</button>}<button onClick={() => setRoom(null)}>Leave room</button></div>}</>}
    </dialog>
  </main>;
}
