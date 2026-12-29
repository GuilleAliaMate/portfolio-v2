"use client";
import { useCallback, useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { IntroPhase } from "../types/introTypes";

/**
 * The black hole waits until the visitor clicks it (or skips). After the click the next screen covers it with matrix rain (see
 * LandingPage), so the intro only has to know that it was clicked.
 */
export function useIntroSequence() {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<IntroPhase>("idle");

  const start = useCallback(() => setPhase((p) => (p === "idle" ? "matrix" : p)), []);
  const skip = useCallback(() => setPhase("revealed"), []);

  useEffect(() => {
    if (reduced) setPhase("revealed");
  }, [reduced]);

  return { phase, start, skip, reduced };
}
