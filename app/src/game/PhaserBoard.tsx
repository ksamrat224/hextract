"use client";

import { useEffect, useRef } from "react";
import {
  CHESTS,
  EARLY_EXIT,
  ENEMY,
  EXIT,
  MAP,
  type DemoState,
  type Direction,
} from "./model";
import { QUESTS } from "./quest-rules";
import { GATES } from "./wager-rules";
import { GUARDIANS } from "./hunt-discovery";
import type { HazardView } from "./extraction-hazards";
import type { ChamberLayout } from "./extraction-chambers";
import { DungeonAtmosphere } from "./DungeonAtmosphere";

type Props = {
  state: DemoState;
  onMove: (direction: Direction) => void;
  onInteract: () => void;
  wagerMode?: boolean;
  questMode?: boolean;
  gatePhase?: string;
  gateIndex?: number;
  exploration?: { tiles: readonly string[] };
  portal?: { x: number; y: number };
  chamber?: ChamberLayout;
  extractionHazards?: HazardView;
  atmosphere?: boolean;
};

export function PhaserBoard({
  state,
  onMove,
  onInteract,
  wagerMode = false,
  questMode = false,
  gatePhase = "active",
  gateIndex = 0,
  exploration,
  portal,
  chamber,
  extractionHazards,
  atmosphere = false,
}: Props) {
  const hazardRef = useRef(extractionHazards);
  hazardRef.current = extractionHazards;
  const explorationRef = useRef(exploration);
  explorationRef.current = exploration;
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<import("phaser").Game | null>(null);
  const callbacks = useRef({ onMove, onInteract });
  const stateRef = useRef(state);
  const gateRef = useRef({ phase: gatePhase, index: gateIndex });
  gateRef.current = { phase: gatePhase, index: gateIndex };
  callbacks.current = { onMove, onInteract };
  stateRef.current = state;

  useEffect(() => {
    let disposed = false;
    const observer = new ResizeObserver(() => {
      if (host.current && game.current && questMode)
        game.current.scale.setParentSize(
          host.current.clientWidth,
          host.current.clientHeight,
        );
    });
    if (host.current && questMode) observer.observe(host.current);
    void import("phaser").then((Phaser) => {
      if (disposed || !host.current) return;
      const tile = 38;
      const landmarks = questMode ? QUESTS : GATES;
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      );
      class Dungeon extends Phaser.Scene {
        private floors: {
          image: import("phaser").GameObjects.Image;
          key: string;
        }[] = [];
        private lastTiles?: readonly string[];
        private player?: import("phaser").GameObjects.Image;
        private crown?: import("phaser").GameObjects.Rectangle;
        private chests: import("phaser").GameObjects.Image[] = [];
        private encounterArt?: import("phaser").GameObjects.Graphics;
        private keys?: Record<string, import("phaser").Input.Keyboard.Key>;
        private lastStep = 0;
        private hazardArt?: import("phaser").GameObjects.Graphics;
        private hazardLabel?: import("phaser").GameObjects.Text;
        constructor() {
          super("dungeon");
        }
        preload() {
          this.load.svg("floor-art", "/art/floor.svg");
          this.load.svg("wall-art", "/art/wall.svg");
          this.load.svg("door-art", "/art/door.svg");
          this.load.svg("player-art", "/art/player.svg");
        }
        create() {
          this.keys = this.input.keyboard?.addKeys(
            "W,A,S,D,UP,RIGHT,DOWN,LEFT",
          ) as Record<string, import("phaser").Input.Keyboard.Key> | undefined;
          this.cameras.main.setBackgroundColor("#0e1317");
          (chamber?.map ?? MAP).forEach((row, y) =>
            [...row].forEach((cell, x) => {
              const wall = cell === "#";
              const px = x * tile,
                py = y * tile;
              const image = this.add.image(
                px + 19,
                py + 19,
                wall ? "wall-art" : "floor-art",
              );
              if (!wall) this.floors.push({ image, key: `${x},${y}` });
            }),
          );
          if (!wagerMode) {
            this.add
              .rectangle(
                EARLY_EXIT.x * tile + 19,
                EARLY_EXIT.y * tile + 19,
                30,
                30,
                0x3b746c,
              )
              .setStrokeStyle(2, 0xa7ead1);
            this.add.text(
              EARLY_EXIT.x * tile + 11,
              EARLY_EXIT.y * tile + 10,
              "↖",
              { fontSize: "20px", color: "#e6fffa" },
            );
            this.add
              .rectangle(
                EXIT.x * tile + 19,
                EXIT.y * tile + 19,
                30,
                30,
                0x246c79,
              )
              .setStrokeStyle(2, 0x9df4e8);
            this.add.text(EXIT.x * tile + 11, EXIT.y * tile + 10, "↗", {
              fontSize: "20px",
              color: "#e6fffa",
            });
          }
          if (portal) {
            this.add.circle(portal.x * tile + 19, portal.y * tile + 19, 15, 0x246c79).setStrokeStyle(3, 0x9df4e8);
            this.add.text(portal.x * tile + 19, portal.y * tile + 19, "↗", { fontSize: "20px", color: "#ffffff" }).setOrigin(0.5);
          }
          if (chamber) {
            this.add.image(chamber.entrance.x * tile + 19, chamber.entrance.y * tile + 17, "door-art").setTint(0x9df4e8);
            this.add.text(chamber.entrance.x * tile + 19, chamber.entrance.y * tile + 40, "RETURN", { fontSize: "10px", color: "#9df4e8", backgroundColor: "#110f0a" }).setOrigin(0.5);
            this.add.text(chamber.encounter.x * tile + 19, chamber.encounter.y * tile - 10, chamber.object, { fontSize: "11px", color: "#ffffff", backgroundColor: "#110f0a" }).setOrigin(0.5);
            this.add.circle(chamber.encounter.x * tile + 19, chamber.encounter.y * tile + 19, 29, chamber.accent, 0.12);
            const px = chamber.encounter.x * tile + 19;
            const py = chamber.encounter.y * tile + 19;
            const art = this.add.graphics();
            this.encounterArt = art;
            art.fillStyle(0x352a24).fillRect(px - 16, py + 11, 32, 6);
            art.fillStyle(chamber.accent);
            if (chamber.id === 0 || chamber.id === 4) {
              art.fillRect(px - 13, py - 9, 26, 22);
              art.fillStyle(0x453223).fillRect(px - 10, py - 6, 20, 6);
              art.fillStyle(0xffe0a0).fillRect(px - 2, py - 2, 4, 9);
            } else if (chamber.id === 1) {
              art.fillRect(px - 15, py + 2, 30, 8);
              for (let dx = -12; dx <= 8; dx += 10) art.fillTriangle(px + dx, py + 2, px + dx + 4, py - 12, px + dx + 8, py + 2);
            } else if (chamber.id === 2) {
              art.fillRect(px - 14, py, 28, 12);
              art.fillStyle(0x286c65).fillRect(px - 10, py + 2, 20, 6);
              art.fillStyle(0xb4ffe5).fillRect(px - 2, py - 14, 4, 14);
            } else if (chamber.id === 3) {
              art.fillRect(px - 14, py, 28, 6).fillRect(px - 10, py + 6, 5, 8).fillRect(px + 5, py + 6, 5, 8);
              art.fillStyle(0xd8b1ec).fillTriangle(px, py - 17, px - 6, py - 4, px + 6, py - 4);
            } else {
              art.lineStyle(3, chamber.accent).strokeCircle(px, py, 14);
              art.fillTriangle(px - 8, py + 7, px + 1, py - 13, px + 9, py + 7);
            }
          }
          (chamber ? [chamber.encounter] : wagerMode ? landmarks : CHESTS).forEach((chest, id) => {
            this.add
              .rectangle(
                chest.x * tile + 19,
                chest.y * tile + 25,
                28,
                5,
                0x12171b,
              )
              .setAlpha(0.55);
            const box = this.add.image(
              chest.x * tile + 19,
              chest.y * tile + 17,
              "door-art",
            );
            this.chests.push(box);
            if (chamber) box.setVisible(false);
            if (wagerMode && !chamber) {
              const colors = [
                0xf2c46e, 0xcbd2d9, 0x83d7c5, 0xaaa0b8, 0xbab0ed, 0xe39a68,
              ];
              box.setTint(colors[id]);
              this.add
                .text(chest.x * tile + 19, chest.y * tile - 9, `0${id + 1}`, {
                  fontSize: "14px",
                  color: "#f7f1df",
                  fontStyle: "bold",
                  backgroundColor: "#110f0a",
                })
                .setOrigin(0.5);
              const guardian = this.add.circle(
                chest.x * tile + 30,
                chest.y * tile + 29,
                6,
                colors[id],
              );
              if (!reducedMotion.matches)
                this.tweens.add({
                  targets: guardian,
                  y: guardian.y - 4,
                  duration: 1100 + id * 150,
                  yoyo: true,
                  repeat: -1,
                  ease: "Sine.easeInOut",
                });
            }
          });
          if (!wagerMode) {
            this.add.circle(
              ENEMY.x * tile + 19,
              ENEMY.y * tile + 19,
              17,
              0x9c5559,
              0.14,
            );
            this.add
              .circle(ENEMY.x * tile + 19, ENEMY.y * tile + 19, 12, 0x9c5559)
              .setStrokeStyle(2, 0xf1a8ad);
            this.add.text(ENEMY.x * tile + 12, ENEMY.y * tile + 8, "✦", {
              color: "#fff1f2",
              fontSize: "19px",
            });
          }
          this.hazardArt = this.add.graphics().setDepth(2);
          this.hazardLabel = this.add.text(0, 0, "", {fontFamily: "monospace", fontSize: "22px", color: "#fff2d4"}).setOrigin(0.5).setDepth(2);
          this.player = this.add.image(stateRef.current.x * tile + 19, stateRef.current.y * tile + 19, "player-art");
          if (wagerMode) {
            [
              { x: 1, y: 1 },
              { x: 14, y: 8 },
            ].forEach(({ x, y }) => {
              const glow = this.add.circle(
                x * tile + 19,
                y * tile + 19,
                75,
                0xe0a34f,
                0.06,
              );
              this.add.circle(x * tile + 19, y * tile + 19, 24, 0xffbf67, 0.09);
              if (!reducedMotion.matches)
                this.tweens.add({
                  targets: glow,
                  alpha: 0.12,
                  duration: 1500,
                  yoyo: true,
                  repeat: -1,
                });
            });
          }
          this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
            if (
              document.querySelector("dialog[open]") ||
              document.activeElement?.matches(
                "button,input,textarea,select,[contenteditable=true]",
              )
            )
              return;
            if (
              ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", " "].includes(
                event.key,
              )
            )
              event.preventDefault();
            if (!event.repeat && (event.key.toLowerCase() === "e" || event.key === " "))
              callbacks.current.onInteract();
          });
        }
        update(time: number) {
          const current = stateRef.current;
          const hazard = hazardRef.current;
          const art = this.hazardArt;
          art?.clear();
          this.hazardLabel?.setVisible(!!hazard && !chamber);
          if (hazard && art && !chamber) {
            this.player?.setDepth(3);
            const sx = hazard.slime.x * tile + 19, sy = hazard.slime.y * tile + 19;
            const nx = hazard.next.x * tile + 19, ny = hazard.next.y * tile + 19;
            art.lineStyle(2, 0x83d7c5, 0.8).strokeRect(nx - 11, ny - 11, 22, 22);
            art.lineBetween(sx, sy, nx, ny);
            art.fillStyle(0x386c49).fillRect(sx - 13, sy - 6, 26, 16);
            art.fillStyle(0x83d7a0).fillRect(sx - 10, sy - 12, 20, 17);
            art.fillStyle(0x172119).fillRect(sx - 6, sy - 7, 4, 4).fillRect(sx + 3, sy - 7, 4, 4);
            const px = hazard.spike.x * tile + 19, py = hazard.spike.y * tile + 19;
            const color = hazard.phase === "Active" ? 0xe98c78 : hazard.phase === "Warning" ? 0xf2c46e : 0xb8aa95;
            art.lineStyle(hazard.phase === "Resting" ? 2 : 3, color).strokeRect(px - 16, py - 16, 32, 32);
            if (hazard.phase === "Active") {
              for (let i = -1; i <= 1; i++) art.fillStyle(color).fillTriangle(px+i*9-4, py+12, px+i*9, py+3, px+i*9+4, py+12);
            }
            this.hazardLabel?.setPosition(px, py - 3).setText(hazard.phase === "Active" ? "×" : hazard.phase === "Warning" ? "!" : "−");
            if (hazard.hit) art.lineStyle(3, 0xf2c46e).strokeRect(current.x*tile+3,current.y*tile+3,32,32);
          }

          const tiles = explorationRef.current?.tiles;
          if (tiles !== this.lastTiles) {
            const visible = new Set(tiles);
            this.floors.forEach(({ image, key }) =>
              image.setTint(!tiles || visible.has(key) ? 0xffffff : 0x85817b),
            );
            this.lastTiles = tiles;
          }
          if (this.player) {
            const speed = reducedMotion.matches ? 1 : 0.42;
            this.player.x += (current.x * tile + 19 - this.player.x) * speed;
            this.player.y += (current.y * tile + 19 - this.player.y) * speed;
            this.crown?.setPosition(this.player.x, this.player.y - 14);
          }
          this.chests.forEach((box, id) => {
            if (chamber) {
              this.encounterArt?.setAlpha(current.opened & (1 << chamber.id) ? 0.35 : 1);
              return;
            }
            if (!wagerMode) {
              box.setTint(current.opened & (1 << id) ? 0x777777 : 0xffffff);
              return;
            }
            const { phase, index } = gateRef.current;
            const accent = explorationRef.current
              ? parseInt(GUARDIANS[id].color.slice(1), 16)
              : 0x777168;
            const cleared = questMode
              ? !!(current.opened & (1 << id)) ||
                (id === index && phase === "succeeded")
              : id < index;
            const failed = phase === "lost" && id === index;
            const ready =
              id === index &&
              (phase === "active" || (questMode && phase === "exploring")) &&
              Math.abs(current.x - landmarks[id].x) +
                Math.abs(current.y - landmarks[id].y) <=
                1;
            box.setTint(
              failed
                ? 0xe36d5f
                : cleared
                ? 0x83d7c5
                : ready
                ? 0xffd47e
                : id === index
                ? 0xd9a452
                : accent,
            );
            box.setAlpha(
              !reducedMotion.matches &&
                phase === "randomnessPending" &&
                id === index
                ? 0.65 + Math.sin(time / 220) * 0.2
                : 1,
            );
          });
          if (
            document.querySelector("dialog[open]") ||
            (explorationRef.current &&
              document.querySelector(".wallet-adapter-dropdown-list-active")) ||
            current.outcome !== "active" ||
            time - this.lastStep < 115
          )
            return;
          if (
            document.activeElement?.matches(
              "input,textarea,select,[contenteditable=true]",
            )
          )
            return;
          const keys = this.keys;
          if (!keys) return;
          const direction: Direction | undefined =
            keys.W.isDown || keys.UP.isDown
              ? 0
              : keys.D.isDown || keys.RIGHT.isDown
              ? 1
              : keys.S.isDown || keys.DOWN.isDown
              ? 2
              : keys.A.isDown || keys.LEFT.isDown
              ? 3
              : undefined;
          if (direction !== undefined) {
            this.lastStep = time;
            callbacks.current.onMove(direction);
          }
        }
      }
      game.current = new Phaser.Game({
        type: Phaser.AUTO,
        width: 608,
        height: 380,
        parent: host.current,
        backgroundColor: "#0e1317",
        audio: { noAudio: true },
        render: { pixelArt: true },
        scene: Dungeon,
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      });
      if (questMode && host.current)
        game.current.scale.setParentSize(
          host.current.clientWidth,
          host.current.clientHeight,
        );
    });
    return () => {
      observer.disconnect();
      disposed = true;
      game.current?.destroy(true);
      game.current = null;
    };
  }, [wagerMode, questMode, portal, chamber]);

  return (
    <>
      <div
        ref={host}
        className={`game-canvas${atmosphere ? " has-dungeon-atmosphere" : ""}`}
        aria-description={extractionHazards ? `Spikes at 7,4: ${extractionHazards.phase}. Slime at ${extractionHazards.slime.x},${extractionHazards.slime.y}; next tile ${extractionHazards.next.x},${extractionHazards.next.y}.` : undefined}
        aria-label={chamber ? `${chamber.object} chamber: use WASD or arrow keys to move` : "Dungeon map: use WASD or arrow keys to move"}
      >
        {atmosphere && <DungeonAtmosphere />}
      </div>
      <div className="touch-controls" aria-label="Touch game controls">
        <div className="touch-pad">
          <button aria-label="Move up" onClick={() => onMove(0)}>
            ↑
          </button>
          <div>
            <button aria-label="Move left" onClick={() => onMove(3)}>
              ←
            </button>
            <button aria-label="Move down" onClick={() => onMove(2)}>
              ↓
            </button>
            <button aria-label="Move right" onClick={() => onMove(1)}>
              →
            </button>
          </div>
        </div>
        {exploration && (
          <p className="hunt-key-hints">
            <kbd>WASD</kbd> move <span>·</span> <kbd>E</kbd> interact{" "}
            <span>· walking is safe</span>
          </p>
        )}
        <button
          className="touch-interact"
          aria-label={exploration ? "Interact" : undefined}
          onClick={onInteract}
        >
          {questMode ? "Interact" : wagerMode ? "Risk gate" : "Open chest"}
          {exploration && <span aria-hidden="true"> · E</span>}
        </button>
      </div>
    </>
  );
}
