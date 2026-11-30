import { useState } from "react";
import Link from "next/link";
import { competitionEnabled } from "../lib/extraction-chain";
import { EXTRACTION_REVISION, utcDay, type RunMode } from "./extraction-challenge";
import { compareRecords, rankedRecords, recordGroup, type RecordBook, type RunRecord } from "./extraction-records";
import { ROOMS } from "./extraction-rules";

export function formatDuration(ms:number) {
  return `${Math.floor(ms/60000)}:${String(Math.floor(ms%60000/1000)).padStart(2,"0")}.${String(ms%1000).padStart(3,"0")}`;
}
function RecordDetails({record}:{record:RunRecord}) {
  return <div className="extraction-record-details"><p>Run {record.runId} · {record.rulesRevision}{record.resumed ? " · Resumed" : ""}</p>
    <ul>{record.items.map(item=><li key={item.room}>{ROOMS[item.room].name}: {item.value} demo gold {record.status==="extracted"?"banked":"lost"}</li>)}</ul>
    {!record.items.length && <p>No relics carried.</p>}
    {record.history.length>0 && <ol>{record.history.map((event,i)=><li key={i}>{event}</li>)}</ol>}
  </div>;
}
export function ExtractionRecords({book,day,persistent,initialMode}:{book:RecordBook;day:string;persistent:boolean;initialMode?:RunMode}) {
  const [mode,setMode]=useState<RunMode>(initialMode ?? book.selectedMode);
  const [selectedDay,setDay]=useState(day);
  const [view,setView]=useState("ranking");
  const days=[...new Set([day,...book.runs.filter(r=>r.mode==="daily").map(r=>r.day!),...book.bests.filter(r=>r.mode==="daily").map(r=>r.day!)])].sort().reverse();
  const group=recordGroup({mode,day:mode==="daily"?selectedDay:undefined,rulesRevision:EXTRACTION_REVISION});
  const sample=book.runs.filter(r=>recordGroup(r)===group);
  const best=book.bests.find(r=>recordGroup(r)===group);
  const rows=view==="ranking" ? rankedRecords(book,mode,selectedDay) : [...sample].sort((a,b)=>b.endedAt-a.endedAt || compareRecords(a,b));
  const successes=sample.filter(r=>r.status==="extracted").length;
  return <section aria-label="Local extraction records">
    <p>Personal records · {persistent?"this browser only":"this session only"}. These editable scores are not verified or shared with other players.</p>
    <div className="extraction-record-filters">
      <label>Mode<select value={mode} onChange={e=>setMode(e.target.value as RunMode)}><option value="practice">Practice</option><option value="daily">Daily Challenge</option></select></label>
      <label>View<select value={view} onChange={e=>setView(e.target.value)}><option value="ranking">Rankings</option><option value="history">Run history</option></select></label>
      {mode==="daily" && <label>UTC date<select value={selectedDay} onChange={e=>setDay(e.target.value)}>{days.map(date=><option key={date}>{date}</option>)}</select></label>}
    </div>
    <p className="extraction-record-best">Personal best: {best?`${best.banked} gold · ${formatDuration(best.elapsedMs)}`:"No successful extraction yet"}</p>
    <p>Retained sample: {sample.length} runs · Survival: {sample.length?`${Math.round(successes/sample.length*100)}%`:"—"} · Average rooms: {sample.length?(sample.reduce((sum,r)=>sum+r.rooms,0)/sample.length).toFixed(1):"—"}</p>
    <p className="extraction-recap-note">Latest 100 runs per mode, plus archived personal bests. Failures appear in history with zero gold and no rank. Rules: {EXTRACTION_REVISION}.</p>
    {rows.length ? <ol className="extraction-record-list">{rows.map((r,index)=><li key={r.runId}><details>
      <summary><span>{view==="ranking"?`#${index+1}`:r.status==="extracted"?"Extracted":r.status==="dead"?"Lost":"Expired"}</span><strong>{r.banked} gold</strong><span>{formatDuration(r.elapsedMs)}</span><span>{r.rooms}/3 rooms</span></summary>
      <p>{utcDay(r.endedAt)} · {r.resumed?"Resumed run":"Fresh run"}{!sample.some(item=>item.runId===r.runId)?" · Archived best":""}</p>
      <RecordDetails record={r}/>
    </details></li>)}</ol> : <p role="status">{view==="ranking"?"No successful extractions for this selection. Finish a run to set your first local score.":"No completed runs for this selection yet."}</p>}
    <section className="extraction-official"><h3>{competitionEnabled ? "Registered devnet prototype" : "Official competition — unavailable"}</h3><p>These local scores cannot be submitted as verified results. Onchain extraction uses a separate registered entry and committed program receipts. No prizes or mainnet entry.</p><Link className="extraction-back" href="/extraction/competition">{competitionEnabled ? "Open onchain extraction" : "Onchain release status"}</Link></section>
  </section>;
}
