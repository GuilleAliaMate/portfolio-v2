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
  /**
   * Builds the wall with matrix rain instead of the wave that uncovers it: a drop of mint characters falls down every column (the ones
   * nearest the origin first, as a fraction of the width), and behind each drop the column turns black with the wall's characters
   * in place, so whatever is under this canvas is wiped away as the rain passes. When the last drop has gone the wall is already
   * complete and running, and the waves then start as usual. Fixed for the life of the component.
   */
  rain?: readonly [number, number];
  /** make room for the rain's drops in the atlas up front, so the rain can start later (the `rain` prop going from nothing to a point) without rebuilding anything */
  rainReady?: boolean;
  /** called once when the last drop has left the screen */
  onRainDone?: () => void;
  className?: string;
};

/** The characters the wall is made of. The matrix rain before it uses the same ones, so the two screens read as one. */
export const WALL_CHARS = "{}<>/\\;=+-_*#:.01";
const DEFAULT_CELL = [10, 16] as const; // constants, so the effect does not restart on every render
const DEFAULT_ORIGIN = [0.5, 0.8] as const;
const LEVELS = 44; // brightness steps a character can have: many, so a wave is a smooth gradient and not bands
const WAVE_SPEED = 150; // css px per second
const WAVE_SPACING = 320; // css px from one wave to the next
const REVEAL_SPEED = 700; // css px per second: how fast the first wave uncovers the wall
// matrix rain
const RAIN_LEVELS = 16; // brightness steps of a trail, from almost black to full mint
const RAIN_MINT = [59, 207, 157] as const; // #3BCF9D
const RAIN_HEAD = [214, 255, 238] as const; // the leading character of every drop: mint burnt out toward white
const RAIN_FALL_MIN_S = 1.6; // seconds a drop takes to cross the screen: the fastest...
const RAIN_FALL_MAX_S = 2.7; // ...and the slowest
const RAIN_DELAY_S = 1.4; // how late the farthest columns start
const RAIN_WAVES_IN_S = 2.2; // the waves fade in over this long once they start, so they do not pop onto a finished wall

