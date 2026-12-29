"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { IntroCanvas } from "./components/intro/IntroCanvas";
import { Showcase } from "./components/showcase/Showcase";

// ?showcase in the address skips the intro, to work on the next screen
const noSubscribe = () => () => {};
const skipIntro = () => new URLSearchParams(window.location.search).has("showcase");

const OVERLAP_MS = 1000; // the intro stays under the next screen this long after it starts playing (a skip fades it in over the intro)

type Stage = "intro" | "rain" | "play";

/**
 * Two screens stacked: the intro (the black hole) underneath, the next screen (the wall of characters, the sculpture...) on top.
 * After the click the next screen is transparent and its wall falls in as matrix rain, wiping the black hole column by column,
 * so when the last drop has gone the wall is already in place and running: nothing is loaded or swapped after the rain, the
 * rest of the screen just starts playing.
 */
export function LandingPage() {
  const [stage, setStage] = useState<Stage>("intro");
  const [origin, setOrigin] = useState<readonly [number, number]>([0.5, 0.5]);
  const [gone, setGone] = useState(false);
  const forced = useSyncExternalStore(noSubscribe, skipIntro, () => false);
  const onMatrixStart = useCallback((from: readonly [number, number]) => {
    setOrigin(from);
    setStage((s) => (s === "intro" ? "rain" : s));
  }, []);
  const onPlay = useCallback(() => setStage("play"), []);

  // The next screen is mounted early, invisible and still, once the black hole is up and the browser is idle: its heavy work (the
  // head's dots, the icons' places, the glyph atlas) is then done before the click, which only has to start the rain.
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    if (forced) return;
    let idle = 0;
    const id = setTimeout(() => {
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(() => setWarm(true), { timeout: 2500 });
      else setWarm(true);
    }, 2500);
    return () => {
      clearTimeout(id);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, [forced]);

  const playing = forced || stage === "play";
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setGone(true), OVERLAP_MS);
    return () => clearTimeout(id);
  }, [playing]);

  return (
    <main className="relative min-h-svh">
      {!forced && !gone && (
        <div className="absolute inset-0 z-0">
          <IntroCanvas onMatrixStart={onMatrixStart} onRevealed={onPlay} />
        </div>
      )}
      {(forced || warm || stage !== "intro") && <Showcase stage={playing ? "play" : stage === "intro" ? "wait" : "rain"} rainOrigin={origin} onRainDone={onPlay} />}
    </main>
  );
}
