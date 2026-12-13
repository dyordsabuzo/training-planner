
import React, { useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import SessionContext from "../context/SessionContext";
import WrapperPage from "./WrapperPage";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faCircleCheck, faCircleXmark, faFlagCheckered, faForward } from "@fortawesome/free-solid-svg-icons";
import { Celebration } from "./others/Celebration";
import { SessionProgress } from "./others/SessionProgress";
import { SectionLabel } from "./others/AgendaRow";
import { HeroTile, MOBILE_BIG, OUTLINE_PILL, PRIMARY_PILL } from "./others/HeroTile";
import { Timer } from "../components/others/Timer";

import { isTrainSessionPath } from "../routes/trainRoutes";
import { ConfirmDeleteButton } from "../forms/ConfirmDeleteButton";
import { MoodCheckIn, MoodValue } from "../components/others/MoodCheckIn";
import { playApplauseSound, playCountdownWarningSound, playVoiceClip } from "../common/utils";
import { pluralUnit, setsOrDefault, unitName, unitTitle, UnitKind } from "./resolveSessionSupersets";

type Props = {
  currentSuperset?: any;
  nextSuperset?: any;
  actualSupersetData?: any;
  supersetIndex?: number;
  nextPageHandler?: () => void;
  // Unit ids skipped so far in the run.
  skippedIds?: string[];
  // Every priority group is done and optional ones remain: offer to finish.
  priorityDone?: boolean;
  onCompleteWorkout?: () => void;
  // Set when the next unit is an optional group that can be passed over.
  onSkipNext?: () => void;
  // Rest before the next unit (the session's "Rest between groups"): counts
  // down, then moves on by itself.
  restSeconds?: number;
};

const REST_WARNING_SECONDS_REMAINING = 5;

// "2 supersets · 1 exercise group", counting each kind of unit separately.
const summaryCounts = (units: any[]) => {
  const groups = units.filter((u) => u.kind === "group").length;
  const supersets = units.length - groups;
  return [
    supersets > 0 && pluralUnit("superset", supersets),
    groups > 0 && pluralUnit("group", groups),
  ]
    .filter(Boolean)
    .join(" · ");
};

// Pills for a unit's hero tile: kind, exercise count and sets.
const unitDetails = (unit: any) => {
  const exercises = (unit.exercises ?? []).filter((item: any) => item.exercise);
  const sets = setsOrDefault(unit.targetSet);
  return [
    unitTitle(unit.kind),
    `${exercises.length} exercise${exercises.length === 1 ? "" : "s"}`,
    `${sets} set${sets === 1 ? "" : "s"}`,
  ];
};

