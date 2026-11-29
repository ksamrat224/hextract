import type { ExtractionRun } from "./extraction-rules";
import { expire } from "./extraction-rules";

export const SPIKE_TILE = { x: 7, y: 4 } as const;
export const SLIME_PATH = [6, 7, 8, 9, 8, 7].map(x => ({ x, y: 6 }));
export type HazardState = {
  elapsedMs: number; slimeIndex: number; slimeStepMs: number;
  spikeCycleMs: number; spikeFast: boolean; immuneUntilMs: number;
  lastHit?: { source: "Slime" | "Spikes"; damage: number; atMs: number };
};
export function initialHazards(): HazardState {
  return { elapsedMs: 0, slimeIndex: 0, slimeStepMs: 0, spikeCycleMs: 0, spikeFast: false, immuneUntilMs: 1000 };
}
export function dangerStage(run: ExtractionRun, now: number) {
  const remaining = run.startedAt + 180_000 - now;
  return remaining <= 30_000 ? "Escape now" : remaining <= 90_000 ? "Heightened danger" : "Normal danger";
}
export function hazardView(h: HazardState) {
  const rest = h.spikeFast ? 1600 : 2400;
  return {
    slime: SLIME_PATH[h.slimeIndex], next: SLIME_PATH[(h.slimeIndex + 1) % SLIME_PATH.length],
    spike: SPIKE_TILE,
    phase: h.spikeCycleMs < rest ? "Resting" as const : h.spikeCycleMs < rest + 1200 ? "Warning" as const : "Active" as const,
    hit: h.lastHit && h.elapsedMs - h.lastHit.atMs < 800 ? h.lastHit : undefined,
  };
}
export type HazardView = ReturnType<typeof hazardView>;

/** Clock and damage are rules-owned. No background catch-up damage or Phaser timers. */
export function stepEnvironment(run: ExtractionRun, now: number, deltaMs: number, enabled: boolean, action: (run: ExtractionRun) => ExtractionRun = r => r): ExtractionRun {
  let next = expire(run, now);
  if (next.status !== "active") return next;
  const advancing = enabled && next.chamberId === null && !next.offer && !!next.hazards;
  if (advancing && next.hazards) {
    const h = { ...next.hazards };
    // Long gaps are a suspended client, not many unavoidable collisions.
    const delta = Number.isFinite(deltaMs) && deltaMs >= 0 && deltaMs <= 250 ? deltaMs : 0;
    h.elapsedMs += delta;
    const interval = now - next.startedAt >= 90_000 ? 650 : 900;
    h.slimeStepMs += delta;
    while (h.slimeStepMs >= interval) { h.slimeIndex = (h.slimeIndex + 1) % SLIME_PATH.length; h.slimeStepMs -= interval; }
    h.spikeCycleMs += delta;
    const duration = (h.spikeFast ? 1600 : 2400) + 1800;
    if (h.spikeCycleMs >= duration) {
      h.spikeCycleMs -= duration;
      h.spikeFast = now - next.startedAt >= 90_000;
    }
    next = { ...next, hazards: h };
  }
  next = action(next);
  if (!advancing || next.status !== "active" || next.chamberId !== null || next.offer || !next.hazards) return next;
  const h = next.hazards;
  if (h.elapsedMs < h.immuneUntilMs) return next;
  const view = hazardView(h);
  const source = view.phase === "Active" && next.x === SPIKE_TILE.x && next.y === SPIKE_TILE.y ? "Spikes"
    : next.x === view.slime.x && next.y === view.slime.y ? "Slime" : null;
  if (!source) return next;
  const damage = Math.min(next.hp, source === "Slime" ? 10 : 20);
  const hp = next.hp - damage;
  return { ...next, hp, hazards: { ...h, immuneUntilMs: h.elapsedMs + 1000, lastHit: { source, damage, atMs: h.elapsedMs } },
    history: [...next.history, `${source} hit: lost ${damage} HP.`],
    status: hp === 0 ? "dead" : "active", endedAt: hp === 0 ? now : next.endedAt, banked: 0 };
}
export function validHazards(value: unknown): value is HazardState {
  if (!value || typeof value !== "object") return false;
  const h = value as HazardState;
  return [h.elapsedMs,h.slimeStepMs,h.spikeCycleMs,h.immuneUntilMs].every(n=>Number.isFinite(n)&&n>=0)
    && Number.isInteger(h.slimeIndex) && h.slimeIndex>=0 && h.slimeIndex<SLIME_PATH.length
    && h.slimeStepMs<900 && h.spikeCycleMs<(h.spikeFast?3400:4200) && typeof h.spikeFast==="boolean"
    && (!h.lastHit || (["Slime","Spikes"].includes(h.lastHit.source) && Number.isFinite(h.lastHit.atMs) && h.lastHit.atMs>=0 && h.lastHit.atMs<=h.elapsedMs && Number.isInteger(h.lastHit.damage) && h.lastHit.damage>0 && h.lastHit.damage<=20));
}
