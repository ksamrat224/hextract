import { ROOMS } from "./extraction-rules";

export const EXTRACTION_REVISION = "extraction-hazards-v1";
export type RunMode = "practice" | "daily";
export type DailyChallenge = { day: string; seedId: string; rewards: number[] };
export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);
export const dailySeed = (day: string) => `hextract:extraction:daily:v1:${EXTRACTION_REVISION}:${day}`;
export function runId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}
export function validDay(day: unknown): day is string {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && utcDay(Date.parse(day)) === day;
}
export async function prepareDaily(day: string): Promise<DailyChallenge> {
  if (!validDay(day) || !globalThis.crypto?.subtle) throw new Error("Daily Challenge preparation is unavailable. Retry or choose Practice.");
  const seedId = dailySeed(day);
  const rewards = await Promise.all(ROOMS.map(async (room, id) => {
    const span = room.max - room.min + 1;
    const limit = 0x100000000 - 0x100000000 % span;
    for (let counter = 0; counter < 1024; counter++) {
      const bytes = new TextEncoder().encode(`${seedId}:room:${id}:draw:${counter}`);
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      const value = new DataView(hash).getUint32(0, false);
      if (value < limit) return room.min + value % span;
    }
    throw new Error("Daily Challenge preparation failed. Please retry.");
  }));
  return { day, seedId, rewards };
}
export function validDaily(value: unknown): value is DailyChallenge {
  if (!value || typeof value !== "object") return false;
  const v = value as DailyChallenge;
  return validDay(v.day) && v.seedId === dailySeed(v.day) && Array.isArray(v.rewards) && v.rewards.length === ROOMS.length
    && v.rewards.every((reward, id) => Number.isInteger(reward) && reward >= ROOMS[id].min && reward <= ROOMS[id].max);
}
