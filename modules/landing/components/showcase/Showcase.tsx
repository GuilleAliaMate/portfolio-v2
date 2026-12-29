"use client";
import Image from "next/image";
import { CharField } from "@/components/ascii/CharField";
import { DotImage } from "@/components/ascii/DotImage";
import { CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { COMPACT_LABELS, SCULPTURE, SHOWCASE_ICONS, SHOWCASE_LABELS } from "../../constants/showcase";
import { WALL_CELL_PHONE as CELL_PHONE, WALL_CELL_WIDE as CELL_WIDE } from "../../constants/wall"; // the same grid as the matrix rain before it
import { useIconSwirl } from "../../hooks/useIconSwirl";
import { Letters } from "../intro/IntroHeadline";
import { Marquee } from "./Marquee";

// the waves come out of the sculpture's face, which is at the bottom middle, once the head has appeared
const WAVE_ORIGIN = [0.5, 0.8] as const;
const sizes = SHOWCASE_ICONS.map((i) => i.size);

/** The screen after the explosion: the four sections as big words, dotted tech icons circling them, a sculpture and a marquee. */
type Props = {
  /** "wait": mounted and drawn but invisible and still, so the heavy work (the head's dots, the icons' places, the glyph atlas) is done before it is needed.
   * "rain": the wall builds itself as matrix rain over the previous screen and nothing else plays yet. "play": the normal entrance. */
  stage?: "wait" | "rain" | "play";
  /** where the rain spreads out from, as a fraction of the width and of the height */
  rainOrigin?: readonly [number, number];
  /** called when the rain is over and the wall is complete */
  onRainDone?: () => void;
};

export function Showcase({ stage = "play", rainOrigin, onRainDone }: Props) {
  const [rain, setRain] = useState<readonly [number, number] | undefined>(); // the wall rains from the moment the stage says so, and keeps its rain state after
  if (stage === "rain" && !rain) setRain(rainOrigin ?? [0.5, 0.5]);
  const fade = stage === "play" && !rain; // after the rain there is nothing to fade in from: the wall is already on screen
  const paused = stage !== "play";
  const reduced = useReducedMotion();
  const section = useRef<HTMLElement>(null);
  const icons = useRef<(HTMLElement | null)[]>([]);
  const phone = useMediaQuery("(max-width: 767px)");
  const labels = phone ? COMPACT_LABELS : SHOWCASE_LABELS;
  useIconSwirl(section, icons, sizes, !reduced, phone);

  // The head comes first. Everything else waits (the words and icons are held at their first frame, the wall and the marquee stay
  // hidden) until the head's picture is drawn and its entrance has mostly played. While `paused` (the matrix rain is still covering
  // this screen) the head's picture is already loaded and drawn, but nothing plays: it all starts the moment the rain is gone.
  const [headReady, setHeadReady] = useState(false);
  const [restOn, setRestOn] = useState(false);
  const onHeadDrawn = useCallback(() => setHeadReady(true), []);
  useEffect(() => {
    if (!headReady || paused) return;
    const id = setTimeout(() => setRestOn(true), 1500);
    return () => clearTimeout(id);
  }, [headReady, paused]);

  return (
    <section
      ref={section}
      data-stage={restOn ? "rest" : "head"}
      className={`${fade ? "sh-fade" : ""} ${paused ? "" : "bg-black"} ${stage === "wait" ? "invisible" : ""} relative z-10 h-svh w-full touch-none overflow-hidden`}
    >
      {/* a wall of characters behind everything: dark until the head has appeared (startDelay waits for that), then waves roll out of the head; it also lights up under the pointer and rings out from clicks. On a phone the waves and the changing characters still run, but in a lighter form and without the pointer part. */}
      <CharField cell={phone ? CELL_PHONE : CELL_WIDE} origin={WAVE_ORIGIN} startDelay={restOn ? 0.2 : 9999} rain={rain} rainReady onRainDone={onRainDone} animate={!reduced} interactive={!phone} lite={phone} fps={phone ? 30 : 0} className="pointer-events-none absolute inset-0 z-0 size-full" />

      {/* in front of the icons and the marquee: both pass behind it, so its dark parts hide them */}
      <div className="sh-lean pointer-events-none absolute bottom-[calc(32svh-30px-min(50svh,90vw))] left-1/2 z-20 h-[min(50svh,90vw)] md:bottom-[calc(42svh-min(73svh,126vw))] md:h-[min(73svh,126vw)]">
        <div className="sh-head h-full" style={{ aspectRatio: `${SCULPTURE.width} / ${SCULPTURE.height}`, animationPlayState: headReady && !paused ? "running" : "paused" }}>
          <DotImage src={SCULPTURE.src} pitch={phone ? 2 : 3} gamma={0.7} onDrawn={onHeadDrawn} className="size-full select-none" />
        </div>
      </div>

      {SHOWCASE_ICONS.map((icon, i) => (
        <div
          key={icon.name}
          ref={(el) => {
            icons.current[i] = el;
          }}
          aria-hidden
          className="stage-rest pointer-events-none absolute left-0 top-0 z-[5] will-change-transform"
        >
          <Image
            src={icon.src}
            width={256}
            height={256}
            alt=""
            unoptimized
            loading="eager"
            draggable={false}
            className="sh-pop size-full select-none"
            style={{ "--d": `${500 + i * 70}ms` } as CSSProperties}
          />
        </div>
      ))}

      <nav aria-label="Sections" className="stage-rest">
        {labels.map(({ label, href, x, y }, n) => (
          <div key={label} className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
            <a
              data-obstacle
              href={href}
              aria-label={label}
              className="sh-bob block whitespace-nowrap font-[family-name:var(--font-instrument)] text-[clamp(3.1rem,17vw,4.6rem)] leading-[1.05] font-normal text-[#ff4000] max-md:px-3 max-md:py-1 max-md:active:scale-95 max-md:active:text-white md:text-[clamp(2.5rem,8.2vw,7.4rem)] transition-colors duration-300 hover:text-white focus-visible:text-white focus-visible:outline-none"
              style={{ "--bob": `${6 + n * 1.5}s`, "--bob-delay": `${-n * 1.7}s` } as CSSProperties}
            >
              <Letters text={label} start={300 + n * 160} step={60} className="bl-in" />
            </a>
          </div>
        ))}
      </nav>

      <Marquee />
    </section>
  );
}
