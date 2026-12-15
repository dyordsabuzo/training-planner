import { describe, expect, it } from "vitest";
import {
  countRangeSchema as goalRangeSchema,
  formatLoad,
  formatRange,
  goalValues,
  loadSchema,
  restSchema,
  sortGoals,
  trainingGoalSchema,
} from "./trainingGoals";

const goal = {
  name: " Muscular endurance ",
  reps: { kind: "min" as const, min: 12 },
  sets: { kind: "range" as const, min: 2, max: 3 },
  load: { basis: "1rm" as const, range: { kind: "max" as const, max: 67 } },
  rest: { kind: "max" as const, max: 30 },
  notes: "",
};

describe("trainingGoalSchema", () => {
  it("accepts a goal and trims its name", () => {
    expect(trainingGoalSchema.parse(goal).name).toBe("Muscular endurance");
  });
  it("requires a goal name", () => {
    expect(trainingGoalSchema.safeParse({ ...goal, name: "  " }).success).toBe(false);
  });
  it("leaves reps and sets optional", () => {
    expect(trainingGoalSchema.safeParse({ ...goal, reps: undefined, sets: undefined }).success).toBe(true);
  });
  it("allows notes on a variable up to 500 characters", () => {
    const reps = (note: string) => trainingGoalSchema.safeParse({ ...goal, reps: { kind: "note", note } }).success;
    expect(reps("x".repeat(500))).toBe(true);
    expect(reps("x".repeat(501))).toBe(false);
  });
  it("rejects overly long text", () => {
    expect(trainingGoalSchema.safeParse({ ...goal, notes: "x".repeat(500) }).success).toBe(true);
    expect(trainingGoalSchema.safeParse({ ...goal, notes: "x".repeat(501) }).success).toBe(false);
  });
});

describe("goalRangeSchema", () => {
  const message = (value: unknown) => {
    const result = goalRangeSchema.safeParse(value);
    return result.success ? "" : result.error.issues[0].message;
  };
  it("needs the bound(s) its kind shows", () => {
    expect(message({ kind: "min" })).toBe("Enter a minimum");
    expect(message({ kind: "max" })).toBe("Enter a maximum");
    expect(message({ kind: "range", min: 2 })).toBe("Enter a maximum");
  });
  it("rejects a minimum above the maximum and bad numbers", () => {
    expect(message({ kind: "range", min: 5, max: 3 })).toBe("Minimum can't be more than maximum");
    expect(message({ kind: "min", min: 2.5 })).toBe("Enter a whole number");
    expect(message({ kind: "min", min: Number.NaN })).toBe("Enter a whole number");
    expect(message({ kind: "max", max: -1 })).toBe("Can't be negative");
  });
  it("keeps only the bound(s) its kind uses", () => {
    expect(goalRangeSchema.parse({ kind: "max", min: 4, max: 20 })).toEqual({ kind: "max", max: 20 });
  });
});

describe("formatRange", () => {
  it("shows a minimum, range or maximum", () => {
    expect(formatRange({ kind: "min", min: 12 })).toBe("12+");
    expect(formatRange({ kind: "range", min: 2, max: 3 })).toBe("2–3");
    expect(formatRange({ kind: "max", max: 20 })).toBe("≤ 20");
    expect(formatRange(undefined)).toBe("");
  });
});

describe("load and rest", () => {
  const message = (schema: typeof loadSchema | typeof restSchema, value: unknown) => {
    const result = schema.safeParse(value);
    return result.success ? "" : result.error.issues[0].message;
  };
  it("needs a range for a percent load, but not for bodyweight", () => {
    expect(message(loadSchema, { basis: "hrmax" })).toBe("Enter a minimum, range or maximum");
    expect(message(loadSchema, { basis: "1rm", range: { kind: "min", min: 101 } })).toBe("Must be 100 or less");
    expect(loadSchema.parse({ basis: "bodyweight", range: { kind: "max", max: 5 } })).toEqual({ basis: "bodyweight" });
  });
  it("accepts a work:rest ratio for rest only", () => {
    expect(restSchema.parse({ kind: "ratio", work: 1, rest: 2, min: 30 })).toEqual({ kind: "ratio", work: 1, rest: 2 });
    expect(message(restSchema, { kind: "ratio", work: 1 })).toBe("Enter work and rest");
    expect(message(restSchema, { kind: "ratio", work: 0, rest: 2 })).toBe("Must be at least 1");
    expect(goalRangeSchema.safeParse({ kind: "ratio", work: 1, rest: 2 }).success).toBe(false);
  });
  it("takes a note for reps, sets, rest and load", () => {
    expect(goalRangeSchema.parse({ kind: "note", note: " AMRAP ", min: 3 })).toEqual({ kind: "note", note: "AMRAP" });
    expect(restSchema.safeParse({ kind: "note", note: "" }).success).toBe(false);
    expect(loadSchema.parse({ basis: "note", note: "Light" })).toEqual({ basis: "note", note: "Light" });
    expect(loadSchema.parse({ basis: "1rm", range: { kind: "note", note: "Light" } })).toEqual({
      basis: "1rm",
      range: { kind: "note", note: "Light" },
    });
    expect(formatLoad({ basis: "1rm", range: { kind: "note", note: "Light" } })).toBe("Light (% 1RM)");
    expect(loadSchema.safeParse({ basis: "1rm", range: { kind: "ratio", work: 1, rest: 2 } }).success).toBe(false);
    expect(formatRange({ kind: "note", note: "AMRAP" })).toBe("AMRAP");
    expect(formatLoad({ basis: "note", note: "Light" })).toBe("Light");
  });
  it("formats each column", () => {
    expect(goalValues(trainingGoalSchema.parse(goal)).map((v) => v.value)).toEqual(["12+", "2–3", "≤ 67% 1RM", "≤ 30 s"]);
    expect(formatLoad({ basis: "hrmax", range: { kind: "range", min: 60, max: 70 } })).toBe("60–70% HRMax");
    expect(formatLoad({ basis: "bodyweight" })).toBe("Bodyweight, max effort");
    expect(formatRange({ kind: "ratio", work: 1, rest: 2 }, " s")).toBe("1:2 work:rest");
  });
});

describe("sortGoals", () => {
  it("sorts by name, case-insensitively", () => {
    const sorted = sortGoals([
      { ...goal, id: "1", name: "strength" },
      { ...goal, id: "2", name: "Hypertrophy" },
    ]);
    expect(sorted.map((g) => g.name)).toEqual(["Hypertrophy", "strength"]);
  });
});
