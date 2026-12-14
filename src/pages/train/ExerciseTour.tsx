import { useEffect } from "react";
import { SpotlightTour, TourStep } from "../../components/others/SpotlightTour";

// Remembered per device once the tour is finished or skipped.
export const EXERCISE_TOUR_KEY = "tp.exerciseTourSeen.v1";

const hasSeenTour = () => {
  try {
    return localStorage.getItem(EXERCISE_TOUR_KEY) === "1";
  } catch {
    return true;
  }
};

const markTourSeen = () => {
  try {
    localStorage.setItem(EXERCISE_TOUR_KEY, "1");
  } catch {
    // Storage blocked (private mode): it'll just offer itself again.
  }
};

// Delay before opening on its own, so the exercise has finished sliding in.
const AUTO_START_MS = 500;

type Context = {
  unitKind?: string;
  timed: boolean;
  locked: boolean;
  limitedRun: boolean;
  exerciseCount: number;
  hasAlternatives: boolean;
};

// Tips per part of the exercise page (each `target` is a data-tour attribute).
// Parts that aren't shown for this exercise are skipped by SpotlightTour.
export const exerciseTourSteps = ({
  unitKind,
  timed,
  locked,
  limitedRun,
  exerciseCount,
  hasAlternatives,
}: Context): TourStep[] => [
  {
    target: "progress",
    title: "Where you are",
    body: `The ${unitKind === "group" ? "group" : "superset"} you're on, and how far through the session you are.`,
  },
  {
    target: "groups",
    title: "All groups",
    body: "See every group in this session: what's done and what's still to come.",
  },
  {
    target: "sets",
    title: "Sets",
    body: locked
      ? "The bars show sets done and still to go."
      : "The bars show sets done and still to go. Tap the set number to change how many sets you'll do.",
  },
  {
    target: "exercise",
    title: "Your exercise",
    body: [
      "What to do now.",
      exerciseCount > 1 ? "Each set works through every exercise here before it counts." : "",
      hasAlternatives ? "Swipe or tap the arrows to see alternatives, then Select this exercise to swap." : "",
    ]
      .filter(Boolean)
      .join(" "),
  },
  {
    target: "video",
    title: "Watch how",
    body: "Plays a short demo in a small player, so your targets stay on screen.",
  },
  { target: "notes", title: "Notes", body: "Tips from your coach for this group." },
  {
    target: "sides",
    title: "Left and right",
    body: "Do the left side first, then the right. The set counts once both are done.",
  },
  {
    target: "targets",
    title: timed ? "Time" : "Weight and reps",
    body: timed
      ? locked
        ? "How long to work. It's fixed for this session."
        : "How long to work. Tap it to change the time before you start."
      : locked
        ? "What to lift and how many reps. They're fixed for this session."
        : "What to lift and how many reps. Tap a box to change it for this workout.",
  },
  {
    target: "action",
    title: timed ? "Start the timer" : "Finish the set",
    body: timed
      ? "Tap Start for a 5-second get-ready, then the timer runs. Tap the timer to pause, or cancel it to end the set early."
      : limitedRun
        ? "Tap Done when you've finished. Rest as long as you need, then continue."
        : "Tap Done when you've finished. A rest timer then starts on its own before the next set.",
  },
  {
    target: "skip",
    title: limitedRun ? "Stop" : "Skip or stop",
    body: limitedRun
      ? "Cancel session stops the workout."
      : "Skip this exercise or the whole group if you need to. Cancel session stops the workout.",
  },
  { target: "help", title: "Need a reminder?", body: "Tap ? anytime to see this tour again." },
];

type Props = {
  steps: TourStep[];
  open: boolean;
  // Nothing covers the exercise (prompts, rest), so it can start on its own.
  ready: boolean;
  onOpen: () => void;
  onClose: () => void;
};

// The exercise page walkthrough: opens by itself the first time on this
// device once the page is clear, and from the page's ? button.
export const ExerciseTour = ({ steps, open, ready, onOpen, onClose }: Props) => {
  useEffect(() => {
    if (!ready || open || hasSeenTour()) return;
    const timer = setTimeout(onOpen, AUTO_START_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, open]);

  if (!open) return null;
  return (
    <SpotlightTour
      steps={steps}
      onClose={() => {
        markTourSeen();
        onClose();
      }}
    />
  );
};
