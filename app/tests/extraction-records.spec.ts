import {test,expect} from "@playwright/test";
import {EXTRACTION_REVISION,dailySeed,prepareDaily,utcDay} from "../src/game/extraction-challenge";
import {newRun,openRoom,restoreExtraction,ROOMS} from "../src/game/extraction-rules";
import {addRecord,compareRecords,decodeRecords,emptyRecords,mergeRecords,rankedRecords,recordFromRun,validRecord,type RunRecord} from "../src/game/extraction-records";

const id=(n:number)=>n.toString(16).padStart(32,"0");
function row(n:number,extra:Partial<RunRecord>={}):RunRecord {
 return {runId:id(n),mode:"practice",rulesRevision:EXTRACTION_REVISION,status:"extracted",banked:30,elapsedMs:60000,endedAt:100000+n,rooms:1,hp:100,items:[{room:0,value:30}],history:["Safe Vault: found 30 demo gold."],resumed:false,...extra};
}

test("daily SHA-256 fixtures, UTC boundaries and ranges are stable",async()=>{
 const daily=await prepareDaily("2026-11-30");
 expect(daily.rewards).toEqual([25,56,21,82,84,189]);
 expect(await prepareDaily("2026-11-30")).toEqual(daily);
 expect(utcDay(Date.parse("2026-12-01T00:00:00+05:45"))).toBe("2026-11-30");
 expect(utcDay(Date.parse("2026-12-01T00:00:00Z"))).toBe("2026-12-01");
 for(let d=1;d<=30;d++) {
  const challenge=await prepareDaily(`2026-11-${String(d).padStart(2,"0")}`);
  challenge.rewards.forEach((value,i)=>{expect(value).toBeGreaterThanOrEqual(ROOMS[i].min);expect(value).toBeLessThanOrEqual(ROOMS[i].max);});
 }
 await expect(prepareDaily("2026-02-31")).rejects.toThrow();
});

test("daily sampling rejects biased tail values rather than using modulo directly",async()=>{
 const original=crypto.subtle.digest;
 Object.defineProperty(crypto.subtle,"digest",{configurable:true,value:async (_algorithm:unknown,bytes:BufferSource)=>{
  const text=new TextDecoder().decode(bytes);
  return new Uint8Array(text.endsWith("draw:0")?[255,255,255,255]:[0,0,0,0]).buffer;
 }});
 try {expect((await prepareDaily("2026-11-30")).rewards).toEqual(ROOMS.map(room=>room.min));}
 finally {Object.defineProperty(crypto.subtle,"digest",{configurable:true,value:original});}
});

test("daily rooms use pinned rewards in any order and recovery does not reroll",async()=>{
 const challenge=await prepareDaily("2026-11-30");
 for(const order of [[0,3,2],[2,0,3],[3,2,0]]) {
  let run=newRun(1000,{mode:"daily",challenge});
  for(const room of order) run=openRoom({...run,chamberId:room,arenaPosition:{x:4,y:1},x:12,y:2},room,"loot",true,999,2000);
  const items=[...run.items,run.offer!];
  expect(items.every(item=>item.value===challenge.rewards[item.room])).toBe(true);
  const restored=restoreExtraction(JSON.stringify(run),5000)!;
  expect(restored.challenge).toEqual(challenge);expect(restored.runId).toBe(run.runId);expect(restored.resumed).toBe(true);
 }
 const practice=openRoom({...newRun(1000),chamberId:0,x:12,y:2},0,"loot",true,37);
 expect(practice.items[0].value).toBe(37);
 expect(()=>newRun(1000,{mode:"daily"})).toThrow();
 for(const version of [1,2,3]) {
  const legacy=restoreExtraction(JSON.stringify({...newRun(1000),version}),5000)!;
  expect(legacy.version).toBe(version===1?2:version);
  expect(recordFromRun({...legacy,status:"extracted",endedAt:6000})).toBeNull();
 }
 expect(restoreExtraction(JSON.stringify({...newRun(1000),rulesRevision:"unknown"}),5000)).toBeNull();
});

