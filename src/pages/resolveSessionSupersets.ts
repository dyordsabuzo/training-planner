import { toStringArray } from "../common/collections";

// Resolves a session's superset names (and each superset's exercise names)
// against sourceData into the enriched, runnable shape ExercisePage expects.
// Shared by the real training flow (SessionPage.selectSession), the
// Manage > Sessions "simulate" flow (SimulateSessionPage, no plan/week seed
// values to carry over), and shareable-link snapshot generation (SessionForm,
// where the session being saved may not exist in sourceData yet/as-is).
// Takes the superset name list directly rather than looking it up via
// sourceData.sessions[session], since the caller may be resolving against
// in-progress form state that hasn't been persisted yet.

// A session's exercise group: exercises performed together, with its own
// targets. measure picks reps or a distance in metres (older groups without
// it count as reps). percent is % of each exercise's reference weight
// (0 = unset); rpe is informational (0 = unset).
export type SessionGroup = {
  // Stable identity; saved progress is keyed by it (see groupId for groups
  // saved before ids were assigned).
  id?: string;
  name: string;
  // Earlier names, so progress logged under them before ids were used can
  // still be matched (see refs.ts).
  previousNames?: string[];
  exercises: string[];
  sets: number;
  reps: number;
  // Off: no weight/reps/time shown or prompted during training, just DONE
  // per set. Missing (older groups) counts as on.
  measured?: boolean;
  measure?: "reps" | "distance" | "time";
  distance?: number;
  // Seconds held/performed for, when measure is "time" (e.g. a plank).
  time?: number;
  percent: number;
  rpe: number;
  // Rest between sets, in seconds (0 = not set).
  rest?: number;
  // Done on left and right separately (e.g. single-arm rows); off for
  // exercises done together, such as lunges or deadlifts.
  leftRight?: boolean;
  // Free-text target tempo/rate (e.g. "3-1-1" or "30 spm"), shown during
  // training only when tempoRequired is on.
  tempoRequired?: boolean;
  tempo?: string;
  // Rest between the left and right sides, in seconds. Runs as a
  // switch-sides countdown during training (see leftRight); 0 skips it.
  sideRest?: number;
  // Must-do group. When any group is priority, priority groups run first and
  // the rest are optional (see resolveSession).
  priority?: boolean;
  // Free-text coaching notes, viewable from the exercise page during training.
  notes?: string;
};

// Group names are free text: matches "Warmup", "Warm-up", "warm up", etc.
export const isWarmup = (name?: string) => /warm[\s-]?up/i.test(name || "");

// n random items, kept in their original order. All items when there are n or fewer.
export const pickRandom = <T>(items: T[], n: number, rng: () => number = Math.random): T[] => {
  if (items.length <= n) return [...items];
  const indexes = items.map((_, i) => i);
  for (let i = indexes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
  }
  return indexes
    .slice(0, n)
    .sort((a, b) => a - b)
    .map((i) => items[i]);
};

export const sideLabel = (leftRight?: boolean) => (leftRight ? "Left & right" : null);

// What a runnable unit came from, so screens can name it correctly.
export type UnitKind = "superset" | "group";

// Lower-case noun for a unit, e.g. "superset" or "exercise group".
export const unitName = (kind?: UnitKind) => (kind === "group" ? "exercise group" : "superset");

// Capitalised label for spoken and on-screen announcements.
export const unitTitle = (kind?: UnitKind) => (kind === "group" ? "Exercise group" : "Superset");

export const pluralUnit = (kind: UnitKind | undefined, count: number) =>
  `${count} ${unitName(kind)}${count === 1 ? "" : "s"}`;

// Sets for a unit with none set (missing, blank or 0).
const DEFAULT_SETS = 3;
export const setsOrDefault = (value: any) => parseInt(value) || DEFAULT_SETS;

export type ResolveSeed = {
  targetRep?: any;
  targetSet?: any;
  annotation?: any;
  // Plan cycle hook: maps an exercise's stored weight to this week's weight.
  weightFor?: (exerciseName: string, currentWeight: number) => number;
  // Weight that % targets are taken from (e.g. last logged weight).
  referenceWeight?: (exerciseName: string) => number | undefined;
};

export const resolveSessionSupersets = (
  sourceData: any,
  supersetNames: string[],
  seed: ResolveSeed = {}
) => {
  let supersets: Record<string, any> = {};

  supersetNames.forEach((s: string) => {
    // Gone, or a linked superset its owner no longer shares: skipped.
    if (!sourceData.supersets?.[s]) return;
    let { targetRep, targetSet, annotation } = seed;
    const { sessions, rest, tags, ...superset } = sourceData.supersets[s];
    const exercises = superset.exercises
      .filter((e: string) => sourceData.exercises[e])
      .map((e: string) => {
        const exercise = sourceData.exercises[e];
        const currentWeight = exercise.targetWeight || 0;
        return {
          exercise,
          targetWeight: seed.weightFor ? seed.weightFor(e, currentWeight) : currentWeight,
        };
      });

    if (exercises.length < 2) {
      exercises.push({});
    }

    if (superset.targetRep) {
      targetRep = superset.targetRep;
    }
    if (superset.targetSet) {
      targetSet = superset.targetSet;
    }

    supersets = {
      ...supersets,
      [superset.name]: {
        ...superset,
        kind: "superset",
        exercises,
        ...(targetRep !== undefined && { targetRep }),
        ...(targetSet !== undefined && { targetSet }),
        ...(annotation !== undefined && { annotation }),
        ...(rest !== undefined && { rest }),
      },
    };
  });

  return supersets;
};

