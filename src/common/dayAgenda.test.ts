import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import { dayAgenda, dayStatus, missedSessions, upNext, weekDays } from "./dayAgenda";
import { OPEN_WEEK } from "./planCycle";
import { RecurringEvent } from "./recurringEvents";

describe("weekDays", () => {
  it("returns Monday to Sunday of the anchor's week", () => {
    const days = weekDays(dayjs("2026-10-29")).map((d) => d.format("YYYY-MM-DD"));
    expect(days).toEqual([
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
    ]);
  });

  it("keeps a Sunday in the week that started the Monday before", () => {
    expect(weekDays(dayjs("2026-11-01"))[0].format("YYYY-MM-DD")).toBe("2026-10-26");
  });
});

describe("dayAgenda", () => {
  const today = dayjs().format("YYYY-MM-DD");
  const yesterday = dayjs().subtract(1, "day").format("YYYY-MM-DD");
  const lastWeek = dayjs().subtract(7, "day").format("YYYY-MM-DD");
  const plans = {
    Open: { open: true, sessions: ["Done", "Missed", "Today", "Undated"] },
    Weekly: { sessions: ["Legs"] },
  };
  const sessions = {
    Done: { date: lastWeek },
    Missed: { date: yesterday },
    Today: { date: today },
    Undated: {},
    Legs: { date: lastWeek },
  };
  const userdata = {
    Open: {
      [OPEN_WEEK]: {
        Done: { meta: { completedAt: `${lastWeek}T08:30:00` } },
        Skip: { meta: { skipped: true, skippedAt: `${today}T08:00:00` } },
      },
    },
    Weekly: { "Week 1": { Legs: { meta: { completedAt: `${lastWeek}T18:00:00` } } } },
  };
  const ctx = { plans, sessions, userdata };

  it("matches sessions dated on the same day", () => {
    expect(dayAgenda(dayjs(), ctx).scheduled).toEqual([
      { plan: "Open", session: "Today", done: false, skipped: false, overdue: false, optional: false },
    ]);
  });

  it("marks done and overdue sessions", () => {
    expect(dayAgenda(dayjs(yesterday), ctx).scheduled).toEqual([
      { plan: "Open", session: "Missed", done: false, skipped: false, overdue: true, optional: false },
    ]);
    expect(dayAgenda(dayjs(lastWeek), ctx).scheduled).toEqual([
      { plan: "Open", session: "Done", done: true, skipped: false, overdue: false, optional: false },
      { plan: "Weekly", session: "Legs", done: true, skipped: false, overdue: false, optional: false },
    ]);
  });

  it("flags a dated session that was only skipped", () => {
    const skipCtx = {
      ...ctx,
      plans: { ...plans, Open: { ...plans.Open, sessions: [...plans.Open.sessions, "Skip"] } },
      sessions: { ...sessions, Skip: { date: yesterday } },
    };
    expect(dayAgenda(dayjs(yesterday), skipCtx).scheduled).toContainEqual(
      { plan: "Open", session: "Skip", done: true, skipped: true, overdue: false, optional: false }
    );
  });

  it("lists missed sessions across plans, newest first", () => {
    const older = dayjs().subtract(3, "day").format("YYYY-MM-DD");
    const withOlder = {
      ...ctx,
      plans: { ...plans, Weekly: { sessions: ["Legs", "Arms"] } },
      sessions: { ...sessions, Arms: { date: older } },
    };
    expect(missedSessions(withOlder)).toEqual([
      { plan: "Open", session: "Missed", date: yesterday, done: false, skipped: false, overdue: true, optional: false },
      { plan: "Weekly", session: "Arms", date: older, done: false, skipped: false, overdue: true, optional: false },
    ]);
  });

  it("never lists optional sessions as missed, but keeps them on their day", () => {
    const optionalCtx = { ...ctx, sessions: { ...sessions, Missed: { date: yesterday, optional: true } } };
    expect(missedSessions(optionalCtx)).toEqual([]);
    expect(dayAgenda(dayjs(yesterday), optionalCtx).scheduled).toEqual([
      { plan: "Open", session: "Missed", done: false, skipped: false, overdue: false, optional: true },
    ]);
  });

  it("lists runs completed that day, excluding skipped ones", () => {
    expect(dayAgenda(dayjs(lastWeek), ctx).completed.map((r) => r.session).sort()).toEqual(["Done", "Legs"]);
    expect(dayAgenda(dayjs(), ctx).completed).toEqual([]);
  });
});

