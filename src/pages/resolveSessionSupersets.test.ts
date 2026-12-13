import { describe, expect, it } from "vitest";
import {
  perSide,
  pickRandom,
  resolveSession,
  sessionUnitKeys,
  sessionUnitNames,
  splitsSides,
} from "./resolveSessionSupersets";

const sourceData = {
  exercises: {
    Squat: { name: "Squat", targetWeight: 60 },
    Lunge: { name: "Lunge", targetWeight: 20 },
  },
  supersets: {
    Legs: { name: "Legs", exercises: ["Squat", "Lunge"], targetSet: "4", targetRep: "8" },
  },
};

describe("resolveSession with groups", () => {
  const session = {
    groups: [
      { name: "Heavy", exercises: ["Squat"], sets: 5, reps: 5, percent: 80, rpe: 8 },
      { name: "Accessory", exercises: ["Lunge", "Missing"], sets: 3, reps: 12, percent: 0, rpe: 0 },
    ],
  };

  it("applies percent to the reference weight and sets reps/sets/RPE", () => {
    const units = resolveSession(sourceData, session, { referenceWeight: () => 100 });
    expect(units.Heavy.targetSet).toBe(5);
    expect(units.Heavy.targetRep).toBe(5);
    expect(units.Heavy.annotation).toBe("RPE 8");
    expect(units.Heavy.exercises[0].targetWeight).toBe(80);
  });

  it("falls back to stored weight with no percent and skips missing exercises", () => {
    const units = resolveSession(sourceData, session, { referenceWeight: () => undefined });
    expect(units.Heavy.exercises[0].targetWeight).toBe(48);
    expect(units.Accessory.exercises).toHaveLength(1);
    expect(units.Accessory.exercises[0].targetWeight).toBe(20);
  });

  it("uses group names as unit names", () => {
    expect(sessionUnitNames(session)).toEqual(["Heavy", "Accessory"]);
  });
});

describe("resolveSession with a time-measured group", () => {
  const session = {
    groups: [
      {
        name: "Plank",
        exercises: ["Squat"],
        sets: 3,
        reps: 0,
        measure: "time" as const,
        time: 45,
        percent: 0,
        rpe: 0,
      },
    ],
  };

  it("resolves to a Time-based unit with targetTime and no targetRep", () => {
    const units = resolveSession(sourceData, session);
    expect(units.Plank.type).toBe("Time-based");
    expect(units.Plank.targetTime).toBe(45);
    expect(units.Plank.targetRep).toBeUndefined();
    expect(units.Plank.targetDistance).toBeUndefined();
  });

  it("marks reps/distance groups as Rep-based", () => {
    const repsUnits = resolveSession(sourceData, {
      groups: [{ name: "Reps", exercises: ["Squat"], sets: 3, reps: 10, percent: 0, rpe: 0 }],
    });
    expect(repsUnits.Reps.type).toBe("Rep-based");
  });
});

describe("rest between sides", () => {
  it("passes sideRest through regardless of leftRight", () => {
    const withBoth = resolveSession(sourceData, {
      groups: [
        {
          name: "Rows",
          exercises: ["Squat"],
          sets: 3,
          reps: 10,
          percent: 0,
          rpe: 0,
          leftRight: true,
          sideRest: 15,
        },
      ],
    });
    expect(withBoth.Rows.leftRight).toBe(true);
    expect(withBoth.Rows.sideRest).toBe(15);

    const withoutLeftRight = resolveSession(sourceData, {
      groups: [{ name: "Deadlift", exercises: ["Squat"], sets: 3, reps: 10, percent: 0, rpe: 0 }],
    });
    expect(withoutLeftRight.Deadlift.leftRight).toBe(false);
    expect(withoutLeftRight.Deadlift.sideRest).toBe(0);
  });
});

describe("measured", () => {
  const group = { exercises: ["Squat"], sets: 3, reps: 10, percent: 0, rpe: 0 };

  it("treats groups without the flag as measured", () => {
    const units = resolveSession(sourceData, {
      groups: [{ ...group, name: "Plank", measure: "time", time: 45 }],
    });
    expect(units.Plank.measured).toBe(true);
    expect(units.Plank.type).toBe("Time-based");
    expect(units.Plank.targetTime).toBe(45);
  });

  it("drops time/distance targets for unmeasured groups so no timer runs", () => {
    const units = resolveSession(sourceData, {
      groups: [
        { ...group, name: "Stretch", measure: "time", time: 45, measured: false },
        { ...group, name: "Walk", measure: "distance", distance: 200, measured: false },
      ],
    });
    expect(units.Stretch.measured).toBe(false);
    expect(units.Stretch.type).toBe("Rep-based");
    expect(units.Stretch).not.toHaveProperty("targetTime");
    expect(units.Walk).not.toHaveProperty("targetDistance");
  });
});

