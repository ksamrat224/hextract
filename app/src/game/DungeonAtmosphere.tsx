"use client";

import { useEffect, useRef } from "react";

/** Decorative only. Phaser remains the sole owner of the map and input. */
export function DungeonAtmosphere() {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const host = layer?.parentElement;
    if (!layer || !host) return;

    const desktop = window.matchMedia("(min-width: 600px) and (min-height: 500px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let generation = 0;
    let disposeScene: (() => void) | undefined;

    const setup = async () => {
      const current = ++generation;
      disposeScene?.();
      disposeScene = undefined;
      layer.replaceChildren();
      layer.dataset.renderer = "fallback";
      if (!desktop.matches) return;

      try {
        const THREE = await import("three");
        if (current !== generation) return;
        // Renderer construction logs a console error before throwing when WebGL
        // is unavailable. Probe once and hand the same context to Three instead.
        const canvas = document.createElement("canvas");
        const webglContext = canvas.getContext("webgl2", {
          alpha: true,
          antialias: false,
          powerPreference: "low-power",
        });
        if (!webglContext) return;
        const renderer = new THREE.WebGLRenderer({
          canvas,
          context: webglContext,
          alpha: true,
          antialias: false,
          powerPreference: "low-power",
        });
        if (current !== generation) {
          renderer.dispose();
          renderer.forceContextLoss();
          return;
        }
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.domElement.className = "dungeon-atmosphere-canvas";
        renderer.domElement.setAttribute("aria-hidden", "true");
        layer.append(renderer.domElement);
        layer.dataset.renderer = "webgl";

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(0, 608, 0, 380, 1, 100);
        camera.position.set(0, 0, 50);
        camera.lookAt(0, 0, 0);
        const objects: { geometry: import("three").BufferGeometry; material: import("three").Material }[] = [];
        const spriteMaterials: import("three").Material[] = [];
        const addStone = (x: number, y: number, w: number, h: number, color: number, opacity: number) => {
          const geometry = new THREE.BoxGeometry(w, h, 7);
          const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.position.set(x, y, 1);
          scene.add(mesh);
          objects.push({ geometry, material });
        };

        // A narrow stone lip follows the outside wall; the map's doors and floor stay unobscured.
        for (let x = 15; x < 608; x += 38) {
          addStone(x, 6, 34, 5, x % 76 < 38 ? 0x605745 : 0x776a50, 0.45);
          addStone(x, 374, 34, 5, 0x4b4338, 0.34);
        }
        for (let y = 24; y < 380; y += 38) {
          addStone(6, y, 5, 32, 0x625843, 0.36);
          addStone(602, y, 5, 32, 0x625843, 0.36);
        }

        const glowCanvas = document.createElement("canvas");
        glowCanvas.width = glowCanvas.height = 64;
        const context = glowCanvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 31);
        gradient.addColorStop(0, "rgba(255,199,102,.45)");
        gradient.addColorStop(0.32, "rgba(217,164,82,.18)");
        gradient.addColorStop(1, "rgba(217,164,82,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 64, 64);
        const glowTexture = new THREE.CanvasTexture(glowCanvas);
        const flames: import("three").Mesh[] = [];
        const embers: { mesh: import("three").Mesh; x: number; y: number; speed: number }[] = [];
        for (const [x, y] of [[28, 68], [580, 100], [28, 312], [580, 285]]) {
          addStone(x, y + 11, 10, 12, 0x483b2a, 0.9);
          const geometry = new THREE.ConeGeometry(5, 14, 4);
          const material = new THREE.MeshBasicMaterial({ color: 0xf2b95f, transparent: true, opacity: 0.86, depthWrite: false });
          const flame = new THREE.Mesh(geometry, material);
          flame.position.set(x, y, 5);
          scene.add(flame);
          objects.push({ geometry, material });
          flames.push(flame);
          const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, transparent: true, opacity: 0.8, depthWrite: false }));
          glow.position.set(x, y, 4);
          glow.scale.set(94, 94, 1);
          scene.add(glow);
          spriteMaterials.push(glow.material);
        }
        for (let i = 0; i < 8; i++) {
          const x = i < 4 ? 31 : 577;
          const y = 54 + (i % 4) * 78;
          const geometry = new THREE.PlaneGeometry(2, 2);
          const material = new THREE.MeshBasicMaterial({ color: 0xe8c389, transparent: true, opacity: 0.54, depthWrite: false });
          const mesh = new THREE.Mesh(geometry, material);
          mesh.position.set(x, y, 7);
          scene.add(mesh);
          objects.push({ geometry, material });
          embers.push({ mesh, x, y, speed: 4 + (i % 3) * 2 });
        }

        let visible = true;
        let frame = 0;
        let last = 0;
        const render = (time: number) => {
          if (document.hidden || !visible) return;
          if (time - last >= 33 || reducedMotion.matches) {
            last = time;
            if (!reducedMotion.matches) {
              flames.forEach((flame, i) => flame.scale.set(0.9 + Math.sin(time / 300 + i) * 0.11, 0.92 + Math.sin(time / 260 + i) * 0.08, 1));
              embers.forEach(({ mesh, x, y, speed }, i) => {
                mesh.position.x = x + Math.sin(time / 1000 + i * 2) * 4;
                mesh.position.y = y - ((time / 1000 * speed + i * 7) % 27);
              });
            }
            renderer.render(scene, camera);
          }
          if (!reducedMotion.matches) frame = requestAnimationFrame(render);
        };
        const resize = () => {
          const scale = Math.min(host.clientWidth / 608, host.clientHeight / 380);
          if (!Number.isFinite(scale) || scale <= 0) return;
          const width = Math.round(608 * scale);
          const height = Math.round(380 * scale);
          layer.style.width = `${width}px`;
          layer.style.height = `${height}px`;
          layer.style.left = `${Math.round((host.clientWidth - width) / 2)}px`;
          layer.style.top = `${Math.round((host.clientHeight - height) / 2)}px`;
          renderer.setSize(width, height, false);
          if (reducedMotion.matches) renderer.render(scene, camera);
        };
        const observer = new ResizeObserver(resize);
        observer.observe(host);
        const intersection = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          if (visible && !reducedMotion.matches && !frame) frame = requestAnimationFrame(render);
          if (!visible && frame) { cancelAnimationFrame(frame); frame = 0; }
        });
        intersection.observe(host);
        const onVisibility = () => {
          if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; }
          else if (!document.hidden && visible && !reducedMotion.matches && !frame) frame = requestAnimationFrame(render);
        };
        document.addEventListener("visibilitychange", onVisibility);
        resize();
        if (reducedMotion.matches) renderer.render(scene, camera);
        else frame = requestAnimationFrame(render);
        disposeScene = () => {
          cancelAnimationFrame(frame);
          observer.disconnect();
          intersection.disconnect();
          document.removeEventListener("visibilitychange", onVisibility);
          objects.forEach(({ geometry, material }) => { geometry.dispose(); material.dispose(); });
          spriteMaterials.forEach((material) => material.dispose());
          glowTexture.dispose();
          renderer.dispose();
          renderer.forceContextLoss();
          renderer.domElement.remove();
          layer.removeAttribute("style");
        };
      } catch {
        // Unsupported WebGL or context loss leaves the CSS-only frame in place.
        layer.dataset.renderer = "fallback";
      }
    };
    desktop.addEventListener("change", setup);
    reducedMotion.addEventListener("change", setup);
    void setup();
    return () => {
      generation++;
      desktop.removeEventListener("change", setup);
      reducedMotion.removeEventListener("change", setup);
      disposeScene?.();
    };
  }, []);

  return <div ref={layerRef} className="dungeon-atmosphere-layer" data-renderer="fallback" aria-hidden="true" />;
}
