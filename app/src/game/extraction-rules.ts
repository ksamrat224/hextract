import { EXTRACTION_REVISION, runId, validDaily, type RunMode, type DailyChallenge } from "./extraction-challenge";
import { initialHazards, validHazards, type HazardState } from "./extraction-hazards";
import { CHAMBERS, CHAMBER_SPAWN, chamberWalkable } from "./extraction-chambers";
import { distance, isWalkable, type Direction } from "./model";
import { QUESTS, STEP_DELTAS } from "./hunt-rules";

export const EXTRACTION_PORTAL = { x: 14, y: 8 } as const;
export const EXTRACTION_STORAGE = "loot-extraction-practice:v1";
export const ROOMS = [
  { name: "Safe Vault", hint: "A safe relic worth 20–40 gold.", min: 20, max: 40 },
  { name: "Trap Vault", hint: "Time the trap for 45–90 gold; failure costs 20 HP.", min: 45, max: 90 },
  { name: "Healing Vault", hint: "Choose 30 HP healing or a relic worth 15–25 gold.", min: 15, max: 25 },
  { name: "Cursed Vault", hint: "Gain 80–140 gold; the curse costs 15 HP when you attempt another encounter.", min: 80, max: 140 },
  { name: "Mystery Vault", hint: "A mystery relic worth 10–120 gold.", min: 10, max: 120 },
  { name: "Legendary Vault", hint: "Time the challenge for 150–250 gold; failure costs 35 HP.", min: 150, max: 250 },
] as const;
export type Item = { room: number; value: number };
export type ExtractionRun = {
  version: 2 | 3 | 4 | 5; runId?: string; mode?: RunMode; rulesRevision?: string; challenge?: DailyChallenge; resumed?: boolean; hazards?: HazardState; chamberId: number | null; arenaPosition: { x: number; y: number } | null; startedAt: number; x: number; y: number; hp: number; stakeCents?: number;
  opened: number; cursed: boolean; items: Item[]; offer: Item | null;
  history: string[]; status: "active" | "extracted" | "dead" | "timed_out" | "forfeited";
  banked: number; endedAt?: number;
};
export function newRun(now: number, options: { mode?: RunMode; challenge?: DailyChallenge; runId?: string } = {}): ExtractionRun {
  const mode = options.mode ?? "practice";
  if (mode === "daily" && !validDaily(options.challenge)) throw new Error("Prepare a daily challenge before starting.");
  return { version: 4, runId: options.runId ?? runId(), mode, rulesRevision: EXTRACTION_REVISION, ...(mode === "daily" ? {challenge: options.challenge} : {}), hazards: initialHazards(), chamberId: null, arenaPosition: null, startedAt: now, x: 1, y: 1, hp: 100, opened: 0, cursed: false, items: [], offer: null, history: [], status: "active", banked: 0 };
}
export function newStakedPracticeRun(now: number, stakeCents: number): ExtractionRun {
  if (!Number.isSafeInteger(stakeCents) || stakeCents < 100 || stakeCents > 10_000) throw new Error("Stake must be $1–$100 in demo credits");
  return { ...newRun(now), version: 5, mode: "practice", rulesRevision: "staked-extraction-v2", stakeCents };
}
export function timeLeft(run: ExtractionRun, now: number) { return run.version === 5 ? 0 : Math.max(0, Math.ceil((run.startedAt + 180_000 - now) / 1000)); }
export function expire(run: ExtractionRun, now: number): ExtractionRun {
  if (run.version === 5) return run;
  return run.status === "active" && now >= run.startedAt + 180_000 ? { ...run, status: "timed_out", endedAt: run.startedAt + 180_000, offer: null, banked: 0 } : run;
}
export function forfeitRun(run: ExtractionRun, now: number): ExtractionRun {
  return run.version === 5 && run.status === "active"
    ? { ...run, status: "forfeited", endedAt: now, banked: 0, offer: null, history: [...run.history, "Run forfeited. Carried demo gold was lost."] }
    : run;
}
export function moveRun(run: ExtractionRun, direction: Direction): ExtractionRun {
  if (run.status !== "active" || run.offer) return run;
  const [dx, dy] = STEP_DELTAS[direction];
  const x = run.x + dx, y = run.y + dy;
  return (run.chamberId === null ? isWalkable(x, y) : chamberWalkable(run.chamberId, x, y)) ? { ...run, x, y } : run;
}
export function roomCount(run: ExtractionRun) { return QUESTS.filter(q => !!(run.opened & (1 << q.id))).length; }
export function openRoom(run: ExtractionRun, id: number, choice: "loot" | "heal", success: boolean, value: number, now = Date.now()): ExtractionRun {
  const room = ROOMS[id], chamber = CHAMBERS[id];
  if (run.version === 4 && run.mode === "daily") value = run.challenge?.rewards[id] ?? NaN;
  if (!room || !chamber || run.chamberId !== id || run.status !== "active" || run.offer || roomCount(run) >= 3 || (run.opened & (1 << id)) || distance(run, chamber.encounter) > 1 || !Number.isInteger(value) || value < room.min || value > room.max) return run;
  let hp = Math.max(0, run.hp - (run.cursed ? 15 : 0));
  const history = [...run.history];
  if (run.cursed) history.push("The curse dealt 15 HP.");
  const opened = run.opened | (1 << id);
  if (hp === 0) return { ...run, hp, opened, cursed: false, history: [...history, `${room.name}: defeated by the curse.`], status: "dead", endedAt: now, banked: 0 };
  if ((id === 1 || id === 5) && !success) {
    const damage = id === 1 ? 20 : 35;
    hp = Math.max(0, hp - damage);
    return { ...run, hp, opened, cursed: false, history: [...history, `${room.name}: challenge failed, lost ${damage} HP.`], status: hp ? "active" : "dead", endedAt: hp ? undefined : now, banked: 0 };
  }
  if (id === 2 && choice === "heal") return { ...run, hp: Math.min(100, hp + 30), opened, cursed: false, history: [...history, `${room.name}: restored ${Math.min(30, 100 - hp)} HP.`] };
  const item = { room: id, value };
  return { ...run, hp, opened, cursed: id === 3, items: run.items.length < 2 ? [...run.items, item] : run.items, offer: run.items.length < 2 ? null : item, history: [...history, `${room.name}: found ${value} demo gold${id === 3 ? " and a curse" : ""}.`] };
}
export function decideOffer(run: ExtractionRun, index: number | null): ExtractionRun {
  if (run.status !== "active" || !run.offer || (index !== null && (index < 0 || index >= run.items.length))) return run;
  const items = [...run.items];
  if (index !== null) items[index] = run.offer;
  const decision = index === null
    ? `Left ${ROOMS[run.offer.room].name} relic (${run.offer.value} gold) behind.`
    : `Replaced ${ROOMS[run.items[index].room].name} relic (${run.items[index].value} gold) with ${ROOMS[run.offer.room].name} relic (${run.offer.value} gold).`;
  return { ...run, items, offer: null, history: [...run.history, decision] };
}
export function extractRun(run: ExtractionRun, now: number): ExtractionRun {
  const current = expire(run, now);
  if (current.status !== "active" || current.offer || current.chamberId !== null || distance(current, EXTRACTION_PORTAL) > 1) return current;
  return { ...current, status: "extracted", endedAt: now, banked: current.items.reduce((sum, item) => sum + item.value, 0) };
}
export function randomValue(id: number) {
  const room = ROOMS[id];
  const span = room.max - room.min + 1;
  const limit = 0x100000000 - (0x100000000 % span);
  const value = new Uint32Array(1);
  do crypto.getRandomValues(value); while (value[0] >= limit);
  return room.min + value[0] % span;
}