describe("dayStatus", () => {
  const run: any = { plan: "P", week: "W", session: "S", logged: {} };
  const s = (done: boolean, overdue: boolean, optional = false, skipped = false) => ({ plan: "P", session: "S", done, skipped, overdue, optional });
  const today = dayjs();
  const past = dayjs().subtract(1, "day");

  it("ranks overdue, then planned, then done", () => {
    expect(dayStatus({ scheduled: [s(true, false), s(false, true)], completed: [], events: [] }, today)).toBe("overdue");
    expect(dayStatus({ scheduled: [s(true, false), s(false, false)], completed: [], events: [] }, today)).toBe("planned");
    expect(dayStatus({ scheduled: [s(true, false)], completed: [], events: [] }, today)).toBe("done");
    expect(dayStatus({ scheduled: [], completed: [run], events: [] }, today)).toBe("done");
    expect(dayStatus({ scheduled: [], completed: [], events: [] }, today)).toBeNull();
  });

  it("shows skipped sessions as missed, after overdue and planned but before done", () => {
    expect(dayStatus({ scheduled: [s(true, false, false, true)], completed: [], events: [] }, past)).toBe("missed");
    expect(dayStatus({ scheduled: [s(true, false), s(true, false, false, true)], completed: [], events: [] }, past)).toBe("missed");
    expect(dayStatus({ scheduled: [s(false, true), s(true, false, false, true)], completed: [], events: [] }, past)).toBe("overdue");
  });

  it("leaves no mark for an optional session missed on a past day", () => {
    expect(dayStatus({ scheduled: [s(false, false, true)], completed: [], events: [] }, today)).toBe("planned");
    expect(dayStatus({ scheduled: [s(false, false, true)], completed: [], events: [] }, past)).toBeNull();
  });

  it("counts recurring events: unconfirmed past is overdue, today's is planned, attended is done", () => {
    const occ = (status: any) => ({ event: {} as RecurringEvent, status });
    expect(dayStatus({ scheduled: [s(true, false)], completed: [], events: [occ("overdue")] }, past)).toBe("overdue");
    expect(dayStatus({ scheduled: [s(true, false)], completed: [], events: [occ("pending")] }, today)).toBe("planned");
    expect(dayStatus({ scheduled: [], completed: [], events: [occ("attended")] }, past)).toBe("done");
    expect(dayStatus({ scheduled: [], completed: [], events: [occ("missed")] }, past)).toBe("missed");
    expect(dayStatus({ scheduled: [], completed: [], events: [occ(null)] }, today.add(1, "day"))).toBeNull();
  });
});

describe("dayAgenda with recurring events", () => {
  it("lists the events falling on the day with their status", () => {
    const day = dayjs().subtract(1, "day");
    const event: RecurringEvent = {
      id: "e1",
      orgId: "o",
      name: "On-water",
      weekdays: [day.day()],
      startDate: day.subtract(7, "day").format("YYYY-MM-DD"),
      endDate: day.add(7, "day").format("YYYY-MM-DD"),
      createdAt: "x",
    };
    const sources = { plans: {}, sessions: {}, userdata: {} };
    expect(dayAgenda(day, sources, [event]).events).toEqual([{ event, status: "overdue" }]);
    expect(dayAgenda(day.add(1, "day"), sources, [event]).events).toEqual([]);
    expect(dayAgenda(day, sources).events).toEqual([]);
  });
});

describe("upNext", () => {
  const session = (name: string, done: boolean) => ({ plan: "P", session: name, done, skipped: false, overdue: false, optional: false });

  it("skips done sessions", () => {
    expect(upNext({ scheduled: [session("A", true), session("B", false), session("C", false)] })?.session).toBe("B");
  });

  it("returns nothing when all are done", () => {
    expect(upNext({ scheduled: [session("A", true)] })).toBeUndefined();
    expect(upNext({ scheduled: [] })).toBeUndefined();
  });
});
