"use client";
import { useEffect, useRef } from "react";

type Props = {
  /** the characters the wall is made of */
  chars?: string;
  /** size of one cell in CSS px (the font is set from the width) */
  cell?: readonly [number, number];
  /** the wall goes from this dark grey ("r g b") when quiet... */
  dark?: string;
  /** ...to this light colour at the crest of a wave */
  light?: string;
  /** colour round the edge of the pointer's glow and of clicks, "r g b" (the middle of the glow is white) */
  hot?: string;
  /** brightness of the resting wall, 0..1 */
  base?: number;
  /** where the waves come from, as a fraction of the width and of the height (from the top) */
  origin?: readonly [number, number];
  /** seconds to wait before the waves start out of the origin (the wall is empty until then) */
  startDelay?: number;
  /** false draws one still picture and ignores the pointer */
  animate?: boolean;
  /** false leaves out the pointer glow and the click rings (the waves and the changing characters still run) */
  interactive?: boolean;
  /** a lighter picture for weak devices: one set of waves, fewer wobbles */
  lite?: boolean;
  /** the most times a second the wall is redrawn (0 = every display frame) */
  fps?: number;
  className?: string;
};

const DEFAULT_CELL = [10, 16] as const; // constants, so the effect does not restart on every render
const DEFAULT_ORIGIN = [0.5, 0.8] as const;
const LEVELS = 44; // brightness steps a character can have: many, so a wave is a smooth gradient and not bands
const WAVE_SPEED = 150; // css px per second
const WAVE_SPACING = 320; // css px from one wave to the next
const REVEAL_SPEED = 700; // css px per second: how fast the first wave uncovers the wall

const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A wall of characters (like a screen full of code) in greys, dark to light. It stays empty until `startDelay`, then a first wave
 * goes out from `origin` and uncovers it, and after that waves keep rolling out of the same place like half circles. Every character
 * also changes on its own, a different one at its own pace, flashing as it does, like falling code. The pointer lights up the
 * characters round it - white in the middle, orange round the edge - and a click sends a ring across the wall. Each glyph is drawn
 * once into an atlas for every brightness, so a frame is only a copy per cell.
 */
