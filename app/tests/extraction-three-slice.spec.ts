import { expect, test } from "@playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { CHAMBERS } from "../src/game/extraction-chambers";
import { extractionVisualState } from "../src/game/extraction-visual-state";
import { INITIAL_DEMO } from "../src/game/model";
import { EXTRACTION_V2_STORAGE } from "../src/game/extraction-practice-v2";
import { rogueVisualEvents } from "../src/game/rogue-visual-events";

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

test("curated Rogue assets retain dependencies and share named animation joints", () => {
  const dir = resolve(process.cwd(), "public/models/characters/rogue");
  const dagger = JSON.parse(readFileSync(resolve(dir, "dagger.gltf"), "utf8")) as { buffers: { uri: string }[]; images: { uri: string }[] };
  for (const { uri } of [...dagger.buffers, ...dagger.images]) expect(existsSync(resolve(dir, uri))).toBe(true);
  const glb = (name: string) => {
    const bytes = readFileSync(resolve(dir, name));
    expect(bytes.toString("ascii", 0, 4)).toBe("glTF");
    return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as {
      nodes: { name?: string }[]; skins: { joints: number[] }[]; animations?: { name: string; channels: { target: { node: number } }[] }[];
    };
  };
  const rogue = glb("Rogue.glb");
  const joints = new Set(rogue.skins[0].joints.map(index => rogue.nodes[index].name));
  expect(joints.size).toBe(23);
  for (const name of ["Rig_Medium_General.glb", "Rig_Medium_MovementBasic.glb"]) {
    const rig = glb(name);
    expect(new Set(rig.skins[0].joints.map(index => rig.nodes[index].name))).toEqual(joints);
    for (const clip of rig.animations ?? []) for (const channel of clip.channels) expect(joints.has(rig.nodes[channel.target.node].name)).toBe(true);
  }
  expect(glb("Rig_Medium_General.glb").animations?.map(clip => clip.name)).toEqual(expect.arrayContaining(["Idle_A", "Interact", "PickUp", "Hit_A", "Death_A"]));
  expect(glb("Rig_Medium_MovementBasic.glb").animations?.map(clip => clip.name)).toContain("Walking_A");
});

test("Rogue cues use confirmed changes and never replay a restored outcome", () => {
  const base = { id: "run-1", hp: 100, status: "active" as const, opened: 0, carried: "", scene: null };
  expect(rogueVisualEvents(null, { ...base, status: "extracted" })).toEqual([]);
  expect(rogueVisualEvents(base, { ...base, hp: 80 })).toEqual(["Hit_A"]);
  expect(rogueVisualEvents(base, { ...base, opened: 1, carried: "0:25" })).toEqual(["Interact", "PickUp"]);
  expect(rogueVisualEvents(base, { ...base, status: "dead", hp: 0 })).toEqual(["Death_A"]);
  expect(rogueVisualEvents(base, { ...base, status: "extracted" })).toEqual(["Interact"]);
  expect(rogueVisualEvents(base, { ...base, id: "run-2", opened: 1 })).toEqual([]);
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
    await expect(board).toHaveAttribute("data-character-ready", "true");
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
  await expect(page.getByRole("status", { name: "Current location" })).toHaveText("Dungeon arena");
  for (let i = 0; i < 3; i++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(130); }
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null")?.run?.x, EXTRACTION_V2_STORAGE)).toBe(4);
  await expect(page.getByRole("button", { name: "Enter chamber" })).toBeVisible();
  await page.keyboard.press("e");
  await expect(page.getByRole("status", { name: "Current location" })).toContainText("Safe Vault");
  await expect(page.locator(".extraction-board .game-canvas")).toHaveAttribute("data-renderer", "three");
  await expect(page.locator(".extraction-board .game-canvas canvas")).toHaveCount(1);
});

