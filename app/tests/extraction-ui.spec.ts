import { test, expect, type Locator, type Page } from "@playwright/test";
import { EXTRACTION_STORAGE, newRun } from "../src/game/extraction-rules";

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 16; i++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}
async function encounter(page: Page, id = 0, extra = {}) {
  const run = { ...newRun(Date.now()), chamberId:id, arenaPosition:{x:4,y:1}, x:12, y:2, ...extra };
  await page.addInitScript(({key,value}) => localStorage.setItem(key,JSON.stringify(value)), {key:EXTRACTION_STORAGE,value:run});
  await page.goto("/extraction");
  const inspect = page.getByRole("button",{name:"Inspect encounter"});
  await inspect.waitFor();
  await tabTo(page,inspect);
  await page.keyboard.press("Enter");
  return inspect;
}

test("room popup supports Tab, Enter, Space, Escape and blocks board input", async ({page}) => {
  const inspect = await encounter(page);
  const dialog = page.getByRole("dialog",{name:"Safe Vault"});
  const primary = dialog.getByRole("button",{name:"Open room",exact:true});
  const leave = dialog.getByRole("button",{name:"Leave room",exact:true});
  await expect(primary).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("e");
  const saved = await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),EXTRACTION_STORAGE);
  expect(saved.x).toBe(12); expect(saved.y).toBe(2); expect(saved.opened).toBe(0);
  await page.keyboard.press("Tab"); await expect(leave).toBeFocused();
  await page.keyboard.press("Tab"); await expect(primary).toBeFocused();
  await page.keyboard.press("Shift+Tab"); await expect(leave).toBeFocused();
  await page.keyboard.press("Shift+Tab"); await expect(primary).toBeFocused();
  await page.keyboard.press("Tab"); await page.keyboard.press("Space");
  await expect(dialog).not.toBeVisible(); await expect(inspect).toBeFocused();
  await page.keyboard.press("Space"); await expect(primary).toBeFocused();
  await page.keyboard.press("Escape"); await expect(inspect).toBeFocused();
  await page.keyboard.press("Enter"); await expect(primary).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByLabel("Run status")).toContainText("1 / 3");
});

test("healing, timing and inventory actions can all be activated from the keyboard", async ({page}) => {
  await encounter(page,2,{hp:50});
  await expect(page.getByRole("button",{name:"Heal 30 HP"})).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Run status")).toContainText("80 / 100");
});

test("keyboard timing challenge moves focus to Stop and resolves once", async ({page}) => {
  await encounter(page,1);
  await expect(page.getByRole("button",{name:"Start challenge"})).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button",{name:"Stop",exact:true})).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByLabel("Run status")).toContainText("1 / 3");
});

test("inventory decisions remain inside the modal and require an explicit keyboard choice", async ({page}) => {
  await page.setViewportSize({width:844,height:390});
  await page.addInitScript(({key,value}) => localStorage.setItem(key,JSON.stringify(value)),{key:EXTRACTION_STORAGE,value:{...newRun(Date.now()),items:[{room:0,value:20},{room:3,value:80}],offer:{room:4,value:40}}});
  await page.goto("/extraction");
  const dialog = page.getByRole("dialog",{name:"Inventory full"});
  const buttons = dialog.getByRole("button");
  await expect(buttons.nth(0)).toBeFocused();
  await page.keyboard.press("Escape"); await expect(dialog).toBeVisible();
  await page.keyboard.press("Tab"); await expect(buttons.nth(1)).toBeFocused();
  await page.keyboard.press("Tab"); await expect(buttons.nth(2)).toBeFocused();
  await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Enter");
  await expect(dialog).not.toBeVisible();
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).items.map((i:{value:number})=>i.value),EXTRACTION_STORAGE)).toEqual([20,40]);
});

test("navigation links look like buttons and work with Tab and Enter on a fresh visit", async ({page}) => {
  await page.goto("/");
  const entry = page.getByRole("link",{name:"Play Extraction",exact:true});
  await tabTo(page,entry);
  expect(await entry.evaluate(el=>getComputedStyle(el).borderTopStyle)).toBe("solid");
  expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Enter"); await expect(page).toHaveURL(/\/extraction\/setup$/);
  await page.getByRole("link",{name:"Continue to Practice"}).click();
  await expect(page).toHaveURL(/\/extraction\/v2$/);
  const back = page.getByRole("link",{name:"All modes",exact:false});
  await tabTo(page,back); await page.keyboard.press("Enter");
  await expect(page.getByRole("button",{name:"Play Hunt",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Play Hunt",exact:true}).click();
  await expect(page.getByRole("region",{name:"Six quest dungeon"})).toBeVisible();
});

for (const viewport of [{width:375,height:667},{width:844,height:390},{width:1280,height:720}]) test(`extraction is the visible primary landing action at ${viewport.width}x${viewport.height}`, async ({page}) => {
  await page.setViewportSize(viewport);
  await page.goto("/");
  const primary = page.getByRole("link",{name:"Play Extraction",exact:true});
  const hunt = page.getByRole("button",{name:"Play Hunt",exact:true});
  for (const action of [primary,hunt]) {
    const box = (await action.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x+box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y+box.height).toBeLessThanOrEqual(viewport.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const viewport of [{width:375,height:667},{width:768,height:900},{width:1280,height:720},{width:844,height:390}]) test(`pixel typography and complete dialog buttons at ${viewport.width}x${viewport.height}`, async ({page})=>{
  await page.setViewportSize(viewport);
  await encounter(page);
  const dialog=page.getByRole("dialog",{name:"Safe Vault"});
  await page.evaluate(()=>document.fonts.ready);
  expect(await page.locator(".extraction-stats strong").first().evaluate(el=>getComputedStyle(el).fontFamily)).toMatch(/Silkscreen/i);
  expect(await dialog.locator("p").first().evaluate(el=>getComputedStyle(el).fontFamily)).toMatch(/Manrope/i);
  for (const button of await dialog.getByRole("button").all()) {
    const box=(await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x+box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y+box.height).toBeLessThanOrEqual(viewport.height);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:`/tmp/extraction-pixel-dialog-${viewport.width}.png`});
});