const POW24 = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.4)); // the wave's shape, looked up instead of worked out per cell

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
  chars = WALL_CHARS,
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
  rain,
  rainReady = false,
  onRainDone,
  className,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  // the rain is one run, whatever else restarts the effect below (the waves' delay changes when the rest of the screen is ready)
  const run = useRef({ start: 0, seed: 0, done: false });
  const doneCallback = useRef(onRainDone);
  useEffect(() => {
    doneCallback.current = onRainDone;
  }, [onRainDone]);
  // read on every frame, so starting the rain or changing the waves' delay never restarts the effect below (which rebuilds the atlas)
  const rainRef = useRef(rain);
  const startAt = useRef(0);
  useEffect(() => {
    rainRef.current = rain;
  }, [rain]);
  useEffect(() => {
    startAt.current = performance.now() + startDelay * 1000;
  }, [startDelay]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const withDrops = rainReady;
    const st = run.current;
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
    let cellShS = new Float32Array(0); // sin and cos of where it is in the slow shimmer (an angle sum is cheaper than a sin per cell per frame)
    let cellShC = new Float32Array(0);
    let cellS3 = new Float32Array(0); // sin and cos of 3 x its angle, for the wobble
    let cellC3 = new Float32Array(0);
    let cellDecay = new Float32Array(0); // how much the waves fade with the distance from the origin
    let cellStep = new Int32Array(0); // the step its character was last changed at
    let cellGlyph = new Uint8Array(0);
    let rDelay = new Float32Array(0); // rain: seconds before the column's drop starts
    let rSpeed = new Float32Array(0); // rows per second
    let rTrail = new Float32Array(0); // rows of trail behind the head
    let rRate = new Float32Array(0); // how often the drop's characters change
    let colFront = new Float32Array(0); // where the head is now, in rows from the top (negative: not started)
    let colWipe = new Int32Array(0); // how many rows from the top the head has passed
    let rainEnd = 0; // seconds until the last drop has left
    let w = 0; // cell size in device pixels
    let h = 0;

    // Two sets of pictures of every character at every brightness: greys for the wall (dark grey to light), and a glow for the
    // pointer (faint orange, then orange, then white at the top).
    const buildAtlas = () => {
      w = Math.round(cw * dpr);
      h = Math.round(ch * dpr);
      atlas = document.createElement("canvas");
      atlas.width = w * glyphs.length;
      atlas.height = h * (LEVELS * 2 + (withDrops ? RAIN_LEVELS + 1 : 0));
      const a = atlas.getContext("2d")!;
      a.font = `${Math.round(cw * 1.25 * dpr)}px ui-monospace, Menlo, monospace`;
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
      if (withDrops) {
        // the drops: a mint ramp from black, then the head
        for (let l = 0; l <= RAIN_LEVELS; l++) {
          const v = (l + 1) / RAIN_LEVELS;
          const [r, g, b] = l === RAIN_LEVELS ? RAIN_HEAD : RAIN_MINT.map((c) => Math.round(c * v));
          a.fillStyle = `rgb(${r}, ${g}, ${b})`;
          glyphs.forEach((gl, i) => a.fillText(gl, i * w + w / 2, (LEVELS * 2 + l) * h + h / 2));
        }
      }
    };

    // every column's drop: when it starts, how fast it falls, how long its trail is (worked out when the rain starts, and again if the size changes)
    const setupRain = () => {
      const origin = rainRef.current;
      if (!origin) return;
      if (!st.seed) st.seed = Math.random() * 1000; // a different rain every time, the same one across resizes
      const W = canvas.clientWidth;
      rainEnd = 0;
      for (let i = 0; i < cols; i++) {
        // the columns nearest the origin start first, with some noise so it is never a clean wave
        const spread = Math.min(1, (Math.abs((i + 0.5) * cw - W * origin[0]) / W) * 1.2);
        rDelay[i] = RAIN_DELAY_S * (0.7 * spread + 0.3 * hash(i + st.seed, 1.3));
        rSpeed[i] = rows / (RAIN_FALL_MIN_S + (RAIN_FALL_MAX_S - RAIN_FALL_MIN_S) * hash(i + st.seed, 7.7));
        rTrail[i] = 9 + 20 * hash(i + st.seed, 4.1);
        rRate[i] = 3 + 9 * hash(i + st.seed, 9.9);
        rainEnd = Math.max(rainEnd, rDelay[i] + (rows + rTrail[i]) / rSpeed[i]);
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
      cellShS = new Float32Array(n);
      cellShC = new Float32Array(n);
      cellS3 = new Float32Array(n);
      cellC3 = new Float32Array(n);
      cellDecay = new Float32Array(n);
      cellStep = new Int32Array(n).fill(-1);
      cellGlyph = new Uint8Array(n);
      rDelay = new Float32Array(cols);
      rSpeed = new Float32Array(cols);
      rTrail = new Float32Array(cols);
      rRate = new Float32Array(cols);
      colFront = new Float32Array(cols);
      colWipe = new Int32Array(cols);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      if (rainRef.current) setupRain();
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
          const shim = i * 0.21 + j * 0.34;
          cellShS[c] = Math.sin(shim);
          cellShC[c] = Math.cos(shim);
          cellS3[c] = Math.sin(cellAng[c] * 3);
          cellC3[c] = Math.cos(cellAng[c] * 3);
          cellDecay[c] = Math.exp(-cellD[c] / 1500);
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

        let lastNow = performance.now();
    const draw = (now: number, still = false) => {
      if (!atlas) return;
      const raining = rainRef.current !== undefined;
      if (raining && !st.start) {
        st.start = now;
        setupRain();
      }
      const t = still ? 0 : (now - startAt.current) / 1000; // seconds since the waves began (negative before)
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const W = canvas.clientWidth;
      // everything that is measured in px is made smaller on a narrow screen, so a phone shows the same picture in less space
      const k = Math.min(1, Math.max(0.55, W / 1200));
      const wavesBegan = still || t >= 0;
      const reveal = still ? 1e5 : Math.max(0, t) * REVEAL_SPEED * k; // radius that the first wave has uncovered so far
      const spacing = WAVE_SPACING * k;
      const speed = WAVE_SPEED * k;
      const reach = W < 700 ? 66 : 78; // how far the pointer's glow reaches: small, so it reads as a spot of light
      pointer.k += ((pointer.on ? 1 : 0) - pointer.k) * (1 - Math.exp(-Math.min(0.1, (now - lastNow) / 1000) * 9));
      lastNow = now;
      if (!raining && !wavesBegan && !rings.length) return;
      const clock = now / 1000;
      const wobT = k * 26;
      const sW = Math.sin(t * 0.3); // the wobble's time part, the same for every cell
      const cW = Math.cos(t * 0.3);
      const thin = lite || raining; // the rain is heavy enough already: the waves are still fading in under it

      // matrix rain: where every drop is, and a black strip behind it that hides whatever is under the canvas (the wall's own
      // characters are drawn on that strip below)
      const rt = raining ? (now - st.start) / 1000 : 0;
      if (raining) {
        if (!st.done && rt >= rainEnd) {
          st.done = true;
          doneCallback.current?.();
        }
        ctx.fillStyle = "#000";
        for (let i = 0; i < cols; i++) {
          colFront[i] = (rt - rDelay[i]) * rSpeed[i];
          colWipe[i] = colFront[i] < 0 ? 0 : Math.min(rows, Math.floor(colFront[i]) + 1);
          if (colWipe[i] > 0) ctx.fillRect(Math.floor(i * cw * dpr), 0, Math.ceil(cw * dpr) + 1, colWipe[i] * h);
        }
      }
      const waveIn = raining ? smooth(0, RAIN_WAVES_IN_S, t) : 1;

      for (let j = 0; j < rows; j++) {
        const y = (j + 0.5) * ch;
        const rowAng = t * 0.4 + (thin ? 0 : 2.4 * Math.sin(j * 0.09 - t * 0.15)); // the shimmer's angle, the same for the whole row
        const rowSin = Math.sin(rowAng);
        const rowCos = Math.cos(rowAng);
        for (let i = 0; i < cols; i++) {
          if (raining && j >= colWipe[i]) continue; // the rain has not reached this cell yet: the picture under the canvas shows
          const c = j * cols + i;
          const x = (i + 0.5) * cw;
          const d = cellD[c];
          const ang = cellAng[c];
          // 0 until the first wave reaches this cell, then it fades in behind the wave (with the rain, the wall is already there)
          const shown = still || raining ? 1 : smooth(d - 40, d + 220, reveal) * (wavesBegan ? 1 : 0);

          // every character changes on its own: its own pace, its own moment, and a small flash when it does
          const step = clock * cellPace[c] + cellOff[c];
          const whole = Math.floor(step);
          if (whole !== cellStep[c]) {
            cellStep[c] = whole;
            cellGlyph[c] = Math.floor(hash(i + whole * 7.13, j + 1.7) * glyphs.length); // only worked out when it actually changes
          }
          const glyph = cellGlyph[c];
          const frac = step - whole;
          const flash = still || frac > 0.5 ? 0 : Math.exp(-frac * 7) * 0.22; // gone (under 1%) well before the half

          let v = 0;
          if (shown > 0) {
            const shimmer = 0.6 + 0.8 * (0.5 + 0.5 * (cellShS[c] * rowCos + cellShC[c] * rowSin));
            v = base * cellFade[c] * shimmer * shown + flash * shown * (0.4 + base);
            if (!still) {
              // Waves going out of the origin; the fronts wobble (the radius is bent by the angle and the time). The full version has
              // a second, finer set sliding over the first and some directions livelier than others; the light version has one set.
              const swing = cellS3[c] * cW + cellC3[c] * sW; // sin(3 x angle + t x 0.3)
              const wob = thin
                ? wobT * swing
                : wobT * swing + k * (14 * Math.sin(ang * 7 - t * 0.22) + 8 * Math.sin(d * 0.012 - t * 0.4));
              const dw = d + wob;
              const slow = POW24[Math.round((0.5 + 0.5 * Math.cos(2 * Math.PI * ((dw - t * speed) / spacing))) * 255)];
              let waves = 0.85 * slow;
              let fan = 0.85;
              if (!thin) {
                const fast = 0.5 + 0.5 * Math.cos(2 * Math.PI * ((dw - t * 85 * k) / (200 * k)));
                waves += 0.4 * fast * fast * fast;
                fan = 0.75 + 0.25 * Math.sin(ang * 2 + t * 0.18); // some directions are livelier than others
              }
              v += waves * cellDecay[c] * fan * shown * waveIn;
              if (!raining) {
                // the front of the first wave glows
                const front = (d - reveal) / 70;
                v += Math.exp(-front * front) * 0.7;
              }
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
          // a drop passing through: its head and the bright part of its trail are drawn instead of the wall's character
          let drop = -1;
          let dropGlyph = 0;
          if (raining && !st.done) {
            const age = Math.floor(colFront[i]) - j;
            const len = rTrail[i];
            if (age >= 0 && age <= len) {
              const flicker = Math.floor(rt * (age === 0 ? 24 : rRate[i] * (0.6 + hash(i, j))));
              dropGlyph = Math.floor(hash(i + flicker * 7.13, j + 1.7) * glyphs.length);
              if (age === 0) drop = RAIN_LEVELS;
              else {
                const fade = Math.pow(1 - age / len, 1.5) * (0.75 + 0.25 * hash(i * 3.1, j + flicker));
                drop = Math.round(fade * (RAIN_LEVELS - 1));
              }
            }
          }
          if (drop >= 2) {
            ctx.drawImage(atlas, dropGlyph * w, (LEVELS * 2 + drop) * h, w, h, dx, dy, w, h);
          } else if (v >= 0.015) {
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
  }, [chars, cell, dark, light, hot, base, origin, animate, interactive, lite, fps, rainReady]);

  return <canvas ref={ref} aria-hidden className={className} />;
}
