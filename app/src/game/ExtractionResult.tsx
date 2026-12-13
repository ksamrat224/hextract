import { useRef } from "react";
import { ROOMS, roomCount, type ExtractionRun } from "./extraction-rules";
import { extractionReturn } from "./staked-extraction-economy";

export function ExtractionResult({ run, onReplay, storageAvailable, preparing=false, error="", personalBest=false, recordsPersistent=true, onRecords, balanceCents, onReset }: { run: ExtractionRun; onReplay: () => void; storageAvailable: boolean; preparing?: boolean; error?: string; personalBest?: boolean; recordsPersistent?: boolean; onRecords?: ()=>void; balanceCents?: number; onReset?:()=>void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const handoff = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const extracted = run.status === "extracted";
  const carried = run.items.reduce((sum, item) => sum + item.value, 0);
  const elapsed = run.endedAt === undefined ? null : Math.max(0, Math.min(run.version === 5 ? 86400000 : 180, Math.ceil((run.endedAt - run.startedAt) / 1000)));
  const title = extracted ? "Extraction complete" : run.status === "dead" ? "Run lost" : run.status === "forfeited" ? "Run forfeited" : "Time expired";
  const explanation = extracted ? "Only the relics carried to the portal count toward your score." : run.status === "dead" ? "Your health reached zero. Carried relics were lost; no gold was banked." : run.status === "forfeited" ? "You chose to end this run. Your stake and carried gold were lost." : "The three-minute limit expired. Carried relics were lost; no gold was banked.";
  const payout = run.version === 5 ? extractionReturn(run.stakeCents!, run.banked, extracted) : 0;
  const money = (cents: number) => `$${(cents/100).toFixed(2)}`;
  return <>
    <section className="extraction-result-summary" aria-label="Run recap">
      <p className="extraction-kicker">{personalBest ? recordsPersistent ? "Personal best · local" : "Session best · local" : "Run finished · local practice"}</p>
      <h2>{title}</h2>
      <div className="extraction-score"><span>Demo gold banked</span><strong>{run.banked}</strong><p>You banked {run.banked} demo gold.</p></div>
      {run.version === 5 && <dl className="extraction-recap-stats"><div><dt>Stake</dt><dd>{money(run.stakeCents!)}</dd></div><div><dt>Total return</dt><dd>{money(payout)}</dd></div><div><dt>Net change</dt><dd>{money(payout-run.stakeCents!)}</dd></div><div><dt>Simulated balance</dt><dd>{balanceCents === undefined ? "—" : money(balanceCents)}</dd></div></dl>}
      <p className="extraction-result-brief">{roomCount(run)} / 3 rooms · {run.hp} HP remaining</p>
      <div className="extraction-result-actions">
        <button className="extract-primary" disabled={preparing} aria-busy={preparing} onClick={onReplay}>{preparing ? "Preparing…" : "Play again"}</button>
        {onReset && <button onClick={onReset}>Reset simulated credits</button>}
        <button ref={trigger} onClick={() => dialog.current?.showModal()}>View run details</button>
      </div>
      <p className="extraction-recap-note" role={error?"alert":undefined}>{error || (!recordsPersistent ? "Session records · no cash value" : "Demo gold · no cash value")}</p>
    </section>
    <dialog ref={dialog} className="extraction-dialog extraction-recap-dialog" aria-labelledby="extraction-recap-title" onClose={() => { if(handoff.current){handoff.current=false;onRecords?.();}else trigger.current?.focus(); }}>
      <header className="extraction-recap-header"><h2 id="extraction-recap-title">Run details</h2><button autoFocus aria-label="Close run details" onClick={() => dialog.current?.close()}>×</button></header>
      <div className="extraction-recap-body">
        {onRecords && <button onClick={()=>{handoff.current=true;dialog.current?.close();}}>View records</button>}
        {run.resumed && <p>Resumed run · local records remain unverified.</p>}
        {run.version < 4 && <p>This older run is preserved but is not added to the new records.</p>}
        <h3>{title}</h3><p>{explanation}</p>
        <dl className="extraction-recap-stats">
          <div><dt>Gold banked</dt><dd>{run.banked} gold</dd></div>
          <div><dt>Rooms completed</dt><dd>{roomCount(run)} / 3</dd></div>
          <div><dt>Health remaining</dt><dd>{run.hp} / 100</dd></div>
          <div><dt>Run duration</dt><dd>{elapsed === null ? "Not recorded" : `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`}</dd></div>
        </dl>
        {run.version === 5 && <p>Return includes the stake contribution and is rounded down to cents. These credits are local, resettable, and unverified.</p>}
        <section aria-label="Loot breakdown">
          <h3>{extracted ? "What you banked" : "What you were carrying"}</h3>
          {run.items.length ? <ul className="extraction-relic-list">{run.items.map(item => <li key={item.room}><span>{ROOMS[item.room].name}<small>{extracted ? "Carried to the portal" : "Lost at the end of the run"}</small></span><strong>{item.value} gold</strong></li>)}</ul> : <p>No relics carried.</p>}
          <p className="extraction-total"><span>{extracted ? "Total banked" : "Carried gold lost"}</span><strong>{carried} gold</strong></p>
          <p className="extraction-recap-note">{extracted ? "Relics left behind or replaced are not included. Healing restores health, not gold." : "Gold is banked only after a successful portal extraction."}</p>
        </section>
        <section className="extraction-history"><h3>Room history · {run.history.length} events</h3>{run.history.length ? <ol>{run.history.map((entry, i) => <li key={i}>{entry}</li>)}</ol> : <p>No encounters completed.</p>}</section>
        <p className="extraction-recap-note">Fictional score · no cash value. {storageAvailable ? "This run is saved only in this browser" : "Storage is unavailable; this recap lasts only for this session"}{run.endedAt === undefined ? "; older saves may have less detailed history" : ""}.</p>
      </div>
    </dialog>
  </>;
}