test("Rogue walks and plays confirmed chamber interaction and pickup clips", async ({ page }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") browserErrors.push(message.text()); });
  page.on("response", response => { if (response.status() >= 400 && response.url().includes("/models/characters/rogue/")) browserErrors.push(`${response.status()} ${response.url()}`); });
  await page.goto("http://localhost:3256/extraction/v2");
  const board = page.locator(".extraction-board .game-canvas");
  await expect(board).toHaveAttribute("data-character-ready", "true");
  await page.getByRole("button", { name: "Start run" }).click();
  await board.evaluate(element => {
    const names: string[] = [];
    (window as Window & { __rogueClips?: string[] }).__rogueClips = names;
    new MutationObserver(() => names.push(element.getAttribute("data-animation") ?? "")).observe(element, { attributes: true, attributeFilter: ["data-animation"] });
  });
  for (let i = 0; i < 3; i++) { await page.getByRole("button", { name: "Move right" }).click(); await page.waitForTimeout(130); }
  await expect.poll(() => board.evaluate(element => element.getAttribute("data-animation"))).toMatch(/Walking_A|Idle_A/);
  await page.getByRole("button", { name: "Enter chamber" }).click();
  await expect(page.getByRole("status", { name: "Current location" })).toContainText("Safe Vault");
  for (let i = 0; i < 10; i++) await page.getByRole("button", { name: "Move right" }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Move up" }).click();
  await page.getByRole("button", { name: "Inspect encounter" }).click();
  await page.getByRole("button", { name: "Open room" }).click();
  await expect.poll(() => board.getAttribute("data-animation")).toBe("Interact");
  await expect.poll(() => board.getAttribute("data-animation"), { timeout: 4000 }).toBe("PickUp");
  expect(await page.evaluate(() => (window as Window & { __rogueClips?: string[] }).__rogueClips)).toContain("Walking_A");
  expect(browserErrors).toEqual([]);
});

test("confirmed portal extraction plays its cue; a restored result does not replay it", async ({ page }) => {
  await page.goto("http://localhost:3256/extraction/v2");
  await page.getByRole("button", { name: "Start run" }).click();
  await page.addInitScript(key => {
    const book = JSON.parse(localStorage.getItem(key)!);
    book.run.x = 14;
    book.run.y = 7;
    localStorage.setItem(key, JSON.stringify(book));
  }, EXTRACTION_V2_STORAGE);
  await page.reload();
  const board = page.locator(".extraction-board .game-canvas");
  await expect(board).toHaveAttribute("data-character-ready", "true");
  await expect(board).toHaveAttribute("data-animation", "Idle_A");
  const extract = page.locator(".extraction-hold");
  await expect(extract).toHaveText(/Hold to extract/);
  await extract.hover();
  await page.mouse.down();
  await expect(extract).toHaveText(/Extracting/);
  await page.waitForTimeout(2100);
  await expect(board).toHaveAttribute("data-animation", "Interact");
  await page.mouse.up();
  await expect(page.getByRole("heading", { name: "Extraction complete", level: 2 })).toBeVisible();
  await page.reload();
  await expect(board).toHaveAttribute("data-character-ready", "true");
  await expect(board).toHaveAttribute("data-animation", "Idle_A");
});

test("reduced motion keeps the Rogue steady while grid movement remains playable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://localhost:3256/extraction/v2");
  const board = page.locator(".extraction-board .game-canvas");
  await expect(board).toHaveAttribute("data-character-ready", "true");
  await page.getByRole("button", { name: "Start run" }).click();
  await page.getByRole("button", { name: "Move right" }).click();
  await expect(board).toHaveAttribute("data-animation", "Idle_A");
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!)?.run?.x, EXTRACTION_V2_STORAGE)).toBe(2);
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

test("software WebGL is attempted without a strict caveat and falls back cleanly if unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      if (kind === "webgl2" && options && typeof options === "object" && "failIfMajorPerformanceCaveat" in options) return null;
      return Reflect.apply(getContext, this, [kind, options]);
    } as typeof getContext;
  });
  await page.goto("http://localhost:3256/extraction/v2");
  const board = page.locator(".extraction-board .game-canvas");
  await expect.poll(async () => {
    if (await board.getAttribute("data-renderer") === "three") return "three";
    return await page.getByText(/3D preview .*Showing the playable 2D board/).isVisible() ? "fallback" : "loading";
  }).not.toBe("loading");
  if (await board.getAttribute("data-renderer") !== "three") {
    await expect(page.getByText(/3D preview .*Showing the playable 2D board/)).toBeVisible();
    await expect(board.locator("canvas")).toHaveCount(1);
  }
});