export const SummaryPage = ({
  currentSuperset = null,
  nextSuperset = null,
  actualSupersetData = null,
  supersetIndex = 0,
  nextPageHandler = () => {},
  skippedIds = [],
  priorityDone = false,
  onCompleteWorkout = () => {},
  onSkipNext,
  restSeconds = 0,
}: Props) => {
  const sessionComplete = currentSuperset && !nextSuperset;
  // Not while the priority prompt waits for a choice.
  const resting = !!currentSuperset && !!nextSuperset && !priorityDone && restSeconds > 0;
  const {
    sessionData,
    wrapSession,
    updateUserData,
    saveRun,
    initialiseSession,
    setIsRunning,
    exitPath,
    useSessionUrl,
    showBackButton = true,
    limitedRun = false,
  } = useContext(SessionContext) as any;
  const navigate = useNavigate();
  const location = useLocation();
  const isSessionRoute = isTrainSessionPath(location.pathname);
  const [moodAfter, setMoodAfter] = useState<MoodValue>({});
  const hasAnnouncedCompletion = useRef(false);
  const announcedUnit = useRef<string | null>(null);
  const runSaved = useRef(false);

  useEffect(() => {
    // Guards against React StrictMode's dev-only double-invoke of mount
    // effects, which would otherwise announce completion twice.
    if (sessionComplete && !hasAnnouncedCompletion.current) {
      hasAnnouncedCompletion.current = true;
      playVoiceClip("workout-complete", playApplauseSound);
    }
  }, [sessionComplete]);

  useEffect(() => {
    // Announces each finished unit by name. The last unit is skipped because
    // "WORKOUT COMPLETE" is already spoken for it.
    const name = currentSuperset?.name;
    if (!name || sessionComplete || announcedUnit.current === name) {
      return;
    }
    announcedUnit.current = name;
    playVoiceClip(
      currentSuperset.kind === "group"
        ? "exercise-group-complete"
        : "superset-complete"
    );
  }, [currentSuperset?.name, sessionComplete]);

  const handleMoodAfterChange = (value: MoodValue) => {
    setMoodAfter(value);
    updateUserData({ mood: { after: value } });
  };

  const handleButtonClick = () => {
    if (sessionComplete) {
      wrapSession();
      navigate(exitPath);
    } else if (nextSuperset) {
      nextPageHandler();
    } else {
      setIsRunning(true);
      if (useSessionUrl) {
        navigate(`/training-planner/train/${crypto.randomUUID()}`);
      }
    }
  };

  // Ends the run between units: what was logged is saved, flagged incomplete.
  const handleEndSession = async () => {
    await saveRun?.(actualSupersetData ?? {}, { incomplete: true });
    wrapSession();
    navigate(exitPath);
  };

  const supersets = Object.values((sessionData as any).supersets) || [];
  const subtitle = [(sessionData as any).week, (sessionData as any).annotation]
    .filter((s: string) => typeof s === "string" && s.trim() !== "")
    .join(" · ");

  // Saves the finished run once, outside render.
  useEffect(() => {
    if (sessionComplete && actualSupersetData && !runSaved.current) {
      runSaved.current = true;
      saveRun?.(actualSupersetData);
    }
  }, [sessionComplete, actualSupersetData]);

  // What the button starts: the first unit before the run, else the next one.
  const upNext = currentSuperset ? nextSuperset : supersets[0];

  return (
    <WrapperPage
      className="max-w-[32rem] sm:max-w-xl lg:max-w-2xl"
      outerClassName={isSessionRoute ? "pb-8 px-2" : "pb-20 px-2"}
    >
      <div className="w-full flex flex-col gap-4 pt-8 text-text-light dark:text-text-dark">
        {!currentSuperset && showBackButton && (
          <button
            type="button"
            className="min-h-11 self-start flex items-center gap-2 text-sm text-primary hover:text-primary-700 font-bold
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            onClick={() => {
              initialiseSession(null);
            }}
          >
            <FontAwesomeIcon icon={faArrowLeft} />
            Back
          </button>
        )}

        {sessionComplete && <Celebration />}

        <div>
          {/* Right padding keeps a long name clear of the fixed top-right buttons. */}
          <h1 className="text-2xl font-bold pr-24 lg:pr-0">{(sessionData as any).session}</h1>
          {subtitle && (
            <p className="text-sm text-text-muted-light dark:text-text-muted-dark">
              {subtitle}
            </p>
          )}
        </div>

        {resting && (
          <div className="flex flex-col items-center gap-2">
            <span className="flex items-center gap-2 text-lg font-bold">
              <FontAwesomeIcon icon={faCircleCheck} className="text-primary dark:text-primary-300" />
              {currentSuperset.name} finished
            </span>
            <Timer
              length={restSeconds}
              label="RESTING"
              size={Math.min(280, window.innerWidth - 72)}
              setCountdownComplete={(done) => done && nextPageHandler()}
              onTick={(remainingTime) => {
                if (remainingTime === REST_WARNING_SECONDS_REMAINING) {
                  playCountdownWarningSound();
                }
              }}
            />
            <span className="text-sm text-text-muted-light dark:text-text-muted-dark text-center">
              {`Rest before the next ${unitName(nextSuperset.kind as UnitKind)} — it starts automatically`}
            </span>
          </div>
        )}

        {upNext && (
          <HeroTile
            eyebrow={
              resting
                ? `Next ${unitName(nextSuperset.kind as UnitKind)} after rest`
                : currentSuperset
                  ? "Up next"
                  : "First up"
            }
            title={upNext.name}
            details={unitDetails(upNext)}
          >
            <ol className="flex flex-col gap-1.5 text-sm font-medium leading-snug">
              {(upNext.exercises ?? [])
                .filter((item: any) => item.exercise)
                .map((item: any, index: number) => (
                  <li key={index} className="flex items-baseline gap-2 rounded-xl bg-white/10 px-3 py-2">
                    <span className="shrink-0 w-4 text-right text-xs font-bold text-white/60">{index + 1}</span>
                    <span className="min-w-0 break-words">{item.exercise.name}</span>
                  </li>
                ))}
            </ol>
          </HeroTile>
        )}

        {sessionComplete && !limitedRun && (
          <MoodCheckIn
            title="How are you feeling after this session?"
            value={moodAfter}
            onChange={handleMoodAfterChange}
          />
        )}

        <div
          className="rounded-2xl p-4 bg-white dark:bg-surface-dark border border-gray-200 dark:border-gray-700
            shadow-sm flex flex-col"
        >
          <SectionLabel>
            Session progress · {summaryCounts(supersets)}
          </SectionLabel>
          <SessionProgress
            supersets={supersets}
            doneUpToIndex={currentSuperset ? supersetIndex : -1}
            activeIndex={upNext ? supersets.indexOf(upNext) : undefined}
            skippedIds={skippedIds}
            collapseDone={!sessionComplete}
            compact
          />
        </div>

        {currentSuperset && nextSuperset && (
          <div className="flex justify-center">
            <ConfirmDeleteButton
              label="End session"
              icon={faCircleXmark}
              decoration="text-danger"
              useModal
              scrollToTopOnClose
              impactMessage={
                limitedRun
                  ? "End the session now?"
                  : "End the session now? Sets you've logged so far are saved and the session is marked incomplete."
              }
              onDelete={handleEndSession}
            />
          </div>
        )}

        <div className="sticky bottom-0 -mx-2 px-2 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white/95 dark:bg-surface-dark/95 flex flex-col gap-2">
          {/* In the pinned footer so the choice is always on screen, even on phones. */}
          {priorityDone && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-2xl p-3 sm:p-4 border-2 border-primary bg-primary-50 dark:bg-primary-800/30"
            >
              <FontAwesomeIcon icon={faCircleCheck} className="shrink-0 text-3xl text-primary dark:text-primary-300" />
              <div className="flex flex-col">
                <span className="text-lg font-bold">All priority groups done</span>
                <span className="text-sm text-text-muted-light dark:text-text-muted-dark">
                  Complete the workout now, or continue with the optional groups.
                </span>
              </div>
            </div>
          )}
          {priorityDone && (
            <button
              type="button"
              className={`${PRIMARY_PILL} w-full max-sm:min-h-[4.5rem] max-sm:text-xl uppercase`}
              onClick={onCompleteWorkout}
            >
              <FontAwesomeIcon icon={faFlagCheckered} />
              Complete workout
            </button>
          )}
          <button
            type="button"
            className={
              priorityDone
                ? `${OUTLINE_PILL} min-h-12 text-base ${MOBILE_BIG} w-full border-2 border-primary dark:border-primary-300`
                : `${PRIMARY_PILL} ${MOBILE_BIG} w-full`
            }
            onClick={handleButtonClick}
          >
            {priorityDone && <FontAwesomeIcon icon={faForward} />}
            {priorityDone
              ? "Continue optional groups"
              : resting
              ? `Skip rest · start ${nextSuperset.name}`
              : nextSuperset
              ? `Next ${unitName(nextSuperset.kind as UnitKind)}`
              : currentSuperset
                ? "Finish workout"
                : "Start workout"}
          </button>
          {onSkipNext && nextSuperset && (
            <button
              type="button"
              className={`${OUTLINE_PILL} min-h-12 text-base ${MOBILE_BIG} w-full`}
              onClick={onSkipNext}
            >
              <FontAwesomeIcon icon={faForward} />
              Skip {nextSuperset.name} (optional)
            </button>
          )}
        </div>
      </div>
    </WrapperPage>
  );
};
