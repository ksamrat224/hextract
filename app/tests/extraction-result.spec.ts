import { test, expect } from "@playwright/test";
import { EXTRACTION_STORAGE, newRun, openRoom, decideOffer, extractRun, expire } from "../src/game/extraction-rules";

test("recap records exact replacements and terminal time without changing scores", () => {
  const run = {...newRun(1000), chamberId:2, x:12,y:2, items:[{room:0,value:23},{room:1,value:86}],opened:3};
  const offered = openRoom(run,2,"loot",true,21,5000);
  const replaced = decideOffer(offered,1);
  expect(replaced.history.at(-1)).toBe("Replaced Trap Vault relic (86 gold) with Healing Vault relic (21 gold).");
  const settled = extractRun({...replaced,chamberId:null,x:14,y:7},61000);
  expect(settled.banked).toBe(44);
  expect(settled.endedAt).toBe(61000);
  expect(expire(settled,999999)).toBe(settled);
  expect(expire(newRun(1000),999999).endedAt).toBe(181000);
  const dead = openRoom({...newRun(1000),chamberId:1,x:12,y:2,hp:10},1,"loot",false,45,6000);
  expect(dead.endedAt).toBe(6000);
  expect(dead.banked).toBe(0);
});

for (const [width,height] of [[375,667],[768,900],[1280,720],[844,390]]) {
  test(`informative extraction recap at ${width}x${height}`,async ({page}) => {
    await page.setViewportSize({width,height});
    const endedAt=Date.now();
    const run={...newRun(endedAt-60000),endedAt,status:"extracted",banked:44,opened:7,items:[{room:0,value:23},{room:2,value:21}],history:["Safe Vault: found 23 demo gold.","Trap Vault: found 86 demo gold.","Healing Vault: found 21 demo gold.","Replaced Trap Vault relic (86 gold) with Healing Vault relic (21 gold)."]};
    await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify(run)),{key:EXTRACTION_STORAGE,run});
    await page.goto("/extraction");
    const recap=page.getByRole("region",{name:"Run recap"});
    await expect(recap.locator(".extraction-score > strong")).toHaveText("44");
    const replayBounds=await recap.getByRole("button",{name:"Play again"}).boundingBox();
    expect(replayBounds!.y+replayBounds!.height).toBeLessThanOrEqual(height);
    await page.locator(".extraction-board .game-canvas > canvas").waitFor();
    await page.screenshot({path:`/tmp/extraction-result-ready-${width}.png`,fullPage:true});
    expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await page.locator(".extraction-panel").evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
    const details=recap.getByRole("button",{name:"View run details"});
    await details.focus(); await page.keyboard.press("Enter");
    const dialog=page.getByRole("dialog",{name:"Run details"});
    await expect(dialog.getByRole("button",{name:"Close run details"})).toBeFocused();
    await expect(dialog.getByText("1:00",{exact:true})).toBeVisible();
    await expect(dialog.getByRole("region",{name:"Loot breakdown"})).toContainText("23 gold");
    await expect(dialog.getByRole("region",{name:"Loot breakdown"})).toContainText("21 gold");
    await expect(dialog.getByText(/Replaced Trap Vault/)).toBeVisible();
    await page.screenshot({path:`/tmp/extraction-result-${width}.png`,fullPage:true});
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(details).toBeFocused();
    await recap.getByRole("button",{name:"Play again"}).click();
    await expect(page.getByLabel("Run status")).toContainText("0 / 3");
  });
}

test("older failed saves explain lost inventory without inventing duration", async ({page})=>{
  const run={...newRun(Date.now()-90000),status:"dead",hp:0,items:[{room:0,value:30}],history:["Replaced a carried relic."]};
  await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify(run)),{key:EXTRACTION_STORAGE,run});
  await page.goto("/extraction");
  const recap=page.getByRole("region",{name:"Run recap"});
  await expect(recap.getByText("You banked 0 demo gold.")).toBeVisible();
  await recap.getByRole("button",{name:"View run details"}).click();
  const dialog=page.getByRole("dialog",{name:"Run details"});
  await expect(dialog.getByText("Not recorded")).toBeVisible();
  await expect(dialog.getByText("30 gold",{exact:true})).toHaveCount(2);
  await expect(dialog).toContainText("no gold was banked");
});
