import { EXTRACTION_REVISION, validDay, type RunMode } from "./extraction-challenge";
import { ROOMS, roomCount, type ExtractionRun, type Item } from "./extraction-rules";

export const RECORDS_KEY = "hextract:extraction:records:v1";
export type RunRecord = {
  runId: string; mode: RunMode; rulesRevision: string; day?: string;
  status: "extracted" | "dead" | "timed_out"; banked: number; elapsedMs: number; endedAt: number;
  rooms: number; hp: number; items: Item[]; history: string[]; resumed: boolean;
};
export type RecordBook = { version: 1; selectedMode: RunMode; runs: RunRecord[]; bests: RunRecord[] };
export const emptyRecords = (): RecordBook => ({ version: 1, selectedMode: "practice", runs: [], bests: [] });
export function compareRecords(a: RunRecord, b: RunRecord) {
  return b.banked - a.banked || a.elapsedMs - b.elapsedMs || (a.runId < b.runId ? -1 : a.runId > b.runId ? 1 : 0);
}
export const recordGroup = (r: Pick<RunRecord, "rulesRevision" | "mode" | "day">) => `${r.rulesRevision}:${r.mode}:${r.day ?? ""}`;
export function validRecord(value: unknown): value is RunRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as RunRecord;
  if (typeof r.runId !== "string" || !/^[a-f0-9]{32}$/.test(r.runId) || r.rulesRevision !== EXTRACTION_REVISION || !["practice","daily"].includes(r.mode) || (r.mode === "daily" ? !validDay(r.day) : r.day !== undefined)) return false;
  if (!["extracted","dead","timed_out"].includes(r.status) || !Number.isInteger(r.banked) || r.banked < 0 || !Number.isInteger(r.elapsedMs) || r.elapsedMs < 0 || r.elapsedMs > 180000 || !Number.isSafeInteger(r.endedAt) || r.endedAt < 0 || !Number.isInteger(r.rooms) || r.rooms < 0 || r.rooms > 3 || !Number.isInteger(r.hp) || r.hp < 0 || r.hp > 100 || typeof r.resumed !== "boolean") return false;
  if (!Array.isArray(r.items) || r.items.length > 2 || r.items.length > r.rooms || new Set(r.items.map(i=>i?.room)).size !== r.items.length || !r.items.every(i=>i && Number.isInteger(i.room) && ROOMS[i.room] && Number.isInteger(i.value) && i.value >= ROOMS[i.room].min && i.value <= ROOMS[i.room].max)) return false;
  return (r.status === "extracted" ? r.banked === r.items.reduce((sum,i)=>sum+i.value,0) && r.hp>0 : r.banked === 0)
    && (r.status !== "dead" || r.hp === 0) && (r.status !== "timed_out" || r.elapsedMs === 180000)
    && Array.isArray(r.history) && r.history.length<=512 && r.history.every(line=>typeof line === "string" && line.length<=500);
}
export function recordFromRun(run: ExtractionRun): RunRecord | null {
  if (run.version !== 4 || run.status === "active" || !run.runId || !run.mode || run.endedAt === undefined) return null;
  const record = { runId: run.runId, mode: run.mode, rulesRevision: run.rulesRevision!, ...(run.mode === "daily" ? {day:run.challenge?.day} : {}), status:run.status, banked:run.banked, elapsedMs:run.endedAt-run.startedAt, endedAt:run.endedAt, rooms:roomCount(run), hp:run.hp, items:run.items, history:run.history, resumed:!!run.resumed };
  return validRecord(record) ? record : null;
}
function trimBook(book: RecordBook): RecordBook {
  const latest = [...new Map(book.runs.map(r=>[r.runId,r])).values()].sort((a,b)=>b.endedAt-a.endedAt || a.runId.localeCompare(b.runId));
  const runs = (["practice","daily"] as const).flatMap(mode=>latest.filter(r=>r.mode===mode).slice(0,100));
  const bests = new Map<string,RunRecord>();
  for(const r of [...book.bests,...latest]) if(r.status === "extracted") {
    const group=recordGroup(r), previous=bests.get(group);
    if(!previous || compareRecords(r,previous)<0) bests.set(group,r);
  }
  const days=[...new Set([...bests.values()].filter(r=>r.mode==="daily").map(r=>r.day!))].sort().reverse().slice(0,30);
  return {...book,runs,bests:[...bests.values()].filter(r=>r.mode==="practice" || days.includes(r.day!))};
}
export function decodeRecords(raw: string | null): RecordBook {
  if (!raw) return emptyRecords();
  try {
    const value=JSON.parse(raw);
    if(value?.version!==1 || !Array.isArray(value.runs) || !Array.isArray(value.bests)) return emptyRecords();
    return trimBook({version:1,selectedMode:value.selectedMode==="daily"?"daily":"practice",runs:value.runs.filter(validRecord),bests:value.bests.filter(validRecord)});
  } catch {return emptyRecords();}
}
export function addRecord(book: RecordBook, record: RunRecord): {book: RecordBook; improved: boolean} {
  if(!validRecord(record)) return {book,improved:false};
  const previous=book.bests.find(r=>recordGroup(r)===recordGroup(record));
  const improved=record.status==="extracted" && (!previous || record.banked>previous.banked || (record.banked===previous.banked && record.elapsedMs<previous.elapsedMs));
  // An immutable run ID gets one terminal entry. Recovery may only annotate it as resumed.
  const existing=book.runs.find(r=>r.runId===record.runId) ?? book.bests.find(r=>r.runId===record.runId);
  const runs=existing ? book.runs.map(r=>r.runId===record.runId?{...r,resumed:r.resumed||record.resumed}:r) : [...book.runs,record];
  return {book:trimBook({...book,runs}),improved:!existing && improved};
}
export function rankedRecords(book: RecordBook, mode: RunMode, day?: string) {
  return [...new Map([...book.bests,...book.runs].map(r=>[r.runId,r])).values()].filter(r=>r.mode===mode && r.rulesRevision===EXTRACTION_REVISION && (mode!=="daily" || r.day===day) && r.status==="extracted").sort(compareRecords);
}

export function mergeRecords(disk:RecordBook, memory:RecordBook):RecordBook {
  return trimBook({version:1,selectedMode:memory.selectedMode,runs:[...disk.runs,...memory.runs],bests:[...disk.bests,...memory.bests]});
}
