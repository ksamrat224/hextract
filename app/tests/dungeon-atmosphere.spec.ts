import { expect, test } from "@playwright/test";

test("the desktop atmosphere stays decorative during hunt input and dialog use", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByRole("button", { name: "Play Hunt", exact: true }).click();
  const board = page.locator(".q-board .game-canvas");
  await expect(board.locator(":scope > canvas")).toBeVisible();
  const layer = board.locator(".dungeon-atmosphere-layer");
  await expect(layer).toHaveAttribute("aria-hidden", "true");
  expect(await layer.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("none");
  await page.getByRole("button", { name: "Move right" }).click();
  await page.getByRole("button", { name: "Choose stake", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("failed desktop WebGL and small screens retain the CSS frame and playable Phaser board", async ({ page }) => {
  const rendererErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("THREE.WebGLRenderer"))
      rendererErrors.push(message.text());
  });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") return null;
      return Reflect.apply(original, this, [type, ...args]);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/extraction");
  const board = page.locator(".extraction-board .game-canvas");
  await expect(board.locator(":scope > canvas")).toBeVisible();
  await expect(board.locator(".dungeon-atmosphere-layer")).toHaveAttribute("data-renderer", "fallback");
  await page.waitForTimeout(500);
  await expect(board.locator(".dungeon-atmosphere-layer canvas")).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(page.getByRole("button", { name: "Start run" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(board.locator(".dungeon-atmosphere-layer canvas")).toHaveCount(0);
  expect(rendererErrors).toEqual([]);
});

test("reduced motion stays static and the atmosphere is absent from competition", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/extraction");
  const layer = page.locator(".extraction-board .dungeon-atmosphere-layer");
  await expect(layer).toBeAttached();
  await page.waitForTimeout(350);
  const canvas = layer.locator("canvas");
  if (await canvas.count()) {
    const board = page.locator(".extraction-board .game-canvas > canvas");
    const before = await Promise.all([canvas.boundingBox(), board.boundingBox()]);
    expect(Math.abs(before[0]!.x - before[1]!.x)).toBeLessThanOrEqual(3);
    await page.setViewportSize({ width: 900, height: 900 });
    await expect.poll(async () => (await canvas.boundingBox())?.width).not.toBe(before[0]!.width);
    const first = await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL());
    await page.waitForTimeout(180);
    expect(await canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())).toBe(first);
  }
  await page.getByRole("link", { name: /All modes/ }).click();
  await expect(page.locator(".dungeon-atmosphere-layer:visible")).toHaveCount(0);
  await page.goto("/extraction/competition");
  await expect(page.locator(".dungeon-atmosphere-layer")).toHaveCount(0);
});
