import {test,expect,type Page} from "@playwright/test";
import {prepareDaily} from "../src/game/extraction-challenge";
import {newRun,EXTRACTION_STORAGE} from "../src/game/extraction-rules";
import {RECORDS_KEY,emptyRecords,recordFromRun,addRecord} from "../src/game/extraction-records";
import {CHAMBERS} from "../src/game/extraction-chambers";

async function menu(page:Page,tab="Play mode") {
 await page.getByRole("button",{name:"Run menu",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Run menu",exact:true});
 await dialog.getByRole("tab",{name:tab,exact:true}).click();
 return dialog;
}
const readRun=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),EXTRACTION_STORAGE);

test("daily selection is explicit, immutable during play and pinned across UTC midnight/reload",async({page})=>{
 const start=Date.parse("2026-11-30T23:59:30Z");
 await page.clock.setFixedTime(start);
 await page.goto("/extraction");
 let dialog=await menu(page);
 await expect(dialog.getByRole("radio",{name:/Practice/})).toBeChecked();
 await dialog.getByRole("radio",{name:/Daily Challenge/}).check();
 await expect(dialog).toContainText("2026-11-30");
 expect(await readRun(page)).toBeNull();
 await dialog.getByRole("button",{name:"Back to game",exact:true}).click();
 await page.getByRole("button",{name:"Start run",exact:true}).click();
 await expect(page.getByRole("button",{name:"Inventory · 0/2"})).toBeVisible();
 const original=await readRun(page);
 expect(original.version).toBe(4);expect(original.mode).toBe("daily");expect(original.challenge.day).toBe("2026-11-30");
 dialog=await menu(page);
 await expect(dialog.getByRole("radio",{name:/Practice/})).toBeDisabled();
 await page.keyboard.press("Escape");
 await page.clock.setFixedTime(start+60000);
 await expect(page.getByLabel("Run status")).toContainText("2:00");
 await expect(page.locator(".extraction-intro")).toContainText("2026-11-30");
 await page.reload();
 await page.getByRole("button",{name:"Inventory · 0/2"}).waitFor();
 const restored=await readRun(page);
 expect(restored.runId).toBe(original.runId);expect(restored.challenge).toEqual(original.challenge);expect(restored.startedAt).toBe(original.startedAt);
 expect(restored.resumed).toBe(true);
 await page.clock.setFixedTime(start+181000);
 await expect(page.getByRole("heading",{name:"Time expired",level:2})).toBeVisible();
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).runs.length,RECORDS_KEY)).toBe(1);
 await page.getByRole("button",{name:"Play again",exact:true}).click();
 await page.getByRole("button",{name:"Inventory · 0/2"}).waitFor();
 const next=await readRun(page);
 expect(next.challenge.day).toBe("2026-12-01");expect(next.runId).not.toBe(original.runId);
});

function path(id:number,start:{x:number;y:number},end:{x:number;y:number}) {
 const q=[{...start,moves:[] as number[]}],seen=new Set([`${start.x},${start.y}`]);
 for(const point of q) {
  if(point.x===end.x&&point.y===end.y)return point.moves;
  [[0,-1],[1,0],[0,1],[-1,0]].forEach(([dx,dy],i)=>{const x=point.x+dx,y=point.y+dy,key=`${x},${y}`;if(CHAMBERS[id].map[y]?.[x]==="."&&!seen.has(key)){seen.add(key);q.push({x,y,moves:[...point.moves,i]});}});
 }
 throw new Error("unreachable");
}

test("daily third encounter, explicit inventory choice, extraction and records settle locally once",async({page})=>{
 const now=Date.now(),challenge=await prepareDaily(new Date(now).toISOString().slice(0,10));
 const run={...newRun(now,{mode:"daily",challenge}),chamberId:2,arenaPosition:{x:14,y:7},x:12,y:2,opened:3,items:[{room:0,value:challenge.rewards[0]},{room:1,value:challenge.rewards[1]}]};
 await page.addInitScript(({key,run})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(run));},{key:EXTRACTION_STORAGE,run});
 await page.goto("/extraction");
 await page.getByRole("button",{name:"Inspect encounter"}).click();
 await page.getByRole("button",{name:"Take relic",exact:true}).click();
 await expect(page.getByRole("dialog")).toContainText(`${challenge.rewards[2]} gold`);
 await page.getByRole("button",{name:"Leave item",exact:true}).click();
 const moveNames=["Move up","Move right","Move down","Move left"];
 for(const direction of path(2,{x:12,y:2},{x:2,y:7}))await page.getByRole("button",{name:moveNames[direction],exact:true}).click();
 await page.getByRole("button",{name:"Return to arena",exact:true}).click();
 const extract=page.getByRole("button",{name:"Hold to extract · E",exact:true});
 await extract.focus();await page.keyboard.down("Enter");
 await expect(page.getByRole("heading",{name:"Extraction complete",level:2})).toBeVisible({timeout:4000});await page.keyboard.up("Enter");
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).runs.length,RECORDS_KEY)).toBe(1);
 const book=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),RECORDS_KEY);
 expect(book.runs[0].banked).toBe(challenge.rewards[0]+challenge.rewards[1]);expect(book.runs[0].rooms).toBe(3);
 await expect(page.getByText("Personal best · local",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"View run details",exact:true}).click();
 await page.getByRole("button",{name:"View records",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Run menu",exact:true});
 await expect(dialog.getByRole("tab",{name:"Records",exact:true})).toBeFocused();
 await expect(dialog.getByRole("combobox",{name:"Mode",exact:true})).toHaveValue("daily");
 await expect(dialog).toContainText(`${book.runs[0].banked} gold`);
 await page.keyboard.press("Escape");await expect(page.getByRole("button",{name:"Run menu",exact:true})).toBeFocused();
 await page.reload();
 await page.getByRole("button",{name:"Play again",exact:true}).waitFor();
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).runs.length,RECORDS_KEY)).toBe(1);
});

