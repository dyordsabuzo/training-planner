import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type TourStep = {
  // Matches a `data-tour` attribute on the element to highlight.
  target: string;
  title: string;
  body: string;
};

type Props = {
  steps: TourStep[];
  onClose: () => void;
};

// Gap around the highlighted element, and between it and the tip card.
const PAD = 6;
const GAP = 12;
const CARD_WIDTH = 320;

// First rendered, visible element for a step (hidden copies, e.g. a
// phone-only button on desktop, have an empty box).
const findTarget = (target: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)).find((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }) ?? null;

// Step-by-step walkthrough: dims the page, spotlights one element at a time
// and shows a tip card beside it with Back / Next / Skip. Steps whose element
// isn't on the page (a feature that's off) are left out. Escape skips, the
// arrow keys move between steps.
export const SpotlightTour = ({ steps, onClose }: Props) => {
  // Worked out once after mounting (the page is on screen by then), so the
  // step count stays put while touring. Null until then.
  const [available, setAvailable] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const step = available?.[index];
  const last = !!available && index === available.length - 1;

  const measure = useCallback(() => {
    const el = step && findTarget(step.target);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step]);

  // Brings the step's element into view, then measures it before paint.
  useLayoutEffect(() => {
    const el = step && findTarget(step.target);
    el?.scrollIntoView?.({ block: "center", inline: "nearest" });
    measure();
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure]);

  // Nothing on the page to show: close straight away rather than stay open
  // invisibly.
  useLayoutEffect(() => {
    const found = steps.filter((s) => findTarget(s.target));
    if (found.length === 0) onClose();
    setAvailable(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    nextRef.current?.focus();
  }, [index, available]);

  const next = useCallback(() => (last ? onClose() : setIndex((i) => i + 1)), [last, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [next, back, onClose]);

  if (!step) return null;

  // Card goes below the element when it fits, otherwise above; clamped to
  // the screen either way.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardWidth = Math.min(CARD_WIDTH, vw - 2 * GAP);
  const spot = rect && {
    top: rect.top - PAD,
    left: rect.left - PAD,
    width: rect.width + 2 * PAD,
    height: rect.height + 2 * PAD,
  };
  const below = !spot || spot.top + spot.height + GAP + 180 <= vh || spot.top < vh / 2;
  const cardLeft = spot
    ? Math.min(Math.max(GAP, spot.left + spot.width / 2 - cardWidth / 2), vw - cardWidth - GAP)
    : (vw - cardWidth) / 2;
  const cardStyle = spot
    ? below
      ? { top: Math.min(spot.top + spot.height + GAP, vh - 180), left: cardLeft }
      : { bottom: Math.max(vh - spot.top + GAP, GAP), left: cardLeft }
    : { top: vh / 3, left: cardLeft };

  return createPortal(
    <div className="fixed inset-0 z-[100002]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* Dims everything but the spotlight; also swallows taps on the page. */}
      {spot ? (
        <div
          aria-hidden="true"
          className="fixed rounded-2xl ring-2 ring-white motion-safe:transition-all motion-safe:duration-300"
          style={{ ...spot, boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.6)" }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-black/60" />
      )}

      <div
        className="fixed flex flex-col gap-2 rounded-2xl bg-white dark:bg-surface-dark p-4 shadow-2xl
          text-text-light dark:text-text-dark"
        style={{ ...cardStyle, width: cardWidth }}
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-text-muted-light dark:text-text-muted-dark">
          {index + 1} of {available!.length}
        </span>
        <h2 id="tour-title" className="text-lg font-bold leading-tight">
          {step.title}
        </h2>
        <p className="text-sm leading-snug">{step.body}</p>
        <div className="mt-2 flex items-center gap-2">
          {!last && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-3 rounded-full text-sm font-semibold text-text-muted-light dark:text-text-muted-dark
                hover:bg-gray-100 dark:hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Skip tour
            </button>
          )}
          <span className="grow" />
          {index > 0 && (
            <button
              type="button"
              onClick={back}
              className="min-h-11 px-4 rounded-full text-sm font-semibold border border-gray-300 dark:border-gray-600
                hover:bg-gray-100 dark:hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Back
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            onClick={next}
            className="min-h-11 px-5 rounded-full text-sm font-bold text-white bg-primary hover:bg-primary-500
              dark:bg-primary-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {last ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
