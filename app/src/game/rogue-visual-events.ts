import type { ExtractionVisualState } from "./extraction-visual-state";

type Run = NonNullable<ExtractionVisualState["run"]>;
export type RogueCue = "Interact" | "PickUp" | "Hit_A" | "Death_A";

/** Cosmetic cues only; restores, new runs and stale snapshots never replay a one-shot. */
export function rogueVisualEvents(
  before: Run | null,
  now: Run | null,
): RogueCue[] {
  if (!before || !now || before.id !== now.id || before.status !== "active")
    return [];
  if (now.status === "dead") return ["Death_A"];
  if (now.status === "extracted") return ["Interact"];
  if (now.hp < before.hp) return ["Hit_A"];
  if (now.opened !== before.opened)
    return now.carried !== before.carried
      ? ["Interact", "PickUp"]
      : ["Interact"];
  if (now.carried !== before.carried) return ["PickUp"];
  return [];
}
