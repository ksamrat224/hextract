import { test, expect } from "@playwright/test";

test("enabled Devnet setup reaches the wallet-backed Extraction page", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Hydration failed"))
      hydrationErrors.push(message.text());
  });
  await page.goto("http://localhost:3244/extraction/setup");
  await page.getByRole("button", { name: "Devnet" }).click();
  await page.getByRole("link", { name: /Continue to Devnet/ }).click();
  await expect(page).toHaveURL(/\/extraction\/staked$/);
  await expect(page.getByRole("heading", { name: "Connect for Devnet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Select Wallet" })).toBeVisible();
  expect(hydrationErrors).toEqual([]);
});

for (const [width, height] of [[375, 667], [844, 390], [1280, 720]]) {
  test(`Devnet board and wallet panel remain usable at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("http://localhost:3244/extraction/staked");
    const canvas = page.locator(".extraction-board .game-canvas > canvas");
    await canvas.waitFor();
    const board = await canvas.boundingBox();
    expect(board).not.toBeNull();
    expect(board!.height).toBeGreaterThanOrEqual(180);
    await expect(page.getByRole("button", { name: "Select Wallet" })).toBeVisible();
    const panel = page.locator(".extraction-staked .extraction-panel");
    await panel.scrollIntoViewIfNeeded();
    await expect(panel.getByRole("heading", { name: "Connect for Devnet" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
