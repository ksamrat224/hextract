import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { CHAMBERS } from "../src/game/extraction-chambers";
import { extractionVisualState } from "../src/game/extraction-visual-state";
import { INITIAL_DEMO } from "../src/game/model";
import { EXTRACTION_V2_STORAGE } from "../src/game/extraction-practice-v2";

test.use({ launchOptions: { args: ["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

test("curated KayKit arena models retain their binary and texture dependencies", () => {
  const dir = resolve(process.cwd(), "public/models/dungeon/arena");
  const models = readdirSync(dir).filter(file => file.endsWith(".gltf"));
  expect(models.length).toBeGreaterThan(20);
  for (const file of models) {
    const gltf = JSON.parse(readFileSync(resolve(dir, file), "utf8")) as {
      buffers: { uri: string }[]; images: { uri: string }[];
    };
    for (const { uri } of [...gltf.buffers, ...gltf.images]) {
      expect(existsSync(resolve(dir, uri)), `${file} references ${uri}`).toBe(true);
    }
  }
});

test("visual adapter reflects confirmed state without changing it", () => {
  const state = { ...INITIAL_DEMO, x: 4, y: 3, opened: 1 };
  const original = JSON.stringify(state);
  const visual = extractionVisualState(state, undefined, undefined, { x: 14, y: 8 });
  expect(visual.map).toHaveLength(10);
  expect(visual.map[0]).toHaveLength(16);
  expect(visual.player).toEqual({ x: 4, y: 3 });
  expect(visual.entrances).toHaveLength(6);
  expect(visual.entrances[0].opened).toBe(true);
  expect(JSON.stringify(state)).toBe(original);
  expect(extractionVisualState(state, CHAMBERS[0], undefined, undefined).entrances).toHaveLength(0);
});

for (const [width, height] of [[375, 667], [768, 900], [1280, 720], [844, 390], [1920, 1080]]) {
  test(`flagged 3D Practice has one playable canvas at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("http://localhost:3256/extraction/v2");
    const board = page.locator(".extraction-board .game-canvas");
    await expect(board).toHaveAttribute("data-renderer", "three");
    await expect(board.locator("canvas")).toHaveCount(1);
    await expect(board.locator(".arena-door-label")).toHaveCount(6);
    const box = await board.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(300);
    expect(box!.height).toBeGreaterThanOrEqual(200);
    for (const label of await board.locator(".arena-door-label").all()) {
      const marker = await label.boundingBox();
      expect(marker!.x).toBeGreaterThanOrEqual(box!.x);
      expect(marker!.y).toBeGreaterThanOrEqual(box!.y);
      expect(marker!.x + marker!.width).toBeLessThanOrEqual(box!.x + box!.width);
      expect(marker!.y + marker!.height).toBeLessThanOrEqual(box!.y + box!.height);
    }
    const playerMarker = await board.locator(".arena-player-label").boundingBox();
    expect(playerMarker!.y).toBeGreaterThanOrEqual(box!.y);
    expect(playerMarker!.y + playerMarker!.height).toBeLessThanOrEqual(box!.y + box!.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Start run" }).click();
    await expect(page.getByRole("status", { name: "Current location" })).toHaveText("Dungeon arena");
    await page.getByRole("button", { name: "Move right" }).click();
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null")?.run?.x, EXTRACTION_V2_STORAGE)).toBe(2);
  });
}

test("keyboard movement enters the first 3D chamber using the existing interaction callback", async ({ page }) => {
  await page.goto("http://localhost:3256/extraction/v2");
  await page.getByRole("button", { name: "Start run" }).click();
  for (let i = 0; i < 3; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(130); }
  await page.keyboard.press("e");
  await expect(page.getByRole("status", { name: "Current location" })).toContainText("Safe Vault");
  await expect(page.locator(".extraction-board .game-canvas")).toHaveAttribute("data-renderer", "three");
  await expect(page.locator(".extraction-board .game-canvas canvas")).toHaveCount(1);
});

test("WebGL failure falls back to Phaser without a second active renderer", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...options: unknown[]) {
      if (kind === "webgl2") return null;
      return Reflect.apply(getContext, this, [kind, ...options]);
    } as typeof getContext;
  });
  await page.goto("http://localhost:3256/extraction/v2");
  await expect(page.locator(".extraction-board .game-canvas[data-renderer='three']")).toHaveCount(0);
  await expect(page.locator(".extraction-board .game-canvas canvas")).toHaveCount(1);
  await expect(page.getByText("3D preview needs WebGL in this browser")).toBeVisible();
});

test("software WebGL is accepted when a strict performance-caveat probe would reject it", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      if (kind === "webgl2" && options && typeof options === "object" && "failIfMajorPerformanceCaveat" in options) return null;
      return Reflect.apply(getContext, this, [kind, options]);
    } as typeof getContext;
  });
  await page.goto("http://localhost:3256/extraction/v2");
  await expect(page.locator(".extraction-board .game-canvas")).toHaveAttribute("data-renderer", "three");
});