test("challenge preparation failure is recoverable without starting a random substitute",async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(crypto.subtle,"digest",{value:()=>Promise.reject(new Error("unavailable"))}));
 await page.goto("/extraction");
 let dialog=await menu(page);
 await dialog.getByRole("radio",{name:/Daily Challenge/}).check();
 await page.keyboard.press("Escape");await page.getByRole("button",{name:"Start run",exact:true}).click();
 await expect(page.locator(".extraction-panel").getByRole("alert")).toContainText("Could not prepare");expect(await readRun(page)).toBeNull();
 await expect(page.getByRole("button",{name:"Start run",exact:true})).toBeEnabled();
 dialog=await menu(page);await dialog.getByRole("radio",{name:/Practice/}).check();await page.keyboard.press("Escape");
 await page.getByRole("button",{name:"Start run",exact:true}).click();
 await page.getByRole("button",{name:"Inventory · 0/2"}).waitFor();expect((await readRun(page)).mode).toBe("practice");
});

test("session-only results survive record storage failure and mode preference never touches hunt keys",async({page})=>{
 const now=Date.now(),run={...newRun(now-60000),endedAt:now,status:"extracted",banked:30,opened:1,items:[{room:0,value:30}]};
 await page.addInitScript(({run,key,recordsKey})=>{
  localStorage.setItem(key,JSON.stringify(run));localStorage.setItem("loot-practice-hunt:v1","sentinel");
  const setItem=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){if(k===recordsKey)throw new Error("full");return setItem.call(this,k,v);};
 },{run,key:EXTRACTION_STORAGE,recordsKey:RECORDS_KEY});
 await page.goto("/extraction");
 await expect(page.getByText("Session best · local",{exact:true})).toBeVisible();
 const dialog=await menu(page,"Records");await expect(dialog).toContainText("this session only");await expect(dialog).toContainText("30 gold");
 expect(await page.evaluate(()=>localStorage.getItem("loot-practice-hunt:v1"))).toBe("sentinel");
 await page.keyboard.press("Escape");await page.getByRole("button",{name:"Play again",exact:true}).click();
 await page.getByRole("button",{name:"Inventory · 0/2"}).waitFor();
});

for(const [width,height] of [[375,667],[768,900],[1280,720],[844,390],[1920,1080]]) {
 test(`records menu has keyboard tabs, scrolling and no game overflow at ${width}x${height}`,async({page})=>{
  await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});
  const now=Date.now(),run={...newRun(now-60000),endedAt:now,status:"extracted" as const,banked:30,opened:1,items:[{room:0,value:30}]};
  const record=recordFromRun(run)!;
  let book=emptyRecords();for(let i=0;i<25;i++)book=addRecord(book,{...record,runId:i.toString(16).padStart(32,"0"),endedAt:now-i}).book;
  await page.addInitScript(({book,key})=>localStorage.setItem(key,JSON.stringify(book)),{book,key:RECORDS_KEY});
  await page.goto("/extraction");
  const dialog=await menu(page);
  await dialog.getByRole("tab",{name:"Play mode",exact:true}).focus();await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("tab",{name:"Records",exact:true})).toBeFocused();
  await expect(dialog.getByRole("tabpanel")).toContainText("25 runs");
  await dialog.locator("summary").first().click();
  await expect(dialog.getByText(/Run [a-f0-9]{32}/).first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const close=dialog.getByRole("button",{name:"Close run menu"});const bounds=await close.boundingBox();expect(bounds!.y).toBeGreaterThanOrEqual(0);expect(bounds!.y+bounds!.height).toBeLessThan(height);
  expect(await dialog.getByRole("tabpanel").evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  await page.screenshot({path:`/tmp/hextract-records-${width}.png`});
  await page.keyboard.press("Escape");await expect(page.getByRole("button",{name:"Run menu",exact:true})).toBeFocused();
  const options=await menu(page);
  await options.getByRole("radio",{name:/Daily Challenge/}).check();await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Start run",exact:true}).click();
  await page.getByRole("button",{name:"Inventory · 0/2"}).waitFor();
  expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.locator(".extraction-panel").evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
  await page.screenshot({path:`/tmp/hextract-daily-${width}.png`});
 });
}
