import {test,expect} from "@playwright/test";
import {dangerStage,hazardView,initialHazards,SLIME_PATH,SPIKE_TILE,stepEnvironment} from "../src/game/extraction-hazards";
import {newRun,restoreExtraction,EXTRACTION_STORAGE,moveRun,openRoom,leaveChamber,EXTRACTION_PORTAL} from "../src/game/extraction-rules";
import {isWalkable,distance} from "../src/game/model";
import {QUESTS} from "../src/game/hunt-rules";

function advance(run:ReturnType<typeof newRun>,ms:number,start=run.startedAt){
  let next=run;
  for(let elapsed=100;elapsed<=ms;elapsed+=100) next=stepEnvironment(next,start+elapsed,100,true);
  if(ms%100) next=stepEnvironment(next,start+ms,ms%100,true);
  return next;
}

test("patrol, spike states, escalation and placements are deterministic and avoidable",()=>{
  const run=newRun(0);
  expect(hazardView(initialHazards()).slime).toEqual({x:6,y:6});
  expect(hazardView(advance(run,900).hazards!).slime).toEqual({x:7,y:6});
  expect(hazardView(advance(run,2700).hazards!).slime).toEqual({x:9,y:6});
  expect(hazardView(advance(run,3600).hazards!).slime).toEqual({x:8,y:6});
  expect(hazardView(advance(run,2399).hazards!).phase).toBe("Resting");
  expect(hazardView(advance(run,2400).hazards!).phase).toBe("Warning");
  expect(hazardView(advance(run,3600).hazards!).phase).toBe("Active");
  expect(hazardView(advance(run,4200).hazards!).phase).toBe("Resting");
  const almost=advance(run,89900);
  expect(dangerStage(run,89999)).toBe("Normal danger");
  expect(dangerStage(run,90000)).toBe("Heightened danger");
  expect(dangerStage(run,150000)).toBe("Escape now");
  const transition=stepEnvironment({...almost,hazards:{...almost.hazards!,spikeCycleMs:2500,spikeFast:false}},90000,100,true);
  expect(transition.hazards!.spikeFast).toBe(false);
  expect(hazardView(transition.hazards!).phase).toBe("Warning");
  const fast=stepEnvironment({...transition,hazards:{...transition.hazards!,spikeCycleMs:4100}},90100,100,true);
  expect(fast.hazards!.spikeFast).toBe(true);
  expect(fast.hazards!.spikeCycleMs).toBe(0);
  expect(hazardView({...initialHazards(),spikeFast:true,spikeCycleMs:1600}).phase).toBe("Warning");
  expect(hazardView({...initialHazards(),spikeFast:true,spikeCycleMs:2800}).phase).toBe("Active");
  expect(advance(run,10000)).toEqual(advance(run,10000));
  const blocked=new Set([...SLIME_PATH,SPIKE_TILE].map(p=>`${p.x},${p.y}`));
  for(const p of [...SLIME_PATH,SPIKE_TILE]) {expect(isWalkable(p.x,p.y)).toBe(true); expect(distance(p,EXTRACTION_PORTAL)).toBeGreaterThan(1);}
  const seen=new Set(["1,1"]),queue=[{x:1,y:1}];
  while(queue.length){const p=queue.shift()!;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const n={x:p.x+dx,y:p.y+dy},key=`${n.x},${n.y}`;if(isWalkable(n.x,n.y)&&!blocked.has(key)&&!seen.has(key)){seen.add(key);queue.push(n);}}}
  for(const target of [...QUESTS,EXTRACTION_PORTAL]) expect([...seen].some(key=>{const [x,y]=key.split(",").map(Number);return distance({x,y},target)<=1;})).toBe(true);
});

test("movement collision, environmental cooldown, actual damage and death",()=>{
  const base={...newRun(0),x:5,y:6,hazards:{...initialHazards(),elapsedMs:1000,immuneUntilMs:0}};
  const hit=stepEnvironment(base,1000,0,true,r=>moveRun(r,1));
  expect(hit.hp).toBe(90);expect(hit.history.at(-1)).toBe("Slime hit: lost 10 HP.");
  expect(stepEnvironment(hit,1000,0,true).hp).toBe(90);
  const again=stepEnvironment({...hit,hazards:{...hit.hazards!,elapsedMs:2000}},2000,0,true);
  expect(again.hp).toBe(80);
  const spike=stepEnvironment({...base,...SPIKE_TILE,hazards:{...base.hazards,spikeCycleMs:3600}},3600,0,true);
  expect(spike.hp).toBe(80);
  const dead=stepEnvironment({...base,x:6,hp:5},1000,0,true);
  expect(dead.status).toBe("dead");expect(dead.hp).toBe(0);expect(dead.banked).toBe(0);expect(dead.endedAt).toBe(1000);
  expect(dead.history.at(-1)).toBe("Slime hit: lost 5 HP.");
  expect(stepEnvironment(dead,2000,100,true)).toBe(dead);
  const timed=stepEnvironment({...base,x:6},180000,100,true);
  expect(timed.status).toBe("timed_out");expect(timed.hp).toBe(100);
});

