import {test,expect} from "@playwright/test";
import {EXTRACTION_STORAGE,newRun} from "../src/game/extraction-rules";

for(const [width,height] of [[375,667],[768,900],[1280,720],[844,390],[1920,1080]]) {
  for(const active of [false,true]) test(`${active ? "active" : "ready"} extraction fits ${width}x${height}`,async({page})=>{
    await page.setViewportSize({width,height});
    if(active){
      const run={...newRun(Date.now()),x:14,y:7,cursed:true,items:[{room:3,value:120},{room:1,value:80}],opened:10};
      await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify(run)),{key:EXTRACTION_STORAGE,run});
    }
    await page.goto("/extraction");
    await expect(page.getByRole("button",{name:active?"Hold to extract · E":"Start run",exact:true})).toBeVisible();
    await page.locator(".extraction-board .game-canvas > canvas").waitFor();
    expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const panel=page.locator(".extraction-panel");
    expect(await panel.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
    await page.screenshot({path:`/tmp/extraction-${active?"active":"ready"}-${width}.png`});
    for(const button of await panel.getByRole("button").all()){
      const bounds=await button.boundingBox();
      expect(bounds!.y+bounds!.height).toBeLessThanOrEqual(height);
    }
  });
}

test("inventory opens separately, restores focus and blocks extraction shortcuts",async({page})=>{
  const run={...newRun(Date.now()),x:14,y:7,items:[{room:0,value:23},{room:1,value:86}],opened:3};
  await page.addInitScript(({key,run})=>localStorage.setItem(key,JSON.stringify(run)),{key:EXTRACTION_STORAGE,run});
  await page.goto("/extraction");
  const inventory=page.getByRole("button",{name:"Inventory · 2/2"});
  await inventory.click();
  const dialog=page.getByRole("dialog",{name:"Carried relics · 2/2"});
  await expect(dialog).toContainText("23 gold");
  await expect(dialog).toContainText("86 gold");
  await expect(dialog.getByRole("button",{name:"Back to exploring"})).toBeFocused();
  await dialog.evaluate(el=>el.focus());
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.down("e");
  await page.waitForTimeout(2100);
  await page.keyboard.up("e");
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),EXTRACTION_STORAGE);
  expect(saved.status).toBe("active");
  expect(saved.x).toBe(14);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(inventory).toBeFocused();
});