export function CharField({
  chars = "{}<>/\\;=+-_*#:.01",
  cell = DEFAULT_CELL,
  dark = "30 31 34",
  light = "98 100 108",
  hot = "255 64 0",
  base = 0.2,
  origin = DEFAULT_ORIGIN,
  startDelay = 1.6,
  animate = true,
  interactive = true,
  lite = false,
  fps = 0,
  className,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const glyphs = [...chars];
    const [cw, ch] = cell;
    const [dr, dg, db] = dark.split(" ").map(Number);
    const [lr, lg, lb] = light.split(" ").map(Number);
    const [hr, hg, hb] = hot.split(" ").map(Number);

    let dpr = 1;
    let cols = 0;
    let rows = 0;
    let atlas: HTMLCanvasElement | null = null;
    // what never changes for a cell is worked out once, when the size changes, not on every frame
    let cellD = new Float32Array(0); // distance from the origin
    let cellAng = new Float32Array(0); // angle from the origin
    let cellPace = new Float32Array(0); // how often its character changes
    let cellOff = new Float32Array(0); // when, within that rhythm
    let cellFade = new Float32Array(0); // the linear fade from top to bottom
    let cellShim = new Float32Array(0); // where it is in the slow shimmer
    let cellStep = new Int32Array(0); // the step its character was last changed at
    let cellGlyph = new Uint8Array(0);
    let w = 0; // cell size in device pixels
    let h = 0;

    // Two sets of pictures of every character at every brightness: greys for the wall (dark grey to light), and a glow for the
    // pointer (faint orange, then orange, then white at the top).
    const buildAtlas = () => {
      w = Math.round(cw * dpr);
      h = Math.round(ch * dpr);
      atlas = document.createElement("canvas");
      atlas.width = w * glyphs.length;
      atlas.height = h * LEVELS * 2;
      const a = atlas.getContext("2d")!;
      a.font = `${Math.round(cw * 1.25 * dpr)}px ui-monospace, "JetBrains Mono", Menlo, monospace`;
      a.textAlign = "center";
      a.textBaseline = "middle";
      const mix = (x: number, y: number, t: number) => Math.round(x + (y - x) * t);
      // Colours are solid (a character is never see-through): the wall goes from dark grey to a grey that is still dark.
      // The glow starts from that same grey and moves, smoothly and a little at a time, to a dim orange, a full orange, and a
      // soft warm cream at the very centre; the orange is dimmer while it is faint, so it rises out of the grey instead of cutting in.
      const ease = (x: number) => x * x * x * (x * (x * 6 - 15) + 10); // smoother than smoothstep: no visible start or stop
      const range = (lo: number, hi: number, x: number) => ease(Math.min(1, Math.max(0, (x - lo) / (hi - lo))));
      for (let l = 0; l < LEVELS; l++) {
        const v = l / (LEVELS - 1);
        const gr = mix(dr, lr, v);
        const gg = mix(dg, lg, v);
        const gb = mix(db, lb, v);
        a.fillStyle = `rgb(${gr}, ${gg}, ${gb})`;
        glyphs.forEach((gl, i) => a.fillText(gl, i * w + w / 2, l * h + h / 2));

        // the glow (a function of the glow's own strength, not of the wall): from a warm grey at the faint rim, to orange, to near
        // white in the middle. How much of it shows over the wall is decided when it is drawn, so the rim melts into the wall.
        const lum = 0.45 + 0.55 * range(0, 0.55, v);
        const toOrange = range(0.02, 0.5, v);
        const toWhite = range(0.6, 1, v);
        let rr = mix(72, Math.round(hr * lum), toOrange);
        let g2 = mix(66, Math.round(hg * lum + 14 * toOrange), toOrange);
        let bb = mix(64, Math.round(hb * lum + 6 * toOrange), toOrange);
        rr = mix(rr, 252, toWhite);
        g2 = mix(g2, 246, toWhite);
        bb = mix(bb, 240, toWhite);
        a.fillStyle = `rgb(${rr}, ${g2}, ${bb})`;
        glyphs.forEach((gl, i) => a.fillText(gl, i * w + w / 2, (LEVELS + l) * h + h / 2));
      }
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      cols = Math.ceil(canvas.clientWidth / cw);
      rows = Math.ceil(canvas.clientHeight / ch);
      buildAtlas();
      const n = cols * rows;
      cellD = new Float32Array(n);
      cellAng = new Float32Array(n);
      cellPace = new Float32Array(n);
      cellOff = new Float32Array(n);
      cellFade = new Float32Array(n);
      cellShim = new Float32Array(n);
      cellStep = new Int32Array(n).fill(-1);
      cellGlyph = new Uint8Array(n);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const c = j * cols + i;
          const dx0 = (i + 0.5) * cw - W * origin[0];
          const dy0 = (j + 0.5) * ch - H * origin[1];
          cellD[c] = Math.hypot(dx0, dy0);
          cellAng[c] = Math.atan2(dy0, dx0);
          cellPace[c] = 0.15 + 0.9 * hash(j, i + 9.7);
          cellOff[c] = hash(i + 3.1, j + 5.3) * 40;
          cellFade[c] = 0.55 + 0.45 * (1 - ((j + 0.5) * ch) / H); // a linear fade: stronger at the top of the screen, calmer below
          cellShim[c] = i * 0.21 + j * 0.34;
        }
      }
    };

    const pointer = { x: -9999, y: -9999, on: false, k: 0 }; // k: how strongly the glow shows, eased towards 1 (on) or 0 (off)
    const rings: { x: number; y: number; t: number }[] = [];
    const toLocal = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onMove = (e: PointerEvent) => {
      const p = toLocal(e);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.on = true;
    };
    const onDown = (e: PointerEvent) => {
      const p = toLocal(e);
      rings.push({ x: p.x, y: p.y, t: performance.now() });
      if (rings.length > 6) rings.shift();
      if (e.pointerType === "touch") {
        // a finger has no hover: the glow is under it while it is down, and fades once it lifts
        pointer.x = p.x;
        pointer.y = p.y;
        pointer.on = true;
      }
    };
    const onLeave = () => (pointer.on = false);
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") pointer.on = false;
    };

    const start = performance.now() + startDelay * 1000;
    let lastNow = performance.now();
    const draw = (now: number, still = false) => {
      if (!atlas) return;
      const t = still ? 0 : (now - start) / 1000; // seconds since the waves began (negative before)
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      // everything that is measured in px is made smaller on a narrow screen, so a phone shows the same picture in less space
      const k = Math.min(1, Math.max(0.55, W / 1200));
      const ox = W * origin[0];
      const oy = H * origin[1];
      const wavesBegan = still || t >= 0;
      const reveal = still ? 1e5 : Math.max(0, t) * REVEAL_SPEED * k; // radius that the first wave has uncovered so far
      const spacing = WAVE_SPACING * k;
      const speed = WAVE_SPEED * k;
      const reach = W < 700 ? 66 : 78; // how far the pointer's glow reaches: small, so it reads as a spot of light
      pointer.k += ((pointer.on ? 1 : 0) - pointer.k) * (1 - Math.exp(-Math.min(0.1, (now - lastNow) / 1000) * 9));
      lastNow = now;
      if (!wavesBegan && !rings.length) return;
      const clock = now / 1000;
      const wobT = k * 26;
      for (let j = 0; j < rows; j++) {
        const y = (j + 0.5) * ch;
        for (let i = 0; i < cols; i++) {
          const c = j * cols + i;
          const x = (i + 0.5) * cw;
          const d = cellD[c];
          const ang = cellAng[c];
          // 0 until the first wave reaches this cell, then it fades in behind the wave
          const shown = still ? 1 : smooth(d - 40, d + 220, reveal) * (wavesBegan ? 1 : 0);

          // every character changes on its own: its own pace, its own moment, and a small flash when it does
          const step = clock * cellPace[c] + cellOff[c];
          const whole = Math.floor(step);
          if (whole !== cellStep[c]) {
            cellStep[c] = whole;
            cellGlyph[c] = Math.floor(hash(i + whole * 7.13, j + 1.7) * glyphs.length); // only worked out when it actually changes
          }
          const glyph = cellGlyph[c];
          const flash = still ? 0 : Math.exp(-(step - whole) * 7) * 0.22;

          let v = 0;
          if (shown > 0) {
            const shimmer = 0.6 + 0.8 * (0.5 + 0.5 * Math.sin(cellShim[c] + t * 0.4 + (lite ? 0 : 2.4 * Math.sin(j * 0.09 - t * 0.15))));
            v = base * cellFade[c] * shimmer * shown + flash * shown * (0.4 + base);
            if (!still) {
              // Waves going out of the origin; the fronts wobble (the radius is bent by the angle and the time). The full version has
              // a second, finer set sliding over the first and some directions livelier than others; the light version has one set.
              const wob = lite
                ? wobT * Math.sin(ang * 3 + t * 0.3)
                : wobT * Math.sin(ang * 3 + t * 0.3) + k * (14 * Math.sin(ang * 7 - t * 0.22) + 8 * Math.sin(d * 0.012 - t * 0.4));
              const dw = d + wob;
              const slow = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * ((dw - t * speed) / spacing)), 2.4);
              let waves = 0.85 * slow;
              let fan = 0.85;
              if (!lite) {
                const fast = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * ((dw - t * 85 * k) / (200 * k))), 3);
                waves += 0.4 * fast;
                fan = 0.75 + 0.25 * Math.sin(ang * 2 + t * 0.18); // some directions are livelier than others
              }
              v += waves * Math.exp(-d / 1500) * fan * shown;
              // the front of the first wave glows
              const front = (d - reveal) / 70;
              v += Math.exp(-front * front) * 0.7;
            }
          }
          let glow = 0;
          if (animate && interactive) {
            if (pointer.k > 0.01) {
              const dx = x - pointer.x;
              const dy = y - pointer.y;
              glow += Math.exp(-(dx * dx + dy * dy) / (reach * reach)) * pointer.k;
            }
            for (const ring of rings) {
              const age = (now - ring.t) / 1000;
              if (age > 2.2) continue;
              const rd = (Math.hypot(x - ring.x, y - ring.y) - age * 520) / 30;
              glow += Math.exp(-rd * rd) * (1 - age / 2.2) * 0.8;
            }
          }
          // the wall first, then the glow drawn over it: the glow does not depend on the waves, and where it is faint it only tints
          // the wall's own character, so there is no edge between the two
          const dx = i * cw * dpr;
          const dy = j * ch * dpr;
          if (v >= 0.015) {
            const level = Math.max(0, Math.min(LEVELS - 1, Math.round(v * (LEVELS - 1))));
            ctx.drawImage(atlas, glyph * w, level * h, w, h, dx, dy, w, h);
          }
          if (glow > 0.012) {
            const gl = Math.min(1, glow * 1.25); // a little over, so the middle really reaches white
            const level = Math.round(gl * (LEVELS - 1));
            const cover = Math.pow(Math.min(1, gl * 1.5), 1.3); // how much of the glow shows: all of it in the middle, a little at the rim
            ctx.globalAlpha = cover;
            ctx.drawImage(atlas, glyph * w, (LEVELS + level) * h, w, h, dx, dy, w, h);
            ctx.globalAlpha = 1;
          }
        }
      }
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (!animate) draw(0, true);
    });
    ro.observe(canvas);

    let raf = 0;
    if (animate) {
      let lastDraw = 0;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (fps > 0 && now - lastDraw < 1000 / fps - 3) return; // a lower rate on weak devices: the waves are slow, so it still looks smooth
        lastDraw = now;
        draw(now);
      };
      raf = requestAnimationFrame(loop);
      if (interactive) {
        // the canvas lets the pointer through, so the page is listened to instead
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerdown", onDown);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
        document.addEventListener("pointerleave", onLeave);
      }
    } else {
      draw(0, true);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [chars, cell, dark, light, hot, base, origin, startDelay, animate, interactive, lite, fps]);

  return <canvas ref={ref} aria-hidden className={className} />;
}