describe("tempo", () => {
  const group = { exercises: ["Squat"], sets: 3, reps: 10, percent: 0, rpe: 0 };

  it("passes the trimmed tempo through only when required", () => {
    const units = resolveSession(sourceData, {
      groups: [
        { ...group, name: "Slow", tempoRequired: true, tempo: " 3-1-1 " },
        { ...group, name: "Off", tempoRequired: false, tempo: "3-1-1" },
        { ...group, name: "Blank", tempoRequired: true, tempo: "  " },
      ],
    });
    expect(units.Slow.tempo).toBe("3-1-1");
    expect(units.Off).not.toHaveProperty("tempo");
    expect(units.Blank).not.toHaveProperty("tempo");
  });
});

describe("notes", () => {
  const group = { exercises: ["Squat"], sets: 3, reps: 10, percent: 0, rpe: 0 };

  it("passes trimmed notes through and drops blank ones", () => {
    const units = resolveSession(sourceData, {
      groups: [
        { ...group, name: "Cued", notes: "  Brace hard\nKnees out " },
        { ...group, name: "Blank", notes: "   " },
      ],
    });
    expect(units.Cued.notes).toBe("Brace hard\nKnees out");
    expect(units.Blank).not.toHaveProperty("notes");
  });
});

describe("supersets and groups together", () => {
  it("runs supersets then groups", () => {
    const mixed = { supersets: ["Legs"], groups: [{ name: "Core", exercises: ["Lunge"], sets: 2, reps: 10, percent: 0, rpe: 0 }] };
    expect(sessionUnitNames(mixed)).toEqual(["Legs", "Core"]);
    expect(Object.keys(resolveSession(sourceData, mixed))).toEqual(["Legs", "Core"]);
  });

  it("still resolves superset-only sessions", () => {
    expect(Object.keys(resolveSession(sourceData, { supersets: ["Legs"] }))).toEqual(["Legs"]);
  });
});

describe("groups with the same name", () => {
  const group = (name: string, exercise: string) => ({
    name,
    exercises: [exercise],
    sets: 2,
    reps: 8,
    percent: 0,
    rpe: 0,
  });

  it("gives each repeated group its own key but keeps the display name", () => {
    const session = { groups: [group("Warm-up", "Squat"), group("Warm-up", "Lunge")] };
    expect(sessionUnitKeys(session)).toEqual(["Warm-up", "Warm-up #2"]);
    expect(sessionUnitNames(session)).toEqual(["Warm-up", "Warm-up"]);

    const units = resolveSession(sourceData, session);
    expect(Object.keys(units)).toEqual(["Warm-up", "Warm-up #2"]);
    expect(units["Warm-up #2"].name).toBe("Warm-up");
    expect(units["Warm-up #2"].exercises[0].exercise.name).toBe("Lunge");
  });

  it("keeps group keys clear of superset names", () => {
    const session = { supersets: ["Legs"], groups: [group("Legs", "Squat")] };
    expect(sessionUnitKeys(session)).toEqual(["Legs", "Legs #2"]);
  });
});

describe("priority groups", () => {
  const group = (name: string, priority = false) => ({
    name, exercises: ["Squat"], sets: 3, reps: 5, percent: 0, rpe: 0, priority,
  });

  it("keeps session order with optional groups between priority ones", () => {
    const session = {
      supersets: ["Legs"],
      groups: [group("Warm-up"), group("Main", true), group("Extra"), group("Finisher", true), group("Extra")],
    };
    const units = resolveSession(sourceData, session);
    expect(Object.keys(units)).toEqual(["Legs", "Warm-up", "Main", "Extra", "Finisher", "Extra #2"]);
    expect(units.Main.priority).toBe(true);
    expect(units.Extra.priority).toBe(false);
  });

  it("keeps session order when no group is priority", () => {
    const units = resolveSession(sourceData, { groups: [group("Extra"), group("Warm-up")] });
    expect(Object.keys(units)).toEqual(["Extra", "Warm-up"]);
  });
});

describe("pickRandom", () => {
  it("returns n distinct items in their original order", () => {
    const picked = pickRandom([1, 2, 3, 4, 5, 6], 4, () => 0.5);
    expect(picked).toHaveLength(4);
    expect(new Set(picked).size).toBe(4);
    expect([...picked].sort((a, b) => a - b)).toEqual(picked);
  });

  it("returns every item when there are n or fewer", () => {
    expect(pickRandom([1, 2, 3], 4)).toEqual([1, 2, 3]);
  });
});

describe("bilateral exercises", () => {
  it("halves a combined target per side, rounding up", () => {
    expect(perSide(10)).toBe(5);
    expect(perSide("9")).toBe(5);
    expect(perSide(1)).toBe(1);
  });

  it("splits only bilateral exercises in units not already done left & right", () => {
    expect(splitsSides({}, { bilateral: true })).toBe(true);
    expect(splitsSides({ leftRight: true }, { bilateral: true })).toBe(false);
    expect(splitsSides({}, { name: "Squat" })).toBe(false);
  });
});

