import { CHAMBERS, type ChamberLayout } from "./extraction-chambers";
import type { HazardView } from "./extraction-hazards";
import { MAP, type DemoState } from "./model";
import { QUESTS } from "./quest-rules";

/** Display data only. The practice rules remain the sole owner of position and outcomes. */
export type ExtractionVisualState = {
  map: readonly string[];
  player: { x: number; y: number };
  active: boolean;
  entrances: readonly { id: number; x: number; y: number; opened: boolean; accent: number }[];
  encounter: { x: number; y: number; opened: boolean; accent: number } | null;
  returnDoor: { x: number; y: number } | null;
  portal: { x: number; y: number } | null;
  hazards: HazardView | undefined;
  run: { id: string; hp: number; status: "active" | "extracted" | "dead" | "timed_out" | "forfeited"; opened: number; carried: string; scene: number | null } | null;
};

export function extractionVisualState(
  state: DemoState,
  chamber: ChamberLayout | undefined,
  hazards: HazardView | undefined,
  portal: { x: number; y: number } | undefined,
  run: ExtractionVisualState["run"] = null,
): ExtractionVisualState {
  return {
    map: chamber?.map ?? MAP,
    player: { x: state.x, y: state.y },
    active: state.outcome === "active",
    entrances: chamber ? [] : QUESTS.map((quest) => ({
      id: quest.id,
      x: quest.x,
      y: quest.y,
      opened: Boolean(state.opened & (1 << quest.id)),
      accent: CHAMBERS[quest.id].accent,
    })),
    encounter: chamber ? {
      ...chamber.encounter,
      opened: Boolean(state.opened & (1 << chamber.id)),
      accent: chamber.accent,
    } : null,
    returnDoor: chamber?.entrance ?? null,
    portal: portal ?? null,
    hazards,
    run,
  };
}
