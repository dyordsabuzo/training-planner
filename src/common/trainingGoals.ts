import { useContext } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteDoc, getDocs, setDoc } from "firebase/firestore";
import { z } from "zod";
import AuthContext from "../context/AuthContext";
import { getCollection, getDocumentReference } from "./firebase";

// Training guide: per-goal reference ranges trainers define for their org,
// stored at orgs/{orgId}/trainingGoals/{id}. Reps, sets and rest are a
// minimum, a range, a maximum or a free-text note (rest can also be a
// work:rest ratio); load is a % of 1RM or HRMax range, bodyweight at max
// effort, or a note. Reference only.

export const RANGE_KINDS = [
  { kind: "min", label: "Minimum" },
  { kind: "range", label: "Range" },
  { kind: "max", label: "Maximum" },
] as const;
const NOTE_KIND = { kind: "note", label: "Note" } as const;
export const COUNT_KINDS = [...RANGE_KINDS, NOTE_KIND] as const;
export const REST_KINDS = [...RANGE_KINDS, { kind: "ratio", label: "Work:Rest ratio" }, NOTE_KIND] as const;
export type RangeKind = (typeof REST_KINDS)[number]["kind"];

export const LOAD_BASES = [
  { basis: "1rm", label: "Percent of 1RM", unit: "% 1RM" },
  { basis: "hrmax", label: "Percent of HRMax", unit: "% HRMax" },
  { basis: "bodyweight", label: "Bodyweight at max effort", unit: "" },
  { basis: "note", label: "Note", unit: "" },
] as const;
export type LoadBasis = (typeof LOAD_BASES)[number]["basis"];

const whole = (max: number, min = 0) =>
  z
    .number({ invalid_type_error: "Enter a whole number" })
    .int("Enter a whole number")
    .min(min, min > 0 ? `Must be at least ${min}` : "Can't be negative")
    .max(max, `Must be ${max} or less`);

const note = z.string().trim().max(500, "Keep the note to 500 characters");

// A minimum, range or maximum of `bound`, plus the extra `kinds` allowed
// (a work:rest ratio, a free-text note). Only the values the kind uses are kept.
const rangeSchema = (bound: z.ZodNumber, kinds: ("ratio" | "note")[] = []) =>
  z
    .object({
      kind: z.enum(["min", "range", "max", "ratio", "note"]),
      min: bound.optional(),
      max: bound.optional(),
      work: whole(99, 1).optional(),
      rest: whole(99, 1).optional(),
      note: note.optional(),
    })
    .superRefine((r, ctx) => {
      const issue = (message: string) => ctx.addIssue({ code: "custom", message });
      if ((r.kind === "ratio" || r.kind === "note") && !kinds.includes(r.kind)) {
        issue("Choose a minimum, range or maximum");
        return;
      }
      if (r.kind === "note") {
        if (!r.note) issue("Enter a note");
        return;
      }
      if (r.kind === "ratio") {
        if (r.work === undefined || r.rest === undefined) issue("Enter work and rest");
        return;
      }
      if (r.kind !== "max" && r.min === undefined) issue("Enter a minimum");
      if (r.kind !== "min" && r.max === undefined) issue("Enter a maximum");
      if (r.kind === "range" && r.min !== undefined && r.max !== undefined && r.min > r.max)
        issue("Minimum can't be more than maximum");
    })
    .transform(({ kind, min, max, work, rest, note }) =>
      kind === "note"
        ? { kind, note }
        : kind === "ratio"
          ? { kind, work, rest }
          : { kind, ...(kind !== "max" ? { min } : {}), ...(kind !== "min" ? { max } : {}) }
    );

