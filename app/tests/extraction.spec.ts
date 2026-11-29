import { test, expect } from "@playwright/test";
import { decideOffer, expire, extractRun, newRun, openRoom, roomCount, ROOMS, EXTRACTION_STORAGE, enterChamber, leaveChamber, restoreExtraction, moveRun } from "../src/game/extraction-rules";
import { QUESTS, STEP_DELTAS } from "../src/game/hunt-rules";
import { CHAMBERS, CHAMBER_SPAWN } from "../src/game/extraction-chambers";
import type { Direction, Point } from "../src/game/model";

function chamberPath(id: number, start: Point, target: Point): Direction[] {
  const queue = [{point:start, path:[] as Direction[]}];
  const seen = new Set([`${start.x},${start.y}`]);
  for (const {point, path} of queue) {
    if (point.x === target.x && point.y === target.y) return path;
    STEP_DELTAS.forEach(([dx,dy], i) => {
      const next = {x:point.x+dx,y:point.y+dy}, key = `${next.x},${next.y}`;
      if (CHAMBERS[id].map[next.y]?.[next.x] === "." && !seen.has(key)) {seen.add(key);queue.push({point:next,path:[...path,i as Direction]});}
    });
  }
  throw new Error("Unreachable chamber target");
}
const moveNames = ["Move up", "Move right", "Move down", "Move left"];

test("six encounters, room limits, inventory and curse resolve once", () => {
  for (let id = 0; id < 6; id++) {
    const start = { ...newRun(1000), chamberId: id, x: 12, y: 2 };
    const result = openRoom(start, id, "loot", true, ROOMS[id].min);
    expect(result.opened).toBe(1 << id);
    expect(result.items[0].value).toBe(ROOMS[id].min);
    expect(openRoom(result, id, "loot", true, ROOMS[id].min)).toBe(result);
  }
  const failed = openRoom({ ...newRun(1000), chamberId: 1, x: 12, y: 2, hp: 20 }, 1, "loot", false, 45);
  expect(failed.status).toBe("dead"); expect(failed.banked).toBe(0);
  const healed = openRoom({ ...newRun(1000), chamberId: 2, x: 12, y: 2, hp: 90 }, 2, "heal", true, 15);
  expect(healed.hp).toBe(100); expect(healed.items).toEqual([]);
  const cursed = openRoom({ ...newRun(1000), chamberId: 3, x: 12, y: 2 }, 3, "loot", true, 80);
  const next = openRoom({ ...cursed, chamberId: 0, x: 12, y: 2 }, 0, "loot", true, 20);
  expect(next.hp).toBe(85); expect(next.cursed).toBe(false);
  const offered = openRoom({ ...next, chamberId: 4, x: 12, y: 2 }, 4, "loot", true, 10);
  expect(roomCount(offered)).toBe(3); expect(offered.offer?.value).toBe(10);
  const replaced = decideOffer(offered, 0);
  expect(replaced.items.map(i => i.value)).toEqual([10, 20]);
  expect(openRoom({ ...replaced, chamberId: 5, x: 12, y: 2 }, 5, "loot", true, 150).opened).toBe(replaced.opened);
  expect(decideOffer(offered, null).items).toEqual(offered.items);
});

test("extraction checks position, pending offers, deadline and exactly once", () => {
  const start = newRun(1000);
  expect(extractRun(start, 2000)).toBe(start);
  const atExit = { ...start, x: 13, y: 8, items: [{room:0,value:40}] };
  const extracted = extractRun(atExit, 2999);
  expect(extracted.banked).toBe(40); expect(extracted.status).toBe("extracted");
  expect(extractRun(extracted, 3000)).toBe(extracted);
  expect(extractRun({ ...atExit, offer: {room:1,value:45} }, 2000).status).toBe("active");
  expect(expire(atExit, 181000).status).toBe("timed_out");
  expect(extractRun(atExit, 181000).banked).toBe(0);
});