test("dialogs, chambers, hidden tabs and offline gaps never accumulate damage",()=>{
  const run={...newRun(0),x:6,y:6};
  expect(stepEnvironment(run,1000,100,false)).toBe(run);
  const chamber={...run,chamberId:0};
  expect(stepEnvironment(chamber,1000,100,true)).toBe(chamber);
  const gap=stepEnvironment(run,10000,10000,true);
  expect(gap.hp).toBe(100);expect(gap.hazards!.elapsedMs).toBe(0);
  const offered={...run,offer:{room:0,value:30}};
  expect(stepEnvironment(offered,1000,100,true)).toBe(offered);
  const expired=stepEnvironment(run,180000,100,false);
  expect(expired.status).toBe("timed_out");
});

test("reload compatibility, grace periods and room damage remain distinct",()=>{
  const original={...newRun(0),hp:70,opened:3,items:[{room:0,value:23}],hazards:{...initialHazards(),elapsedMs:2300,immuneUntilMs:2300}};
  const restored=restoreExtraction(JSON.stringify(original),5000)!;
  expect(restored.hp).toBe(70);expect(restored.items).toEqual(original.items);expect(restored.startedAt).toBe(0);
  expect(restored.hazards!.elapsedMs).toBe(2300);expect(restored.hazards!.immuneUntilMs).toBe(3300);
  const old=restoreExtraction(JSON.stringify({...original,version:2}),5000)!;
  expect(old.version).toBe(2);expect(old.hazards).toBeUndefined();
  expect(stepEnvironment(old,6000,100,true)).toBe(old);
  expect(restoreExtraction(JSON.stringify({...original,hazards:{...original.hazards,slimeIndex:99}}),5000)).toBeNull();
  const returned=leaveChamber({...original,chamberId:0,arenaPosition:{x:4,y:1},x:2,y:7});
  expect(returned.hazards!.immuneUntilMs).toBe(3300);
  const curse=openRoom({...newRun(0),chamberId:0,x:12,y:2,hp:15,cursed:true},0,"loot",true,20,1000);
  expect(curse.status).toBe("dead");
  const trap=openRoom({...newRun(0),chamberId:1,x:12,y:2},1,"loot",false,45,1000);
  expect(trap.hp).toBe(80);
});

test("real hazard damage is paused in inventory while deadline continues",async({page})=>{
  const start=Date.now();
  await page.clock.setFixedTime(start);
  const run={...newRun(start),...SPIKE_TILE,hazards:{...initialHazards(),elapsedMs:1000,immuneUntilMs:0,spikeCycleMs:3500}};
  await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify(run)),{key:EXTRACTION_STORAGE,run});
  await page.goto("/extraction");
  // Recovery grants one second of environmental protection.
  await page.getByRole("button",{name:"Inventory · 0/2"}).click();
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),EXTRACTION_STORAGE);
  await page.clock.setFixedTime(start+2000);
  await page.waitForTimeout(250);
  await expect(page.getByLabel("Run status")).toContainText("2:58");
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).hp,EXTRACTION_STORAGE)).toBe(saved.hp);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:"Inventory · 0/2"})).toBeFocused();
});

test("new runs disclose hazards; legacy runs do not silently acquire them",async({page})=>{
  await page.goto("/extraction");
  await page.getByRole("button",{name:"Run menu",exact:true}).click();
  await page.getByRole("tab",{name:"How to survive"}).click();
  const help=page.getByRole("dialog",{name:"Run menu",exact:true});
  await expect(help).toContainText("Slime · 10 HP");
  await expect(help.getByRole("tab",{name:"How to survive"})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button",{name:"Run menu",exact:true})).toBeFocused();
  await page.getByRole("button",{name:"Start run",exact:true}).click();
  await expect(page.getByLabel("Danger stage")).toHaveText(/Normal danger/);
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),EXTRACTION_STORAGE);
  expect(saved.version).toBe(4);expect(saved.hazards).toBeDefined();
  await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify({...run,version:2,hazards:undefined})),{key:EXTRACTION_STORAGE,run:saved});
  await page.reload();
  await expect(page.getByRole("button",{name:"Inventory · 0/2"})).toBeVisible();
  await expect(page.getByLabel("Danger stage")).toHaveCount(0);
});

test("browser spike hits update HP and history while rest and warning permit escape",async({page})=>{
  const start=Date.now();
  await page.clock.install({time:start});
  const run={...newRun(start),...SPIKE_TILE};
  await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify(run)),{key:EXTRACTION_STORAGE,run});
  await page.goto("/extraction");
  await page.getByRole("button",{name:"Inventory · 0/2"}).waitFor();
  await page.clock.runFor(4000);
  await expect(page.getByLabel("Run status")).toContainText("80 / 100");
  const before=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),EXTRACTION_STORAGE);
  expect(before.history).toContain("Spikes hit: lost 20 HP.");
  // A legal movement leaves the spike tile; another complete cycle cannot hit remotely.
  await page.getByRole("button",{name:"Move up",exact:true}).click();
  await page.clock.runFor(4500);
  await expect(page.getByLabel("Run status")).toContainText("80 / 100");
});