test("records derive terminal sums, exact milliseconds and failure outcomes",()=>{
 const run={...newRun(1000,{runId:id(1)}),status:"extracted" as const,endedAt:61001,items:[{room:0,value:30}],opened:1,banked:30};
 expect(recordFromRun(run)?.elapsedMs).toBe(60001);
 expect(recordFromRun({...run,status:"active"})).toBeNull();
 expect(recordFromRun({...run,banked:999})).toBeNull();
 expect(recordFromRun({...run,endedAt:100})).toBeNull();
 const failure={...run,status:"dead" as const,hp:0,banked:0};
 expect(recordFromRun(failure)?.banked).toBe(0);
 expect(validRecord(row(1,{items:[{room:0,value:30},{room:0,value:30}],rooms:2,banked:60}))).toBe(false);
 expect(validRecord(row(1,{status:"timed_out",banked:0,elapsedMs:179999}))).toBe(false);
});

test("rankings use gold then milliseconds then run ID; failures have no rank",()=>{
 let book=emptyRecords();
 for(const r of [row(4),row(3,{elapsedMs:60001}),row(2),row(1,{status:"dead",hp:0,banked:0,elapsedMs:1000}),row(5,{banked:40,items:[{room:0,value:40}],elapsedMs:90000})]) book=addRecord(book,r).book;
 expect(rankedRecords(book,"practice").map(r=>r.runId)).toEqual([id(5),id(2),id(4),id(3)]);
 const repeated=addRecord(book,row(2,{banked:40,items:[{room:0,value:40}]}));
 expect(repeated.book.runs.find(r=>r.runId===id(2))!.banked).toBe(30);
 expect(repeated.improved).toBe(false);
 expect(compareRecords(row(2),row(3))).toBeLessThan(0);
 expect(addRecord(emptyRecords(),row(1)).improved).toBe(true);
});

test("practice, daily dates, retention and archived bests remain separate",()=>{
 let book=addRecord(emptyRecords(),row(1,{banked:40,items:[{room:0,value:40}],endedAt:1})).book;
 for(let i=2;i<=120;i++) book=addRecord(book,row(i)).book;
 expect(book.runs).toHaveLength(100);expect(book.bests[0].runId).toBe(id(1));
 expect(rankedRecords(book,"practice")[0].runId).toBe(id(1));
 for(let d=1;d<=31;d++) book=addRecord(book,row(200+d,{mode:"daily",day:`2026-12-${String(d).padStart(2,"0")}`})).book;
 expect(book.bests.filter(r=>r.mode==="daily")).toHaveLength(30);
 expect(book.bests.some(r=>r.day==="2026-12-01")).toBe(false);
 expect(rankedRecords(book,"daily","2026-12-02")).toHaveLength(1);
 expect(book.runs.filter(r=>r.mode==="practice")).toHaveLength(100);
 const restored=decodeRecords(JSON.stringify(book));expect(restored).toEqual(book);
 const merged=mergeRecords(restored,restored);expect(merged.runs).toHaveLength(131);
 expect(merged.runs.filter(r=>r.runId===id(1))).toHaveLength(0);
});

test("malformed record storage cannot become an official or ranked result",()=>{
 expect(decodeRecords("bad")).toEqual(emptyRecords());
 expect(decodeRecords(JSON.stringify({version:999,runs:[row(1)],bests:[]}))).toEqual(emptyRecords());
 const book=decodeRecords(JSON.stringify({version:1,selectedMode:"daily",runs:[row(1),{...row(2),banked:1e9},{...row(3),rulesRevision:"unknown"}],bests:[]}));
 expect(book.runs).toHaveLength(1);expect(book.selectedMode).toBe("daily");
 expect(dailySeed("2026-11-30")).toContain(EXTRACTION_REVISION);
});