for (const viewport of [{width:375,height:667},{width:768,height:900},{width:1280,height:720},{width:844,height:390}]) {
  test(`extraction practice loads and opens a room at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/extraction");
    await page.getByRole("button", {name:"Start run"}).click();
    await page.getByRole("button", {name:"Move right"}).click();
    await page.getByRole("button", {name:"Move right"}).click();
    await page.getByRole("button", {name:"Move right"}).click();
    await page.getByRole("button", {name:"Move down"}).click();
    await page.getByRole("button", {name:"Enter chamber"}).click();
    await expect(page.getByLabel("Current location")).toContainText("Inside Safe Vault");
    for (const step of chamberPath(0, CHAMBER_SPAWN, CHAMBERS[0].encounter)) await page.getByRole("button", {name:moveNames[step],exact:true}).click();
    await page.getByRole("button", {name:"Inspect encounter"}).click();
    await expect(page.getByRole("dialog")).toContainText("Safe Vault");
    await page.getByRole("button", {name:"Open room"}).click();
    await expect(page.getByLabel("Run status")).toContainText("1 / 3");
    const before = await page.evaluate(key => localStorage.getItem(key), EXTRACTION_STORAGE);
    await page.reload();
    await expect(page.getByLabel("Run status")).toContainText("1 / 3");
    const after = await page.evaluate(key => localStorage.getItem(key), EXTRACTION_STORAGE);
    expect(JSON.parse(after!).items).toEqual(JSON.parse(before!).items);
    expect(JSON.parse(after!).chamberId).toBe(0);
    for (const step of chamberPath(0, CHAMBERS[0].encounter, CHAMBER_SPAWN)) await page.getByRole("button", {name:moveNames[step],exact:true}).click();
    await page.getByRole("button", {name:"Return to arena"}).click();
    await expect(page.getByLabel("Current location")).toHaveText("Dungeon arena");
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).x, EXTRACTION_STORAGE)).toBe(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("touch hold requires two seconds and release interrupts", async ({page}) => {
  const run = { ...newRun(Date.now()), x:13, y:8, items:[{room:0,value:35}] };
  await page.addInitScript(({key, value}) => localStorage.setItem(key, JSON.stringify(value)), {key:EXTRACTION_STORAGE,value:run});
  await page.goto("/extraction");
  const button = page.getByRole("button", { name: "Hold to extract · E" });
  await button.waitFor();
  const bounds = await button.boundingBox();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: bounds!.x + bounds!.width / 2, y: bounds!.y + bounds!.height / 2 }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByText("Extraction portal", {exact:true})).toBeVisible();
  await button.focus(); await page.keyboard.down("Enter");
  await expect(page.getByRole("heading", {name:"Extraction complete", level:2})).toBeVisible({timeout:4000});
  await page.keyboard.up("Enter");
  await expect(page.getByText(/banked 35 demo gold/)).toBeVisible();
});

test("unavailable storage leaves practice playable", async ({page}) => {
  await page.addInitScript(() => { Object.defineProperty(window, "localStorage", {get: () => { throw new Error("unavailable"); }}); });
  await page.goto("/extraction");
  await expect(page.getByRole("status").filter({hasText:"storage is unavailable"})).toBeVisible();
  await page.getByRole("button", {name:"Start run"}).click();
  await expect(page.getByText("Explore the dungeon")).toBeVisible();
});

test("reload respects elapsed time and retains an unresolved inventory choice", async ({page}) => {
  const now = Date.now();
  const run = { ...newRun(now - 120_000), x: 12, y: 2, opened: 25, items:[{room:0,value:35},{room:3,value:80}], offer:{room:4,value:50} };
  await page.clock.setFixedTime(now);
  await page.addInitScript(({key, value}) => localStorage.setItem(key, JSON.stringify(value)), {key:EXTRACTION_STORAGE,value:run});
  await page.goto("/extraction");
  await expect(page.getByRole("dialog")).toContainText("Inventory full");
  await expect(page.getByLabel("Run status")).toContainText("1:00");
  await page.getByRole("button", {name:"Leave item"}).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.clock.setFixedTime(now + 61_000);
  await expect(page.getByRole("heading", {name:"Time expired", level:2})).toBeVisible();
  await expect(page.getByText(/banked 0 demo gold/)).toBeVisible();
});

test("room dialog supports Escape and restores focus", async ({page}) => {
  const run = { ...newRun(Date.now()), chamberId:0, arenaPosition:{x:4,y:1}, x:12, y:2 };
  await page.addInitScript(({key, value}) => localStorage.setItem(key, JSON.stringify(value)), {key:EXTRACTION_STORAGE,value:run});
  await page.goto("/extraction");
  const inspect = page.getByRole("button", {name:"Inspect encounter"});
  await inspect.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(inspect).toBeFocused();
});

test("chambers require an arena door, legal movement, local interaction and a physical return", () => {
  expect(new Set(CHAMBERS.map(c => c.id)).size).toBe(6);
  for (const chamber of CHAMBERS) {
    expect(chamber.map).toHaveLength(10);
    expect(chamber.map.every(row => row.length === 16)).toBe(true);
    const arena = {...newRun(1000),x:QUESTS[chamber.id].x,y:QUESTS[chamber.id].y-1};
    const inside = enterChamber(arena,chamber.id);
    expect(inside.chamberId).toBe(chamber.id);
    expect(inside.arenaPosition).toEqual({x:arena.x,y:arena.y});
    expect(enterChamber(inside,(chamber.id+1)%6)).toBe(inside);
    expect(openRoom(inside,chamber.id,"loot",true,ROOMS[chamber.id].min)).toBe(inside);
    expect(openRoom(arena,chamber.id,"loot",true,ROOMS[chamber.id].min)).toBe(arena);
    const reached=chamberPath(chamber.id,CHAMBER_SPAWN,chamber.encounter).reduce(moveRun,inside);
    expect({x:reached.x,y:reached.y}).toEqual(chamber.encounter);
    expect(leaveChamber(reached)).toBe(reached);
    expect(extractRun({...reached,x:14,y:8},1001).status).toBe("active");
    const resolved=openRoom(reached,chamber.id,"loot",true,ROOMS[chamber.id].min);
    const restored=restoreExtraction(JSON.stringify(resolved),1001)!;
    expect(restored.chamberId).toBe(chamber.id);
    expect(restored.items).toEqual(resolved.items);
    const returned=leaveChamber(chamberPath(chamber.id,chamber.encounter,CHAMBER_SPAWN).reduce(moveRun,restored));
    expect(returned.chamberId).toBeNull();
    expect({x:returned.x,y:returned.y}).toEqual({x:arena.x,y:arena.y});
    expect(enterChamber(returned,chamber.id)).toBe(returned);
  }
  const wall = {...newRun(1000),chamberId:0,x:1,y:1};
  expect(moveRun(wall,0)).toBe(wall);
  expect(enterChamber(newRun(1000),0).chamberId).toBeNull();
  const old = {...newRun(1000),version:1};
  const recovered = restoreExtraction(JSON.stringify(old),2000)!;
  expect(recovered.version).toBe(2); expect(recovered.chamberId).toBeNull();
});

for (let id=0;id<6;id++) test(`walk through guardian ${id+1} into its chamber and back`,async({page})=>{
  await page.clock.setFixedTime(Date.now());
  await page.emulateMedia({reducedMotion:"reduce"});
  const run={...newRun(Date.now()),x:QUESTS[id].x,y:QUESTS[id].y-1};
  await page.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:EXTRACTION_STORAGE,value:run});
  await page.goto("/extraction");
  await page.getByRole("button",{name:"Enter chamber"}).click();
  await expect(page.getByLabel("Current location")).toContainText(ROOMS[id].name);
  for(const step of chamberPath(id,CHAMBER_SPAWN,CHAMBERS[id].encounter)) await page.getByRole("button",{name:moveNames[step],exact:true}).click();
  await page.getByRole("button",{name:"Inspect encounter"}).click();
  if(id===1||id===5){
    await page.getByRole("button",{name:"Start challenge"}).click();
    await page.clock.setFixedTime(Date.now()+1000);
    await page.getByRole("button",{name:"Stop",exact:true}).click();
  }else await page.getByRole("button",{name:id===2?"Heal 30 HP":"Open room",exact:true}).click();
  await expect(page.getByLabel("Run status")).toContainText("1 / 3");
  for(const step of chamberPath(id,CHAMBERS[id].encounter,CHAMBER_SPAWN)) await page.getByRole("button",{name:moveNames[step],exact:true}).click();
  await page.getByRole("button",{name:"Return to arena"}).click();
  await expect(page.getByLabel("Current location")).toHaveText("Dungeon arena");
});
