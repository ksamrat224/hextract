import { ROOMS, roomCount, type ExtractionRun } from "./extraction-rules";

export function ExtractionResult({ run, onReplay, storageAvailable }: { run: ExtractionRun; onReplay: () => void; storageAvailable: boolean }) {
  const extracted = run.status === "extracted";
  const carried = run.items.reduce((sum, item) => sum + item.value, 0);
  const elapsed = run.endedAt === undefined ? null : Math.max(0, Math.min(180, Math.ceil((run.endedAt - run.startedAt) / 1000)));
  return <section className="extraction-result" aria-label="Run recap">
    <header>
      <p className="extraction-kicker">Run finished · local practice</p>
      <h2>{extracted ? "Extraction complete" : run.status === "dead" ? "Run lost" : "Time expired"}</h2>
    <button className="extract-primary" onClick={onReplay}>Play again</button>
      <p>{extracted ? "You reached the portal. Only your carried relics count toward your score." : run.status === "dead" ? "Your health reached zero. Carried relics were lost; no gold was banked." : "The three-minute limit expired. Carried relics were lost; no gold was banked."}</p>
    </header>
    <div className="extraction-score"><span>Demo gold banked</span><strong>{run.banked}</strong><p>You banked {run.banked} demo gold.</p></div>
    <dl className="extraction-recap-stats">
      <div><dt>Rooms completed</dt><dd>{roomCount(run)} / 3</dd></div>
      <div><dt>Health remaining</dt><dd>{run.hp} / 100</dd></div>
      <div><dt>Run duration</dt><dd>{elapsed === null ? "Not recorded" : `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`}</dd></div>
      <div><dt>{extracted ? "Relics banked" : "Relics lost"}</dt><dd>{run.items.length} / 2</dd></div>
    </dl>
    <section aria-label="Loot breakdown">
      <h3>{extracted ? "What you banked" : "What you were carrying"}</h3>
      {run.items.length ? <ul className="extraction-relic-list">{run.items.map(item => <li key={item.room}><span>{ROOMS[item.room].name}<small>{extracted ? "Carried to the portal" : "Lost at the end of the run"}</small></span><strong>{item.value} gold</strong></li>)}</ul> : <p>No relics carried.</p>}
      <p className="extraction-total"><span>{extracted ? "Total banked" : "Carried gold lost"}</span><strong>{carried} gold</strong></p>
      <p className="extraction-recap-note">{extracted ? "Relics left behind or replaced are not included. Healing restores health, not gold." : "Gold is banked only after a successful portal extraction."}</p>
    </section>
    <details className="extraction-history"><summary>Room history · {run.history.length} events</summary>{run.history.length ? <ol>{run.history.map((entry, i) => <li key={i}>{entry}</li>)}</ol> : <p>No encounters completed.</p>}</details>
    <footer><p className="extraction-recap-note">Fictional score · no cash value. {storageAvailable ? "This run is saved only in this browser" : "Storage is unavailable; this recap lasts only for this session"}{run.endedAt === undefined ? "; older saves may have less detailed history" : ""}.</p><p className="extraction-recap-note">Start fresh with 100 HP, 3 minutes and an empty inventory.</p></footer>
  </section>;
}
