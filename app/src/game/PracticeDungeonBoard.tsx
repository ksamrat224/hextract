"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";
import { PhaserBoard } from "./PhaserBoard";
import { extractionVisualState } from "./extraction-visual-state";
import type { ChamberLayout } from "./extraction-chambers";
import type { HazardView } from "./extraction-hazards";
import type { DemoState, Direction } from "./model";
import type { ExtractionVisualState } from "./extraction-visual-state";

const ThreeDungeonBoard = dynamic(() => import("./ThreeDungeonBoard"), { ssr: false });
const ENABLED = process.env.NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED === "true";

type Props = {
  state: DemoState;
  onMove: (direction: Direction) => void;
  onInteract: () => void;
  portal?: { x: number; y: number };
  chamber?: ChamberLayout;
  hazards?: HazardView;
  nearbyId: number;
  run?: ExtractionVisualState["run"];
};

class RendererBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function PracticeDungeonBoard(props: Props) {
  const [capability, setCapability] = useState<"checking" | "available" | "unavailable">(ENABLED ? "checking" : "unavailable");
  const [failure, setFailure] = useState<"probe" | "renderer" | null>(null);
  useEffect(() => {
    if (!ENABLED) return;
    const probe = document.createElement("canvas");
    try {
      // A software WebGL context is sufficient for a visual preview. Do not
      // force a context loss here: some drivers reset the next renderer too.
      const context = probe.getContext("webgl2");
      const timer = window.setTimeout(() => {
        setCapability(context ? "available" : "unavailable");
        if (!context) setFailure("probe");
      }, 0);
      return () => window.clearTimeout(timer);
    } catch { const timer = window.setTimeout(() => { setCapability("unavailable"); setFailure("probe"); }, 0); return () => window.clearTimeout(timer); }
  }, []);
  if (capability === "checking") return <div className="game-canvas extraction-renderer-loading" role="status" aria-label="Loading dungeon view" />;
  const useThree = capability === "available" && (!props.chamber || props.chamber.id === 0);
  if (!useThree) return <>
    {ENABLED && failure && <p className="extraction-renderer-note" role="status">3D preview {failure === "probe" ? "needs WebGL in this browser" : "could not start"}. Showing the playable 2D board.</p>}
    {process.env.NODE_ENV === "development" && !ENABLED && <p className="extraction-renderer-note" role="status">3D preview is disabled in this local build. Showing the 2D board.</p>}
    <PhaserBoard state={props.state} onMove={props.onMove} onInteract={props.onInteract}
    wagerMode questMode portal={props.portal} chamber={props.chamber} extractionHazards={props.hazards}
    gatePhase="exploring" gateIndex={props.nearbyId} />
  </>;
  const rendererFailed = () => { setFailure("renderer"); setCapability("unavailable"); };
  return <RendererBoundary onFailure={rendererFailed}>
    <ThreeDungeonBoard state={extractionVisualState(props.state, props.chamber, props.hazards, props.portal, props.run)}
      onMove={props.onMove} onInteract={props.onInteract} onFailure={rendererFailed} />
  </RendererBoundary>;
}