export const countRangeSchema = rangeSchema(whole(999), ["note"]);
export const restSchema = rangeSchema(whole(3600), ["ratio", "note"]);
export const loadSchema = z
  .object({
    basis: z.enum(["1rm", "hrmax", "bodyweight", "note"]),
    range: rangeSchema(whole(100), ["note"]).optional(),
    note: note.optional(),
  })
  .superRefine((load, ctx) => {
    if (load.basis === "note" && !load.note) ctx.addIssue({ code: "custom", message: "Enter a note" });
    if ((load.basis === "1rm" || load.basis === "hrmax") && !load.range)
      ctx.addIssue({ code: "custom", message: "Enter a minimum, range or maximum" });
  })
  .transform(({ basis, range, note }) =>
    basis === "bodyweight" ? { basis } : basis === "note" ? { basis, note } : { basis, range }
  );

export type GoalRange = {
  kind: RangeKind;
  min?: number;
  max?: number;
  work?: number;
  rest?: number;
  note?: string;
};
export type GoalLoad = z.infer<typeof loadSchema>;

// 12+ · 12–20 · ≤ 20, with a unit suffix; 1:2 work:rest.
export const formatRange = (range?: GoalRange, unit = "") =>
  !range
    ? ""
    : range.kind === "note"
      ? range.note ?? ""
      : range.kind === "ratio"
      ? `${range.work}:${range.rest} work:rest`
      : range.kind === "min"
        ? `${range.min}${unit}+`
        : range.kind === "max"
          ? `≤ ${range.max}${unit}`
          : `${range.min}–${range.max}${unit}`;

export const formatLoad = (load?: GoalLoad) => {
  if (!load) return "";
  const basis = LOAD_BASES.find((b) => b.basis === load.basis)!;
  if (load.basis === "bodyweight") return "Bodyweight, max effort";
  if (load.basis === "note") return load.note ?? "";
  // A note on a % load keeps what it's a % of: "Light (% 1RM)".
  if (load.range?.kind === "note") return `${load.range.note} (${basis.unit.trim()})`;
  return formatRange(load.range, basis.unit);
};

export const trainingGoalSchema = z.object({
  name: z.string().trim().min(1, "Goal is required").max(60),
  reps: countRangeSchema.optional(),
  sets: countRangeSchema.optional(),
  load: loadSchema.optional(),
  rest: restSchema.optional(),
  notes: z.string().trim().max(500, "Keep the notes to 500 characters"),
});

export type TrainingGoalInput = z.infer<typeof trainingGoalSchema>;
export type TrainingGoal = TrainingGoalInput & { id: string };

// Every column of the matrix, as display text.
export const goalValues = (goal: TrainingGoalInput) => [
  { key: "reps", label: "Reps", value: formatRange(goal.reps) },
  { key: "sets", label: "Sets", value: formatRange(goal.sets) },
  { key: "load", label: "Load", value: formatLoad(goal.load) },
  { key: "rest", label: "Rest", value: formatRange(goal.rest, " s") },
];

const path = (orgId: string) => `orgs/${orgId}/trainingGoals`;

export const sortGoals = (goals: TrainingGoal[]) =>
  [...goals].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));

export const useTrainingGoals = () => {
  const { activeOrgId } = useContext(AuthContext);
  const queryClient = useQueryClient();
  const queryKey = ["trainingGoals", activeOrgId];

  const goals = useQuery({
    queryKey,
    enabled: !!activeOrgId,
    queryFn: async () =>
      sortGoals(
        (await getDocs(getCollection(path(activeOrgId!)))).docs.flatMap((d) => {
          const parsed = trainingGoalSchema.safeParse({ notes: "", ...d.data() });
          return parsed.success ? [{ ...parsed.data, id: d.id }] : [];
        })
      ),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const save = useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TrainingGoalInput }) => {
      const data = trainingGoalSchema.parse(input);
      const ref = id ? getDocumentReference(path(activeOrgId!), id) : getDocumentReference(path(activeOrgId!), crypto.randomUUID());
      // Firestore rejects undefined: drop unset values.
      return setDoc(ref, JSON.parse(JSON.stringify(data)));
    },
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteDoc(getDocumentReference(path(activeOrgId!), id)),
    onSuccess: refresh,
  });

  return { goals: goals.data ?? [], isLoading: goals.isPending && !!activeOrgId, error: goals.error, save, remove };
};
