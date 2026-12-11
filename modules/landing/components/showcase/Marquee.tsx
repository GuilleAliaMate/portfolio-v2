import { MARQUEE_TEXT } from "../../constants/showcase";

// two identical halves side by side; the strip slides left by exactly one half and starts over, so it never shows a seam
const half = MARQUEE_TEXT.repeat(2);

/** The strip of white text that runs across the screen, in front of the sculpture. */
export function Marquee() {
  return (
    <div
      data-floor
      aria-label={MARQUEE_TEXT.replaceAll("·", "-").trim()}
      className="stage-rest-hide pointer-events-none absolute inset-x-0 bottom-[-0.12em] z-[15] overflow-hidden whitespace-pre font-[family-name:var(--font-lusitana)] text-[clamp(6rem,40vw,14rem)] md:text-[clamp(4rem,14vw,16rem)] leading-none font-normal text-white"
    >
      <div aria-hidden className="sh-marquee flex w-max">
        <span>{half}</span>
        <span>{half}</span>
      </div>
    </div>
  );
}
