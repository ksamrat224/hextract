import { test, expect } from "@playwright/test";
import { EXTRACTION_V2_STORAGE, decodePracticeV2, initialPracticeV2, startPracticeV2, updatePracticeV2 } from "../src/game/extraction-practice-v2";
import { EXTRACTION_STORAGE, extractRun, forfeitRun, newRun, newStakedPracticeRun, restoreExtraction } from "../src/game/extraction-rules";

test("V2 practice has no run countdown and credits the final return once", () => {
  const run=newStakedPracticeRun(1000,500);
  expect(restoreExtraction(JSON.stringify(run),1000+9*24*3600)?.status).toBe("active");
  const started=startPracticeV2(initialPracticeV2(),run);
  expect(started.balanceCents).toBe(9500);
  const finished=extractRun({...run,x:13,y:8,items:[{room:0,value:35},{room:1,value:80}]},2000);
  const settled=updatePracticeV2(started,finished);
  expect(finished.banked).toBe(115);
  expect(settled.balanceCents).toBe(9750);
  expect(updatePracticeV2(settled,finished).balanceCents).toBe(9750);
  expect(decodePracticeV2(JSON.stringify(settled),3000).balanceCents).toBe(9750);
});
test("forfeit loses the stake, while saved timed runs keep their deadline", () => {
  const run=newStakedPracticeRun(1000,100);
  const lost=updatePracticeV2(startPracticeV2(initialPracticeV2(),run),forfeitRun(run,2000));
  expect(lost.balanceCents).toBe(9900);
  expect(lost.run?.status).toBe("forfeited");
  const old=newRun(1000);
  expect(restoreExtraction(JSON.stringify(old),200000)?.status).toBe("timed_out");
  expect(EXTRACTION_V2_STORAGE).not.toBe(EXTRACTION_STORAGE);
});
test("main setup selects Practice and new local runs keep their stake without a deadline", async ({page}) => {
  await page.goto("/extraction/setup");
  await expect(page.getByRole("button",{name:"Free Practice"})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Devnet"}).click();
  await expect(page.getByRole("status")).toContainText("remaining wallet checks");
  await page.getByRole("button",{name:"Free Practice"}).click();
  await page.getByRole("link",{name:"Continue to Practice"}).click();
  await expect(page).toHaveURL(/\/extraction\/v2$/);
  await expect(page.locator(".extraction-panel .extraction-payout-rules summary:visible")).toBeVisible();
  await page.getByRole("button",{name:"Start run"}).click();
  await expect(page.getByLabel("Run status")).toContainText("$95.00");
  await page.reload();
  await expect(page.getByLabel("Run status")).toContainText("$95.00");
  await page.getByRole("button",{name:"Forfeit run"}).click();
  const dialog=page.getByRole("dialog",{name:"Forfeit this run?"});
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button",{name:"Forfeit run"}).click();
  await expect(page.getByRole("heading",{name:"Run forfeited"})).toBeVisible();
  await expect(page.getByLabel("Run status")).toContainText("$95.00");
});
test("Extraction setup keeps its back control beside the centered mode card", async ({page}) => {
  await page.setViewportSize({width:1920,height:1080});
  await page.goto("/extraction/setup");
  const back=await page.getByRole("link",{name:"← Back"}).boundingBox();
  const card=await page.locator(".extraction-setup > .extraction-panel").boundingBox();
  expect(back).not.toBeNull();
  expect(card).not.toBeNull();
  expect(back!.width).toBeLessThan(200);
  expect(Math.abs(back!.x-card!.x)).toBeLessThan(2);
  expect(Math.abs(card!.x+card!.width/2-960)).toBeLessThan(2);
});
for(const [width,height] of [[375,667],[768,900],[1280,720],[844,390],[1920,1080]])
  test(`V2 Practice board stays playable at ${width}x${height}`,async({page})=>{
    await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});
    await page.goto("/extraction/v2");
    await expect(page.getByRole("button",{name:"Start run"})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const board=await page.locator(".extraction-board .game-canvas").boundingBox();
    expect(board).not.toBeNull();
    expect(board!.width).toBeGreaterThanOrEqual(300);
    expect(board!.height).toBeGreaterThanOrEqual(200);
    await page.getByRole("button",{name:"Start run"}).click();
    await expect(page.getByRole("button",{name:"Forfeit run"})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const activeBoard=await page.locator(".extraction-board .game-canvas").boundingBox();
    expect(activeBoard!.width).toBeGreaterThanOrEqual(300);
    expect(activeBoard!.height).toBeGreaterThanOrEqual(200);
  });