/** Enter from an adjacent arena door; encounters resolve only inside their chamber. */
export function enterChamber(run: ExtractionRun, id: number): ExtractionRun {
  const door = QUESTS[id];
  if (!door || run.status !== "active" || run.offer || run.chamberId !== null || roomCount(run) >= 3 || (run.opened & (1 << id)) || distance(run, door) > 1) return run;
  return { ...run, arenaPosition: { x: run.x, y: run.y }, chamberId: id, ...CHAMBER_SPAWN };
}
export function leaveChamber(run: ExtractionRun): ExtractionRun {
  if (run.status !== "active" || run.offer || run.chamberId === null || !run.arenaPosition || distance(run, CHAMBERS[run.chamberId].entrance) > 1) return run;
  return { ...run, ...run.arenaPosition, chamberId: null, arenaPosition: null, ...(run.hazards ? {hazards: {...run.hazards, immuneUntilMs: Math.max(run.hazards.immuneUntilMs, run.hazards.elapsedMs + 1000)}} : {}) };
}
export function restoreExtraction(raw: string, now: number): ExtractionRun | null {
  try {
    const value = JSON.parse(raw);
    if (!value || (value.version !== 1 && value.version !== 2 && value.version !== 3 && value.version !== 4 && value.version !== 5) || !Array.isArray(value.items) || !Array.isArray(value.history) || !Number.isFinite(value.startedAt) || !Number.isInteger(value.opened) || !Number.isFinite(value.hp) || !["active", "extracted", "dead", "timed_out", "forfeited"].includes(value.status)) return null;
    if (value.version === 1) { value.version = 2; value.chamberId = null; value.arenaPosition = null; }
    if (value.chamberId !== null && (!Number.isInteger(value.chamberId) || !CHAMBERS[value.chamberId] || !value.arenaPosition || !isWalkable(value.arenaPosition.x, value.arenaPosition.y))) return null;
    if (!(value.chamberId === null ? isWalkable(value.x, value.y) : chamberWalkable(value.chamberId, value.x, value.y))) return null;
    if (value.version === 4 || value.version === 5) {
      if (!/^[a-f0-9]{32}$/.test(value.runId) || (value.version === 4 ? value.rulesRevision !== EXTRACTION_REVISION : value.rulesRevision !== "staked-extraction-v2") || !["practice", "daily"].includes(value.mode) || (value.version === 5 ? value.mode !== "practice" || !Number.isSafeInteger(value.stakeCents) || value.stakeCents < 100 || value.stakeCents > 10_000 : value.mode === "daily" ? !validDaily(value.challenge) : value.challenge !== undefined)) return null;
      if (value.status === "active") value.resumed = true;
    }
    if (value.version >= 3) {
      if (!validHazards(value.hazards)) return null;
      if (value.status === "active") value.hazards.immuneUntilMs = Math.max(value.hazards.immuneUntilMs, value.hazards.elapsedMs + 1000);
    } else delete value.hazards;
    return expire(value as ExtractionRun, now);
  } catch { return null; }
}