// Turns each group into a runnable unit keyed by group name. Exercises that no
// longer exist are skipped, so a deleted exercise doesn't break the session.
// Unique identity per group within a session: its name, or "name #2", "name #3"
// for repeats. Supersets keep their names, so groups avoid those too. Display
// always uses the plain name; keys are only for identity.
export const groupKeys = (supersets: string[], groups: SessionGroup[]) => {
  const used = new Set(supersets);
  const counts: Record<string, number> = {};
  return groups.map((group) => {
    let key = group.name;
    while (used.has(key)) {
      counts[group.name] = (counts[group.name] ?? 1) + 1;
      key = `${group.name} #${counts[group.name]}`;
    }
    used.add(key);
    return key;
  });
};

// A group's stable id. Groups saved before ids were assigned fall back to
// their unit key, which the next save persists, so the id never changes.
export const groupId = (group: SessionGroup, key: string) => group.id ?? `key:${key}`;

// Plain name shown to the user for a unit key.
export const displayUnitName = (key: string) => key.replace(/ #\d+$/, "");

// Identity of a runnable unit, as used for saved data and lookups.
export const unitId = (unit: any) => unit?.key ?? unit?.name;

export const resolveSessionGroups = (
  sourceData: any,
  groups: SessionGroup[],
  seed: ResolveSeed = {},
  keys: string[] = groups.map((group) => group.name)
) => {
  let units: Record<string, any> = {};

  groups.forEach((group, index) => {
    const measured = group.measured !== false;
    const tempo = group.tempoRequired ? group.tempo?.trim() : "";
    const notes = group.notes?.trim();
    const exercises = group.exercises
      .filter((e) => sourceData.exercises?.[e])
      .map((e) => {
        const exercise = sourceData.exercises[e];
        const stored = exercise.targetWeight || 0;
        let targetWeight = seed.weightFor ? seed.weightFor(e, stored) : stored;
        if (group.percent) {
          const reference = seed.referenceWeight?.(e) || stored;
          targetWeight = Math.round(reference * group.percent) / 100;
        }
        return { exercise, targetWeight };
      });

    units = {
      ...units,
      [keys[index]]: {
        name: group.name,
        key: keys[index],
        kind: "group",
        exercises,
        measured,
        // Unmeasured groups never run a timer or show a distance.
        type: measured && group.measure === "time" ? "Time-based" : "Rep-based",
        ...(!measured
          ? { targetRep: group.reps || seed.targetRep }
          : group.measure === "time"
          ? { targetTime: group.time || 0 }
          : group.measure === "distance"
            ? { targetDistance: group.distance || 0 }
            : { targetRep: group.reps || seed.targetRep }),
        targetSet: group.sets || seed.targetSet,
        leftRight: !!group.leftRight,
        priority: !!group.priority,
        sideRest: group.sideRest || 0,
        ...(tempo ? { tempo } : {}),
        ...(notes ? { notes } : {}),
        annotation: group.rpe ? `RPE ${group.rpe}` : seed.annotation,
        ...(group.rest ? { rest: group.rest } : {}),
      },
    };
  });

  return units;
};

// Run order for groups when any is priority: warm-ups, then priority groups,
// then optional ones (each kept in session order). Unchanged otherwise.
const runOrder = (groups: SessionGroup[]) => {
  const indexes = groups.map((_, i) => i);
  if (!groups.some((g) => g.priority)) return indexes;
  const rank = (g: SessionGroup) => (isWarmup(g.name) ? 0 : g.priority ? 1 : 2);
  return indexes.sort((a, b) => rank(groups[a]) - rank(groups[b]) || a - b);
};

// Entry point for any session. Supersets run first, then exercise groups.
export const resolveSession = (sourceData: any, session: any, seed: ResolveSeed = {}) => {
  const supersets = toStringArray(session?.supersets);
  const groups: SessionGroup[] = session?.groups ?? [];
  const keys = groupKeys(supersets, groups);
  const order = runOrder(groups);
  return {
    ...resolveSessionSupersets(sourceData, supersets, seed),
    ...resolveSessionGroups(
      sourceData,
      order.map((i) => groups[i]),
      seed,
      order.map((i) => keys[i])
    ),
  };
};

// Plain names of the units a session runs, in order (supersets, then groups).
export const sessionUnitNames = (session: any): string[] => [
  ...toStringArray(session?.supersets),
  ...(session?.groups ?? []).map((g: SessionGroup) => g.name),
];

// Identity keys of the units, in the same order (used for saved data and sharing).
export const sessionUnitKeys = (session: any): string[] => {
  const supersets = toStringArray(session?.supersets);
  const groups: SessionGroup[] = session?.groups ?? [];
  return [...supersets, ...groupKeys(supersets, groups)];
};

export type SessionOrder = {
  units: string[];
  exercises: Record<string, string[]>;
  // Planned sets per unit (0 = not set).
  sets: Record<string, number>;
};

// The session's current unit and exercise order. Saved runs don't keep a
// reliable order, so history is arranged with this instead.
export const sessionOrder = (session: any, sourceData: any): SessionOrder => {
  const exercises: Record<string, string[]> = {};
  const sets: Record<string, number> = {};
  toStringArray(session?.supersets).forEach((name) => {
    exercises[name] = toStringArray(sourceData?.supersets?.[name]?.exercises);
    sets[name] = Number(sourceData?.supersets?.[name]?.targetSet) || 0;
  });
  const groups: SessionGroup[] = session?.groups ?? [];
  groupKeys(toStringArray(session?.supersets), groups).forEach((key, index) => {
    exercises[key] = [...groups[index].exercises];
    sets[key] = groups[index].sets || 0;
  });
  return { units: sessionUnitKeys(session), exercises, sets };
};
