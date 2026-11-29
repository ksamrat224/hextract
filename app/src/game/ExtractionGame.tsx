"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PhaserBoard } from "./PhaserBoard";
import { distance, INITIAL_DEMO, type Direction } from "./model";
import { QUESTS } from "./hunt-rules";
import { CHAMBERS } from "./extraction-chambers";
import { EXTRACTION_PORTAL, EXTRACTION_STORAGE, ROOMS, enterChamber, leaveChamber, restoreExtraction, decideOffer, expire, extractRun, moveRun, newRun, openRoom, randomValue, roomCount, timeLeft, type ExtractionRun } from "./extraction-rules";

function loadRun(): { run: ExtractionRun | null; storage: boolean } {
  try {
    const raw = localStorage.getItem(EXTRACTION_STORAGE);
    if (!raw) return { run: null, storage: true };
    return { run: restoreExtraction(raw, Date.now()), storage: true };
  } catch { return { run: null, storage: false }; }
}

export function ExtractionGame() {
  const [run, setRun] = useState<ExtractionRun | null>(null);
  const runRef = useRef<ExtractionRun | null>(null);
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

  const save = useCallback((next: ExtractionRun) => {
    runRef.current = next;
    setRun(next);
    try { localStorage.setItem(EXTRACTION_STORAGE, JSON.stringify(next)); }
    catch { setStorage(false); }
  }, []);
  const cancelHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    holdingRef.current = false;
    setHolding(false);
  }, []);
  useEffect(() => {
    const saved = loadRun();
    runRef.current = saved.run;
    const timeout = setTimeout(() => { setRun(saved.run); setStorage(saved.storage); setNow(Date.now()); setLoaded(true); }, 0);
    return () => clearTimeout(timeout);
  }, []);
  useEffect(() => {
    const tick = setInterval(() => {
      const time = Date.now(); setNow(time);
      const current = runRef.current;
      if (current) {
        const next = expire(current, time);
        if (next !== current) { cancelHold(); save(next); }
      }
    }, 100);
    return () => { clearInterval(tick); if (holdTimer.current) clearTimeout(holdTimer.current); };
  }, [save, cancelHold]);
  const dialogOpen = room !== null || !!run?.offer;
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
  const apply = (fn: (current: ExtractionRun) => ExtractionRun) => {
    const current = runRef.current;
    if (!current) return;
    const timed = expire(current, Date.now());
    const next = timed.status === "active" ? fn(timed) : timed;
    if (next !== current) save(next);
  };
  const move = (direction: Direction) => {
    cancelHold();
    if (dialogOpen) return;
    apply(current => moveRun(current, direction));
  };
  const chamber = run?.chamberId != null ? CHAMBERS[run.chamberId] : undefined;
  const atEncounter = !!run && !!chamber && distance(run, chamber.encounter) <= 1 && !(run.opened & (1 << chamber.id));
  const atReturn = !!run && !!chamber && distance(run, chamber.entrance) <= 1;
  const nearby = !chamber && run ? QUESTS.find(q => distance(run, q) <= 1 && !(run.opened & (1 << q.id))) : undefined;
  const atPortal = !chamber && !!run && distance(run, EXTRACTION_PORTAL) <= 1;
  const interact = () => {
    if (!run || run.status !== "active" || dialogOpen) return;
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
    apply(current => openRoom(current, id, choice, success, randomValue(id)));
    setRoom(null); setChallengeAt(null);
  };
  const beginHold = () => {
    if (holdingRef.current || !atPortal || dialogOpen || runRef.current?.status !== "active") return;
    holdingRef.current = true; setHolding(true);
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null; holdingRef.current = false; setHolding(false);
      apply(current => extractRun(current, Date.now()));
    }, 2000);
  };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "e" || event.repeat || !atPortal || dialogOpen || event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) return;
      event.preventDefault(); beginHold();
    };
    const keyup = (event: KeyboardEvent) => { if (event.key.toLowerCase() === "e") cancelHold(); };
    const blur = () => cancelHold();
    const visibility = () => { if (document.hidden) cancelHold(); };
    window.addEventListener("keydown", keydown, true); window.addEventListener("keyup", keyup); window.addEventListener("blur", blur); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("keydown", keydown, true); window.removeEventListener("keyup", keyup); window.removeEventListener("blur", blur); document.removeEventListener("visibilitychange", visibility); };
  });
  const remaining = run ? timeLeft(run, now || run.startedAt) : 180;
  const board = { ...INITIAL_DEMO, x: run?.x ?? 1, y: run?.y ?? 1, hp: run?.hp ?? 100, opened: run?.opened ?? 0, secondsLeft: remaining, outcome: run?.status === "active" ? "active" as const : "escaped" as const };
  const challengePhase = challengeAt === null ? 0 : (now - challengeAt) % 2000;
  return <main className="extraction-shell">
    <header className="extraction-header"><div><span className="extraction-kicker">LOOT OR LOSE · LOCAL PRACTICE</span><h1>Extraction Practice</h1></div><Link href="/" className="extraction-back">← Back to hunt</Link></header>
    <p className="extraction-intro">Free practice · Demo gold has no cash value · No wallet or blockchain receipt</p>
    {!storage && <p role="status" className="extraction-warning">Local storage is unavailable. This run works until you leave or reload this page.</p>}
    <section className="extraction-stats" aria-label="Run status">
      <div><span>Health</span><strong>{run?.hp ?? 100} / 100</strong></div>
      <div><span>Time remaining</span><strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2,"0")}</strong></div>
      <div><span>Encounters</span><strong>{run ? roomCount(run) : 0} / 3</strong></div>
      <div><span>Carried</span><strong>{run?.items.reduce((n, item) => n + item.value, 0) ?? 0} gold</strong></div>
    </section>
    <div className="extraction-layout"><section className="extraction-board"><PhaserBoard state={board} onMove={move} onInteract={interact} wagerMode questMode portal={chamber ? undefined : EXTRACTION_PORTAL} chamber={chamber} gatePhase="exploring" gateIndex={nearby?.id ?? 255} /></section>
      <aside className="extraction-panel">
        {!loaded ? <p>Loading practice…</p> : !run ? <><h2>Ready to explore?</h2><p>Enter a door, explore its chamber and reach its encounter. Complete up to three rooms, carry two relics, then extract at the blue arena portal.</p><button className="extract-primary" onClick={() => { const start = Date.now(); setNow(start); save(newRun(start)); }}>Start run</button></> : run.status !== "active" ? <><h2>{run.status === "extracted" ? "Extraction complete" : run.status === "dead" ? "Run lost" : "Time expired"}</h2><p>You banked <strong>{run.banked} demo gold</strong>. Scores are stored only in this browser.</p><h3>Room history</h3>{run.history.length ? <ul>{run.history.map((entry, i) => <li key={i}>{entry}</li>)}</ul> : <p>No rooms opened.</p>}<button className="extract-primary" onClick={() => { const start = Date.now(); setNow(start); save(newRun(start)); }}>Play again</button></> : <><p className="extraction-location" role="status" aria-label="Current location">{chamber ? `Inside ${ROOMS[chamber.id].name}` : "Dungeon arena"}</p><h2>{atReturn ? "Return doorway" : atEncounter && chamber ? chamber.object : chamber ? ROOMS[chamber.id].name : atPortal ? "Extraction portal" : nearby ? ROOMS[nearby.id].name : "Explore the dungeon"}</h2><p>{atReturn ? "Walk back through the doorway to return to your arena position." : chamber ? (run.opened & (1 << chamber.id) ? "Encounter complete. Walk back to the return doorway." : atEncounter ? ROOMS[chamber.id].hint : chamber.description) : atPortal ? "Hold Extract for two seconds to bank your carried loot." : nearby ? ROOMS[nearby.id].hint : "Walk beside a numbered door to enter a chamber. The blue portal in the arena is your extraction point."}</p>{run.cursed && <p className="extraction-warning">Cursed: attempting your next encounter costs 15 HP.</p>}{atReturn ? <button className="extract-primary" onClick={interact}>Return to arena</button> : atEncounter ? <button className="extract-primary" onClick={interact}>Inspect encounter</button> : nearby && roomCount(run) < 3 ? <button className="extract-primary" onClick={interact}>Enter chamber</button> : null}{roomCount(run) >= 3 && !chamber && <p>Three rooms completed. Head to the portal.</p>}{atPortal && <button className="extract-primary extraction-hold" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); beginHold(); }} onPointerUp={cancelHold} onPointerCancel={cancelHold} onLostPointerCapture={cancelHold} onKeyDown={e => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); beginHold(); } }} onKeyUp={e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); cancelHold(); } }} onBlur={cancelHold}>{holding ? "Extracting… keep holding" : "Hold to extract · E"}</button>}<h3>Inventory · {run.items.length}/2</h3>{run.items.length ? <ul>{run.items.map((item, i) => <li key={i}>{ROOMS[item.room].name} relic · {item.value} gold</li>)}</ul> : <p>No relics carried yet.</p>}</>}
      </aside></div>
    <dialog ref={dialog} className="extraction-dialog" aria-labelledby="extraction-dialog-title" onKeyDown={event => {
      if (event.key !== "Tab") return;
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (first && ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }} onCancel={e => { e.preventDefault(); if (!runRef.current?.offer) { setRoom(null); setChallengeAt(null); } }}>
      {run?.offer ? <><h2 id="extraction-dialog-title">Inventory full</h2><p>Found {ROOMS[run.offer.room].name} relic · {run.offer.value} gold. Keep two relics.</p><div className="extraction-actions">{run.items.map((item, i) => <button key={i} onClick={() => apply(current => decideOffer(current, i))}>Replace {ROOMS[item.room].name} · {item.value} gold</button>)}<button onClick={() => apply(current => decideOffer(current, null))}>Leave item</button></div></> : room !== null && <><h2 id="extraction-dialog-title">{ROOMS[room].name}</h2><p>{ROOMS[room].hint}</p>{challengeAt !== null ? <><p>Press Stop when the indicator is in the highlighted zone. The timer continues.</p><div className="extract-meter" role="meter" aria-label="Timing challenge position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(challengePhase / 20)} aria-valuetext={challengePhase >= 700 && challengePhase < 1300 ? "Target zone" : "Outside target zone"}><span style={{ left: `${challengePhase / 20}%` }} /></div><button className="extract-primary" onClick={() => { const phase = (Date.now() - challengeAt) % 2000; resolve("loot", phase >= 700 && phase < 1300); }}>Stop</button></> : <div className="extraction-actions">{room === 2 ? <><button className="extract-primary" onClick={() => resolve("heal")}>Heal 30 HP</button><button onClick={() => resolve("loot")}>Take relic</button></> : <button className="extract-primary" onClick={() => room === 1 || room === 5 ? setChallengeAt(Date.now()) : resolve("loot")}>{room === 1 || room === 5 ? "Start challenge" : "Open room"}</button>}<button onClick={() => setRoom(null)}>Leave room</button></div>}</>}
    </dialog>
  </main>;
}
