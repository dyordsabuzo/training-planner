
import { ConfirmDeleteButton } from "../../forms/ConfirmDeleteButton";
import React, { useCallback, useContext, useEffect, useReducer, useState } from "react";
import { useNavigate } from "react-router";
import {
  faCircleQuestion,
  faCircleXmark,
  faCompress,
  faForward,
  faForwardStep,
  faListCheck,
  faPen,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import SourceDataContext from "../../context/SourceDataContext";
import SessionContext from "../../context/SessionContext";
import WrapperPage from "../WrapperPage";
import { SummaryPage } from "../SummaryPage";
import { Loading } from "../helpers/Loading";
import { UnwrappedRestTimer } from "../timer/UnwrappedRestTimer";
import { SessionProgress } from "../others/SessionProgress";
import { ExerciseTour, exerciseTourSteps } from "./ExerciseTour";
import { ExerciseDetails } from "./ExerciseDetails";
import { TargetWeightPrompt, Targets } from "./TargetWeightPrompt";
import { WARMUP_PICK_COUNT, WarmupPickPrompt } from "./WarmupPickPrompt";
import { DecimalIncrementDecrement } from "../../components/others/DecimalIncrementDecrement";
import { useScrollToTopOnClose } from "../../common/useScrollToTopOnClose";
import { Modal } from "@dyordsabuzo/ui-components";
import { isWarmup, perSide, pickRandom, setsOrDefault, splitsSides, unitId } from "../resolveSessionSupersets";
import { FOCUS, SectionLabel } from "../others/AgendaRow";
import { MOBILE_BIG, OUTLINE_PILL, PRIMARY_PILL } from "../others/HeroTile";
import {
  holdAudio,
  isMobileViewport,
  lockPortraitOrientation,
  resetPageZoom,
  toStringArray,
  unlockPortraitOrientation,
} from "../../common/utils";

type State = {
  exerciseCounter: number;
  exerciseSet: number;
  supersetCounter: number;
  supersetRest: boolean;
  supersetComplete: boolean;
};

type Action =
  | { type: "reset" }
  | { type: "finish"; payload: { unitCount: number } }
  | { type: "skipNext" }
  | { type: "update"; payload: any }
  | { type: "continue"; payload?: any }
  | { type: "skipExercise"; payload: { exerciseLength: number; targetSet: number; position: number } };

// Skip exercise / Skip group / Cancel session share one row, so the pills
// split it evenly and shrink their text on small phones.
const ACTION_PILL = `flex-1 min-w-0 flex items-center justify-center gap-1.5 min-h-11 max-sm:min-h-14 px-2 rounded-full border
  text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${FOCUS}`;
const SKIP_PILL = `${ACTION_PILL} border-primary-200 dark:border-primary-700 text-primary
  hover:bg-primary-50 dark:hover:bg-primary-800/20`;
const DANGER_PILL = `${ACTION_PILL} border-danger-500/40 text-danger dark:text-danger-500
  hover:bg-danger-50 dark:hover:bg-danger-700/20`;

const SET_BADGE = `shrink-0 flex items-center gap-2 text-white text-lg font-semibold
  bg-primary dark:bg-primary-400 rounded-l-full py-2 pl-6 pr-5 min-h-14`;

// One bar per set: filled when done, tinted for the set in progress.
const SetBars = ({ total, done, resting }: { total: number; done: number; resting: boolean }) => (
  <div role="img" aria-label={`${done} of ${total} sets completed`} className="flex-1 min-w-0 flex items-center gap-1">
    {Array.from({ length: total }, (_, i) => (
      <span
        key={i}
        className={`h-2.5 flex-1 max-w-10 rounded-full transition-colors ${
          i < done
            ? "bg-primary dark:bg-primary-300"
            : i === done && !resting
              ? "bg-primary-200 dark:bg-primary-700"
              : "bg-gray-200 dark:bg-gray-700"
        }`}
      />
    ))}
  </div>
);

const pluralize = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

// Reps, distance and time targets default to 1 when nothing sensible is set.
const atLeastOne = (value: any) => (Number(value) >= 1 ? Number(value) : 1);

const initialState = {
  exerciseCounter: 0,
  exerciseSet: 0,
  supersetCounter: 0,
  supersetRest: false,
  supersetComplete: false,
};

const reducer = (state: State, action: Action) => {
  switch (action.type) {
    case "reset":
      return {
        ...initialState,
        supersetCounter: state.supersetCounter + 1,
      };
    // Passes over the next unit straight from the summary.
    case "skipNext":
      return { ...initialState, supersetCounter: state.supersetCounter + 2 };
    // Ends the run early: past the last unit, which shows the finish screen.
    case "finish":
      return { ...initialState, supersetCounter: action.payload.unitCount };
    case "update": {
      let { exerciseCounter: ecounter, exerciseSet: eset } = state;

      if (
        "supersetRest" in state &&
        ecounter % action.payload.exerciseLength === 0
      ) {
        eset++;
      }

      return {
        ...state,
        ...action.payload,
        exerciseSet: eset,
        supersetComplete: eset >= action.payload.targetSet,
      };
    }
    case "continue": {
      const exerciseCounter = state.exerciseCounter + 1;
      let { exerciseSet, supersetRest, supersetComplete } = state;

      if (exerciseCounter % action.payload.exerciseLength === 0) {
        supersetComplete = exerciseSet + 1 >= action.payload.targetSet;
        if (!supersetComplete) {
          supersetRest = true;
        }
      }

      return {
        ...state,
        ...action.payload,
        exerciseSet,
        exerciseCounter,
        supersetRest,
        supersetComplete,
      };
    }
    // The exercise at `position` was dropped from the unit, leaving
    // `exerciseLength` exercises. The next one slides into its slot, or, if
    // it was the last of the round, the set ends as it would on "continue".
    case "skipExercise": {
      const { exerciseLength: length, targetSet, position } = action.payload;
      if (position < length) {
        return { ...state, exerciseCounter: state.exerciseSet * length + position };
      }
      const complete = state.exerciseSet + 1 >= targetSet;
      return {
        ...state,
        exerciseCounter: (state.exerciseSet + 1) * length,
        supersetRest: !complete,
        supersetComplete: complete,
      };
    }
    default:
      return state;
  }
};

export const ExercisePage = () => {
  const sessionContext = useContext(SessionContext);
  // limitedRun (public plans): visitors time their own rest, and there's no
  // skipping or editing targets.
  const { sessionData, saveProgress, exitPath, limitedRun = false } = sessionContext as any;
  // Session set to "Lock targets" (and public runs): weight, sets and reps
  // are shown but can't be changed.
  const sourceData: any = useContext(SourceDataContext)?.sourceData;
  const sessionConfig = sourceData?.sessions?.[sessionData?.session];
  const targetsLocked = limitedRun || !!sessionConfig?.lockTargets;
  // Session's "Prompt for targets" (off by default): the targets popup before
  // each exercise of a group.
  const promptTargets = !targetsLocked && !!sessionConfig?.promptTargets;
  // Session's "Rest between groups"; public runs have no rest timers.
  const groupRest = limitedRun ? 0 : Number(sessionConfig?.groupRest) || 0;
  const navigate = useNavigate();

  const [exerciseState, dispatch] = useReducer(reducer, initialState);

  const [actualSupersetData, setActualSupersetData] = useState<any>({});
  const [supersetData, setSupersetData] = useState<any>({});
  const [exerciseData, setExerciseData] = useState<any>({});

  const [targetWeight, setTargetWeight] = useState<string>("0");
  // "<supersetCounter>-<exercise name>" keys already asked for a target weight.
  const [weightPrompted, setWeightPrompted] = useState<Set<string>>(new Set());

  const [showGroups, setShowGroups] = useState(false);
  // Walkthrough of this page: opens on its own the first time (ExerciseTour),
  // and from the ? button.
  const [showTour, setShowTour] = useState(false);
  const [showSkipExercise, setShowSkipExercise] = useState(false);
  const [showSetEditor, setShowSetEditor] = useState(false);
  // Stable so Modal doesn't refocus its first element on every edit.
  const closeSetEditor = useCallback(() => setShowSetEditor(false), []);
  useScrollToTopOnClose(showSetEditor);
  // Units skipped from here, shown as "Skipped" in the progress list.
  const [skippedUnits, setSkippedUnits] = useState<string[]>([]);
  // Warm-up units already offered the random pick.
  const [warmupDecided, setWarmupDecided] = useState<Set<string>>(new Set());
  // "Continue" chosen at the all-priority-done prompt; not asked again.
  const [priorityPromptDismissed, setPriorityPromptDismissed] = useState(false);

  const [targetRep, setTargetRep] = useState<string>("0");
  const [targetDistance, setTargetDistance] = useState<string>("0");
  const [targetTime, setTargetTime] = useState<string>("0");

  const completeExercise = () => {
    const targetSet = parseInt(supersetData.targetSet);
    const exerciseLength = supersetData.exercises.length;

    dispatch({
      type: "continue",
      payload: {
        targetSet,
        exerciseLength,
      },
    });
  };

  const handleCompleteExercise = () => {
    // TODO: Last set of the exercise is not saved!!!
    completeExercise();

    const exercise = exerciseData.exercise.name;
    const superset = unitId(supersetData);
    const actualSuperset = actualSupersetData?.[superset] || {};
    const actualExercise = actualSuperset[exercise] || {};

    const nextActual = {
      ...actualSupersetData,
      [superset]: {
        ...actualSuperset,
        [exercise]: {
          ...actualExercise,
          [exerciseState.exerciseSet + 1]: {
            // actualRep,
            // actualWeight,
            // actualTime
            targetRep,
            ...("targetDistance" in supersetData && { targetDistance }),
            targetWeight,
            ...(supersetData.type === "Time-based" && { targetTime }),
          },
        },
      },
    };
    setActualSupersetData(nextActual);
    // Saved per set so a run interrupted partway keeps what was logged.
    saveProgress?.(nextActual);
  };

  // Start at the top whenever the exercise view (re)appears, e.g. coming back
  // from a group summary or navigating here from another page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [exerciseState.supersetCounter, exerciseState.supersetComplete]);

  useScrollToTopOnClose(showGroups);

  // Keep audio running for the whole workout so timer cues play without a tap.
  useEffect(() => holdAudio(), []);

  useEffect(() => {
    if (isMobileViewport()) {
      lockPortraitOrientation();
      return () => unlockPortraitOrientation();
    }

    return () => {};
  }, []);

  useEffect(() => {
    if (supersetData && Object.keys(supersetData).length) {
      const exerciseLength = supersetData.exercises.length;
      const exercise =
        supersetData.exercises[exerciseState.exerciseCounter % exerciseLength];

      setExerciseData(exercise);
    }

    return () => {};
  }, [exerciseState.exerciseCounter, supersetData]);

  useEffect(() => {
    const superset: any = Object.values(sessionData.supersets)[
      exerciseState.supersetCounter
    ];

    if (superset) {
      superset.exercises = superset.exercises.filter((e: any) => e.exercise);
      // Unit target first, then the week/session target.
      setTargetRep(String(atLeastOne(superset.targetRep ?? sessionData.targetRep)));
      setTargetDistance(String(atLeastOne(superset.targetDistance)));
      setTargetTime(String(atLeastOne(superset.targetTime ?? sessionData.targetTime)));
      setSupersetData({ ...superset, targetSet: setsOrDefault(superset.targetSet) });
    }

    return () => {};
  }, [exerciseState.supersetCounter, sessionData]);

  // Weight is kept per exercise (see setExerciseWeight), so it follows the
  // exercise across sets instead of carrying over from the previous one.
  useEffect(() => {
    setTargetWeight(String(exerciseData.targetWeight ?? 0));
  }, [exerciseData]);

  const supersetLength = Object.keys(sessionData.supersets).length;
  if (supersetLength > 0 && exerciseState.supersetCounter >= supersetLength) {
    // Reached by skipping the last unit or completing the workout after the
    // priority groups; SummaryPage saves the finished run. Every unit counts
    // as done or skipped.
    return (
      <SummaryPage
        currentSuperset={supersetData}
        supersetIndex={supersetLength - 1}
        actualSupersetData={actualSupersetData}
        skippedIds={skippedUnits}
      />
    );
  }

  if (exerciseState.supersetComplete) {
    const units: any[] = Object.values(sessionData.supersets);
    const supersetIndex = units.findIndex(
      (unit: any) => unitId(unit) === unitId(supersetData)
    );
    const nextUnit = units[exerciseState.supersetCounter + 1];
    // All priority groups are behind us and optional ones remain.
    const lastPriority = units.map((unit) => !!unit.priority).lastIndexOf(true);
    const priorityDone =
      !priorityPromptDismissed &&
      lastPriority >= 0 &&
      exerciseState.supersetCounter >= lastPriority &&
      !!nextUnit;
    // An optional group comes next while priority ones remain after it.
    const canSkipNext = lastPriority >= 0 && !!nextUnit && !nextUnit.priority && !priorityDone;

    return (
      <SummaryPage
        currentSuperset={supersetData}
        nextSuperset={
          Object.values(sessionData.supersets)[
            exerciseState.supersetCounter + 1
          ] || null
        }
        supersetIndex={supersetIndex}
        nextPageHandler={() => {
          if (priorityDone) setPriorityPromptDismissed(true);
          dispatch({ type: "reset" });
        }}
        priorityDone={priorityDone}
        onSkipNext={
          canSkipNext
            ? () => {
                setSkippedUnits((prev) => [...prev, unitId(nextUnit)]);
                dispatch({ type: "skipNext" });
              }
            : undefined
        }
        onCompleteWorkout={() => {
          // Optional units not run show as skipped.
          const remaining = units.slice(exerciseState.supersetCounter + 1).map(unitId);
          setSkippedUnits((prev) => [...prev, ...remaining]);
          dispatch({ type: "finish", payload: { unitCount: units.length } });
        }}
        actualSupersetData={actualSupersetData}
        skippedIds={skippedUnits}
        restSeconds={groupRest}
      />
    );
  }

  if (Object.keys(supersetData).length === 0) {
    return <Loading />;
  }

  const allSupersets = Object.values(sessionData.supersets);
  const exerciseLength = supersetData.exercises.length;

  // How far through the whole session this is, as a percentage: units fully
  // finished, plus how far into the current unit's sets.
  const totalUnits = allSupersets.length;
  const unitsDone = exerciseState.supersetCounter;
  const unitTargetSets = parseInt(supersetData.targetSet) || 0;
  const unitFraction = unitTargetSets > 0 ? Math.min(1, exerciseState.exerciseSet / unitTargetSets) : 0;
  const overallPercent =
    totalUnits > 0 ? Math.round((Math.min(totalUnits, unitsDone + unitFraction) / totalUnits) * 100) : 0;

  const exerciseLabel =
    exerciseLength > 1
      ? `Exercise ${(exerciseState.exerciseCounter % exerciseLength) + 1} of ${exerciseLength}`
      : undefined;

  // Bilateral exercise: targets are shown per side (half the unit's combined
  // target); edits made per side are stored back as the combined target.
  const split = splitsSides(supersetData, exerciseData.exercise);
  const shown = (value: string) => (split ? String(perSide(value)) : value);
  const combined = (value: any) => (split ? Number(value) * 2 : value);

  // Swaps the exercise at the current slot for the chosen alternative. It
  // writes into supersetData.exercises (rather than just local component
  // state), so the substitution sticks for every remaining set of this
  // superset, not just the set in progress.
  const handleSelectAlternative = (altExercise: any) => {
    const index = exerciseState.exerciseCounter % exerciseLength;
    const newExercises = supersetData.exercises.map((item: any, i: number) =>
      i === index
        ? { exercise: altExercise, targetWeight: altExercise.targetWeight || 0 }
        : item
    );

    setSupersetData({
      ...supersetData,
      exercises: newExercises,
    });
  };

  // Writes into supersetData.exercises so the weight sticks for the
  // remaining sets of this exercise. `extra` merges other superset fields
  // (e.g. targetRep) in the same update so they don't overwrite each other.
  const setExerciseWeight = (weight: number, extra: object = {}) => {
    const index = exerciseState.exerciseCounter % exerciseLength;
    setSupersetData({
      ...supersetData,
      ...extra,
      exercises: supersetData.exercises.map((item: any, i: number) =>
        i === index ? { ...item, targetWeight: weight } : item
      ),
    });
    setTargetWeight(String(weight));
  };

  // Moves past the current exercise for this set only; nothing is logged.
  const skipExerciseSet = () => {
    setShowSkipExercise(false);
    completeExercise();
  };

  // Drops the current exercise from the rest of this unit's sets. Sets
  // already logged for it are kept.
  const skipExerciseForUnit = () => {
    setShowSkipExercise(false);
    const position = exerciseState.exerciseCounter % exerciseLength;
    const exercises = supersetData.exercises.filter((_: any, i: number) => i !== position);
    setSupersetData({ ...supersetData, exercises });
    dispatch({
      type: "skipExercise",
      payload: { exerciseLength: exercises.length, targetSet: parseInt(supersetData.targetSet), position },
    });
  };

  // Straight to the next unit (or the finish), keeping any sets logged here.
  const skipUnit = () => {
    setSkippedUnits((prev) => [...prev, unitId(supersetData)]);
    dispatch({ type: "reset" });
  };

  const weightPromptKey = `${exerciseState.supersetCounter}-${exerciseData.exercise?.name}`;
  const showWeightPrompt =
    promptTargets &&
    exerciseState.exerciseSet === 0 &&
    !exerciseState.supersetRest &&
    supersetData.type !== "Time-based" &&
    supersetData.measured !== false &&
    !isWarmup(supersetData.name) &&
    !!exerciseData.exercise?.name &&
    !weightPrompted.has(weightPromptKey);

  const showWarmupPick =
    isWarmup(supersetData.name) &&
    exerciseLength > WARMUP_PICK_COUNT &&
    exerciseState.exerciseSet === 0 &&
    exerciseState.exerciseCounter === 0 &&
    !exerciseState.supersetRest &&
    !warmupDecided.has(unitId(supersetData));

  const markWarmupDecided = () =>
    setWarmupDecided((prev) => new Set(prev).add(unitId(supersetData)));

  const markWeightPrompted = () =>
    setWeightPrompted((prev) => new Set(prev).add(weightPromptKey));

  const toggleRest = (supersetRest: boolean) => {
    const targetSet = parseInt(supersetData.targetSet);
    const exerciseLength = supersetData.exercises.length;

    dispatch({
      type: "update",
      payload: { supersetRest, targetSet, exerciseLength },
    });
  };

  // exerciseSet only moves on when the rest ends, so the set just done is +1.
  const completedLabel = `Completed ${pluralize(exerciseState.exerciseSet + 1, "set")} of ${parseInt(supersetData.targetSet)}`;

  const setCount = (
    <>
      <span>Set</span>
      <span className="relative h-9 w-9 overflow-hidden">
        <span
          key={exerciseState.exerciseSet}
          className="absolute inset-0 flex items-center justify-center text-3xl font-bold
            leading-none animate-roll-down"
        >
          {exerciseState.exerciseSet + 1}
        </span>
      </span>
      <span>of {parseInt(supersetData.targetSet)}</span>
    </>
  );

  return (
    <WrapperPage
      className="max-w-[26rem] sm:max-w-2xl lg:max-w-6xl"
      outerClassName="pb-2 sm:pb-8 px-2"
    >
      <ExerciseTour
        open={showTour}
        ready={
          !showWeightPrompt &&
          !showWarmupPick &&
          !exerciseState.supersetRest &&
          !!exerciseData.exercise?.name
        }
        onOpen={() => setShowTour(true)}
        onClose={() => setShowTour(false)}
        steps={exerciseTourSteps({
          unitKind: supersetData.kind,
          timed: supersetData.type === "Time-based",
          locked: targetsLocked,
          limitedRun,
          exerciseCount: exerciseLength,
          hasAlternatives: toStringArray(exerciseData.exercise?.alternatives).length > 0,
        })}
      />
      <button
        type="button"
        onClick={resetPageZoom}
        aria-label="Fit page to screen"
        title="Fit page to screen"
        className="lg:hidden fixed top-4 left-4 z-30 w-11 h-11 flex items-center justify-center
          rounded-full bg-primary dark:bg-primary-400 text-white shadow-lg
          active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <FontAwesomeIcon icon={faCompress} />
      </button>
      <Modal
        title="Session progress"
        titleClassName="text-2xl font-bold"
        isOpen={showGroups}
        onClose={() => setShowGroups(false)}
      >
        <SessionProgress
          supersets={allSupersets}
          doneUpToIndex={exerciseState.supersetCounter - 1}
          activeIndex={exerciseState.supersetCounter}
          skippedIds={skippedUnits}
        />
      </Modal>
      <Modal
        title={`Skip ${exerciseData.exercise?.name ?? "exercise"}`}
        isOpen={showSkipExercise}
        onClose={() => setShowSkipExercise(false)}
      >
        <div className="flex flex-col gap-2">
          <button type="button" className={`${PRIMARY_PILL} ${MOBILE_BIG}`} onClick={skipExerciseSet}>
            Just this set
          </button>
          {exerciseLength > 1 && (
            <button type="button" className={`${OUTLINE_PILL} min-h-12 text-base ${MOBILE_BIG}`} onClick={skipExerciseForUnit}>
              For the rest of this group
            </button>
          )}
        </div>
      </Modal>
      <Modal
        title="Adjust sets"
        titleClassName="text-2xl font-bold"
        isOpen={showSetEditor}
        onClose={closeSetEditor}
      >
        <div className="flex flex-col gap-4">
          {/* Applies to the rest of this unit; can't drop below the set in progress. */}
          <DecimalIncrementDecrement
            label="Sets"
            unit="sets"
            step={1}
            min={exerciseState.exerciseSet + 1}
            large
            fullWidth
            value={parseInt(supersetData.targetSet) || 1}
            updateValue={(v: number) => setSupersetData({ ...supersetData, targetSet: v })}
          />
          <button type="button" className={`${PRIMARY_PILL} ${MOBILE_BIG} w-full`} onClick={closeSetEditor}>
            Done
          </button>
        </div>
      </Modal>
      <WarmupPickPrompt
        isOpen={showWarmupPick}
        exercises={supersetData.exercises}
        onPick={(exercises) => {
          // Run-only: the session keeps its full warm-up list.
          setSupersetData({ ...supersetData, exercises });
          markWarmupDecided();
        }}
        onFull={markWarmupDecided}
      />
      <TargetWeightPrompt
        isOpen={showWeightPrompt}
        exerciseName={exerciseData.exercise?.name || ""}
        targetWeight={targetWeight}
        targetRep={shown(targetRep)}
        targetDistance={"targetDistance" in supersetData ? shown(targetDistance) : undefined}
        targetSet={supersetData.targetSet}
        onConfirm={({ targetWeight: weight, ...perSideTargets }: Targets) => {
          const rest = {
            ...perSideTargets,
            ...(perSideTargets.targetRep !== undefined && { targetRep: combined(perSideTargets.targetRep) }),
            ...(perSideTargets.targetDistance !== undefined && {
              targetDistance: combined(perSideTargets.targetDistance),
            }),
          };
          setExerciseWeight(weight, rest);
          if (rest.targetRep !== undefined) {
            setTargetRep(String(rest.targetRep));
          } else if (rest.targetDistance !== undefined) {
            setTargetDistance(String(rest.targetDistance));
          }
          markWeightPrompted();
        }}
        onClose={markWeightPrompted}
      />
      <div className="lg:flex lg:gap-6 lg:items-start">
        <div className="flex-1 flex flex-col gap-2">
          <div
            className="min-h-[calc(100dvh-6rem)] sm:min-h-[32rem] lg:min-h-[36rem]
              flex flex-col
              gap-4 shadow-lg shadow-primary/30
              rounded-2xl mx-2 mt-8 lg:mx-0
              bg-gradient-to-br from-primary to-primary-400
              relative"
          >
            <div data-tour="progress" className="flex flex-col gap-[0.2px] pt-6 pl-4 pr-4">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0 flex flex-col gap-[0.2px]">
                  <span className="text-white/70 text-xs font-bold uppercase tracking-wider">
                    {[sessionData.session, sessionData.week]
                      .filter((s: string) => typeof s === "string" && s.trim() !== "")
                      .join(" · ")}
                  </span>
                  <span className="text-white text-xl sm:text-2xl font-bold uppercase line-clamp-2 break-words" title={supersetData.name}>
                    {supersetData.name}
                  </span>

                  {typeof sessionData.annotation === "string" &&
                    sessionData.annotation.trim() !== "" && (
                      <span className="text-white/80 text-sm">
                        {sessionData.annotation}
                      </span>
                    )}
                </div>
                <button
                  type="button"
                  data-tour="help"
                  onClick={() => setShowTour(true)}
                  aria-label="How this page works"
                  title="How this page works"
                  className="shrink-0 min-h-11 min-w-11 flex items-center justify-center rounded-full
                    text-white text-lg hover:bg-white/15
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <FontAwesomeIcon icon={faCircleQuestion} />
                </button>
                {/* Large screens already show the group list in the sidebar. */}
                <button
                  type="button"
                  data-tour="groups"
                  onClick={() => setShowGroups(true)}
                  aria-label="View groups"
                  title="View groups"
                  className="lg:hidden shrink-0 min-h-11 min-w-11 flex items-center justify-center rounded-full
                    text-white text-lg hover:bg-white/15
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <FontAwesomeIcon icon={faListCheck} />
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <div
                  role="progressbar"
                  aria-label="Session progress"
                  aria-valuenow={overallPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="flex-1 h-1.5 rounded-full bg-white/25 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-white transition-all duration-300"
                    style={{ width: `${overallPercent}%` }}
                  />
                </div>
                <span className="text-white/80 text-xs font-semibold shrink-0">
                  {unitsDone + 1} of {totalUnits} · {overallPercent}%
                </span>
              </div>
            </div>
            <div className="w-full flex-1 flex flex-col rounded-tl-3xl rounded-b-2xl bg-white dark:bg-surface-dark">
              <div data-tour="sets" className="mt-3 flex items-center gap-3 pl-4">
              <SetBars
                total={parseInt(supersetData.targetSet) || 0}
                // A set counts as done as soon as its rest starts.
                done={exerciseState.exerciseSet + (exerciseState.supersetRest ? 1 : 0)}
                resting={exerciseState.supersetRest}
              />
              {targetsLocked ? (
                <div className={`${SET_BADGE} justify-center`} aria-live="polite">
                  {setCount}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSetEditor(true)}
                  aria-label={`Set ${exerciseState.exerciseSet + 1} of ${parseInt(supersetData.targetSet)}. Tap to adjust sets`}
                  className={`${SET_BADGE} hover:bg-primary-500 active:scale-95 transition-transform
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
                  aria-live="polite"
                >
                  {setCount}
                  <FontAwesomeIcon icon={faPen} className="text-sm text-white/70" aria-hidden="true" />
                </button>
              )}
              </div>
              {exerciseState.supersetRest && limitedRun && (
                <div className="flex-1 flex flex-col justify-between gap-6 pt-8">
                  <div className="flex flex-col items-center gap-2 px-6 text-center text-text-light dark:text-text-dark">
                    <span className="text-xs font-semibold uppercase tracking-wide text-text-muted-light dark:text-text-muted-dark">
                      {completedLabel}
                    </span>
                    <h2 className="text-4xl font-bold uppercase">Rest</h2>
                    <p className="text-base">Time your own rest before the next set. Continue when you're ready.</p>
                  </div>
                  <button
                    type="button"
                    className={`${PRIMARY_PILL} min-h-14 mx-4 mb-2 sm:mx-6 text-xl uppercase`}
                    onClick={() => toggleRest(false)}
                  >
                    Continue
                  </button>
                </div>
              )}
              {exerciseState.supersetRest && !limitedRun && (
                <div className="flex-1 flex flex-col animate-slide-up">
                  <UnwrappedRestTimer
                    length={parseInt(supersetData.rest) || 120}
                    stateLabel={completedLabel}
                    toggleRest={toggleRest}
                  />
                </div>
              )}
              {!exerciseState.supersetRest && (
                <ExerciseDetails
                  name={exerciseData.exercise?.name}
                  type={supersetData.type}
                  targetWeight={targetWeight}
                  targetRep={shown(targetRep)}
                  targetDistance={"targetDistance" in supersetData ? shown(targetDistance) : undefined}
                  measured={supersetData.measured !== false}
                  readOnly={targetsLocked}
                  autoPlayVideo={!!sessionConfig?.autoPlayVideo}
                  canAnnounce={!showWeightPrompt}
                  // The counter only resets when a new unit starts.
                  isUnitStart={exerciseState.exerciseCounter === 0}
                  leftRight={!!supersetData.leftRight || split}
                  splitSides={split}
                  sideRest={supersetData.sideRest}
                  tempo={supersetData.tempo}
                  notes={supersetData.notes}
                  targetTime={shown(targetTime)}
                  exerciseLabel={exerciseLabel}
                  // The length changes when an exercise is skipped for the
                  // unit, so the next exercise starts fresh even in the same slot.
                  transitionKey={`${exerciseState.supersetCounter}-${exerciseState.exerciseCounter}-${exerciseLength}`}
                  videoLink={exerciseData.exercise?.videoLink}
                  alternatives={exerciseData.exercise?.alternatives}
                  onSelectAlternative={handleSelectAlternative}
                  completeExercise={handleCompleteExercise}
                  updateSupersetData={(perSideData: any) => {
                    if ("targetWeight" in perSideData) {
                      setExerciseWeight(perSideData.targetWeight);
                      return;
                    }
                    const data = Object.fromEntries(
                      Object.entries(perSideData).map(([k, v]) =>
                        ["targetRep", "targetDistance", "targetTime"].includes(k) ? [k, combined(v)] : [k, v]
                      )
                    );
                    setSupersetData({
                      ...supersetData,
                      ...data,
                    });
                    if ("targetRep" in data) {
                      setTargetRep(String(data.targetRep));
                    } else if ("targetDistance" in data) {
                      setTargetDistance(String(data.targetDistance));
                    } else if ("targetTime" in data) {
                      setTargetTime(String(data.targetTime));
                    }
                  }}
                />
              )}
            </div>
          </div>
          <div data-tour="skip" className="flex items-center gap-2 mx-2 lg:mx-0">
            {!exerciseState.supersetRest && !limitedRun && (
              <button type="button" className={SKIP_PILL} onClick={() => setShowSkipExercise(true)}>
                <FontAwesomeIcon icon={faForward} />
                Skip exercise
              </button>
            )}
            {!limitedRun && (
              <ConfirmDeleteButton
                label="Skip group"
                icon={faForwardStep}
                triggerClassName={SKIP_PILL}
                useModal
                scrollToTopOnClose
                impactMessage="Move on to the next group? Sets you've already logged in this one are kept."
                onDelete={skipUnit}
              />
            )}
            <ConfirmDeleteButton
              label="Cancel session"
              icon={faCircleXmark}
              triggerClassName={DANGER_PILL}
              useModal
              scrollToTopOnClose
              onDelete={() => {
                sessionContext.wrapSession();
                navigate(exitPath);
              }}
            />
          </div>
        </div>

        <aside
          data-tour="groups"
          className="hidden lg:flex lg:flex-col lg:w-80 shrink-0 mt-8
            border border-gray-200 dark:border-gray-700 rounded-2xl p-4
            bg-white dark:bg-surface-dark shadow-sm text-text-light dark:text-text-dark"
        >
          <SectionLabel>Session progress</SectionLabel>
          <SessionProgress
            supersets={allSupersets}
            doneUpToIndex={exerciseState.supersetCounter - 1}
            activeIndex={exerciseState.supersetCounter}
            skippedIds={skippedUnits}
          />
        </aside>
      </div>
    </WrapperPage>
  );
};
