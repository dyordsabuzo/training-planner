import dayjs, { Dayjs } from "dayjs";
import { openPlanDoneSessions, sessionDueStatus } from "./planSessions";
import { HistoryRun, historyRuns, isSkipped } from "./sessionStats";
import { EventOccurrence, occurrencesOn, RecurringEvent } from "./recurringEvents";

export type ScheduledSession = {
  plan: string;
  session: string;
  // Handled: run or skipped (see skipped).
  done: boolean;
  // Handled only by skipping it, never run.
  skipped: boolean;
  overdue: boolean;
  optional: boolean;
};
export type DayAgenda = { scheduled: ScheduledSession[]; completed: HistoryRun[]; events: EventOccurrence[] };
export type DayStatus = "done" | "planned" | "overdue" | "missed" | null;

// Monday to Sunday of the anchor's week.
export const weekDays = (anchor: Dayjs): Dayjs[] => {
  const monday = anchor.startOf("day").subtract((anchor.day() + 6) % 7, "day");
  return Array.from({ length: 7 }, (_, i) => monday.add(i, "day"));
};

// Open plans log under OPEN_WEEK; weekly plans count a session done once it's
// logged in any week.
const isDone = (userdata: any, planName: string, plan: any, session: string) =>
  plan.open
    ? openPlanDoneSessions(userdata, planName).includes(session)
    : Object.values(userdata?.[planName] ?? {}).some((week: any) => !!week?.[session]);

// Logged entries exist for the session and every one is a skip.
const isOnlySkipped = (userdata: any, planName: string, session: string) => {
  const logged = Object.values(userdata?.[planName] ?? {})
    .map((week: any) => week?.[session])
    .filter(Boolean);
  return logged.length > 0 && logged.every(isSkipped);
};

type AgendaSources = { plans: any; sessions: any; userdata: any };

// Every dated session across the user's plans, with its done/overdue state.
const datedSessions = ({ plans, sessions, userdata }: AgendaSources) =>
  Object.entries(plans ?? {}).flatMap(([planName, plan]: [string, any]) =>
    ((plan?.sessions ?? []) as string[])
      .filter((session) => !!sessions?.[session]?.date)
      .map((session) => {
        const date: string = sessions[session].date;
        const optional = sessions[session].optional === true;
        const status = sessionDueStatus(date, isDone(userdata, planName, plan, session), optional);
        const skipped = status === "done" && isOnlySkipped(userdata, planName, session);
        return { plan: planName, session, date, done: status === "done", skipped, overdue: status === "overdue", optional };
      })
  );

// Dated sessions falling on `day`, runs completed that day and the user's
// recurring events on it.
export const dayAgenda = (day: Dayjs, sources: AgendaSources, events: RecurringEvent[] = []): DayAgenda => {
  const scheduled = datedSessions(sources)
    .filter(({ date }) => dayjs(date).isSame(day, "day"))
    .map(({ plan, session, done, skipped, overdue, optional }) => ({ plan, session, done, skipped, overdue, optional }));
  const completed = historyRuns(sources.userdata).filter(
    (run) => !!run.completedAt && dayjs(run.completedAt).isSame(day, "day")
  );
  return { scheduled, completed, events: occurrencesOn(events, day) };
};

// The first scheduled session not done, shown as Up next.
export const upNext = ({ scheduled }: Pick<DayAgenda, "scheduled">): ScheduledSession | undefined =>
  scheduled.find((s) => !s.done);

export type MissedSession = ScheduledSession & { date: string };

// Sessions whose date has passed without being done, newest first.
export const missedSessions = (sources: AgendaSources): MissedSession[] =>
  datedSessions(sources)
    .filter((s) => s.overdue)
    .sort((a, b) => b.date.localeCompare(a.date) || a.session.localeCompare(b.session));

// Overdue wins, then anything still planned, then missed, then done. An
// optional session left undone on a past day leaves no mark. An unconfirmed
// past event is overdue, today's is planned. Skipped sessions and events
// marked missed are handled but show as missed.
export const dayStatus = ({ scheduled, completed, events }: DayAgenda, day: Dayjs): DayStatus => {
  const isPast = day.isBefore(dayjs(), "day");
  if (scheduled.some((s) => s.overdue) || events.some((e) => e.status === "overdue")) return "overdue";
  if (scheduled.some((s) => !s.done && !(s.optional && isPast)) || events.some((e) => e.status === "pending"))
    return "planned";
  if (scheduled.some((s) => s.skipped) || events.some((e) => e.status === "missed")) return "missed";
  if (scheduled.some((s) => s.done) || completed.length > 0 || events.some((e) => e.status === "attended"))
    return "done";
  return null;
};
