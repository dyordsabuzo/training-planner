import { ReactNode, useCallback, useId, useState } from "react";
import { Button, Input, Modal } from "@dyordsabuzo/ui-components";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPen, faTrash } from "@fortawesome/free-solid-svg-icons";
import { ZodTypeAny } from "zod";
import {
  COUNT_KINDS,
  countRangeSchema,
  GoalRange,
  LOAD_BASES,
  LoadBasis,
  loadSchema,
  RangeKind,
  REST_KINDS,
  restSchema,
  TrainingGoal,
  trainingGoalSchema,
  useTrainingGoals,
} from "../common/trainingGoals";
import { TrainingGuideTable } from "../components/guide/TrainingGuideTable";
import { EmptyState } from "./EmptyState";

// Form state: numbers as typed text until saved.
type RangeForm = { kind: RangeKind; min: string; max: string; work: string; rest: string; note: string };
type GoalForm = {
  name: string;
  notes: string;
  reps: RangeForm;
  sets: RangeForm;
  rest: RangeForm;
  loadBasis: LoadBasis;
  load: RangeForm;
  loadNote: string;
};

const EMPTY_RANGE: RangeForm = { kind: "range", min: "", max: "", work: "", rest: "", note: "" };
const EMPTY: GoalForm = {
  name: "",
  notes: "",
  reps: EMPTY_RANGE,
  sets: EMPTY_RANGE,
  rest: EMPTY_RANGE,
  loadBasis: "1rm",
  load: EMPTY_RANGE,
  loadNote: "",
};

const text = (value?: number) => (value === undefined ? "" : String(value));

const toRangeForm = (range?: GoalRange): RangeForm =>
  range
    ? {
        kind: range.kind,
        min: text(range.min),
        max: text(range.max),
        work: text(range.work),
        rest: text(range.rest),
        note: range.note ?? "",
      }
    : EMPTY_RANGE;

// Blank fields mean "not set"; otherwise only the fields the kind shows count.
const fromRangeForm = ({ kind, min, max, work, rest, note }: RangeForm) => {
  if (kind === "note") return note.trim() ? { kind, note } : undefined;
  const shown: Record<string, string> =
    kind === "ratio"
      ? { work: work.trim(), rest: rest.trim() }
      : { min: kind !== "max" ? min.trim() : "", max: kind !== "min" ? max.trim() : "" };
  if (Object.values(shown).every((v) => !v)) return undefined;
  const num = (v?: string) => (v ? Number(v) : undefined);
  return { kind, min: num(shown.min), max: num(shown.max), work: num(shown.work), rest: num(shown.rest) };
};

const toForm = (goal: TrainingGoal): GoalForm => ({
  name: goal.name,
  notes: goal.notes,
  reps: toRangeForm(goal.reps),
  sets: toRangeForm(goal.sets),
  rest: toRangeForm(goal.rest),
  loadBasis: goal.load?.basis ?? "1rm",
  load: toRangeForm(goal.load && "range" in goal.load ? goal.load.range : undefined),
  loadNote: goal.load && "note" in goal.load ? goal.load.note ?? "" : "",
});

const fromLoad = (form: GoalForm) => {
  if (form.loadBasis === "bodyweight") return { basis: form.loadBasis };
  if (form.loadBasis === "note") return form.loadNote.trim() ? { basis: form.loadBasis, note: form.loadNote } : undefined;
  const range = fromRangeForm(form.load);
  return range && { basis: form.loadBasis, range };
};

const fromForm = (form: GoalForm) => ({
  name: form.name,
  notes: form.notes,
  reps: fromRangeForm(form.reps),
  sets: fromRangeForm(form.sets),
  rest: fromRangeForm(form.rest),
  load: fromLoad(form),
});

// Each structured field, checked on its own so errors can name it.
const CHECKS: { key: "reps" | "sets" | "load" | "rest"; label: string; schema: ZodTypeAny }[] = [
  { key: "reps", label: "Reps", schema: countRangeSchema },
  { key: "sets", label: "Sets", schema: countRangeSchema },
  { key: "load", label: "Load", schema: loadSchema },
  { key: "rest", label: "Rest", schema: restSchema },
];

const ICON_BUTTON = `flex items-center justify-center min-h-11 min-w-11 rounded-full text-text-muted-light
  dark:text-text-muted-dark hover:bg-gray-100 dark:hover:bg-gray-800 focus-visible:outline-none
  focus-visible:ring-2 focus-visible:ring-primary`;

const LABEL = "text-xs uppercase tracking-wide text-text-muted-light dark:text-text-muted-dark";
const CONTROL = `block w-full min-h-11 p-2.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white
  dark:bg-surface-dark text-sm text-text-light dark:text-text-dark focus:ring-2 focus:ring-primary
  focus:border-primary dark:placeholder-gray-400`;

// Labelled controls with their own ids: the same label ("Minimum") appears
// in several sections, so ids can't come from the label.
const SelectField = <T extends string>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) => {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <select id={id} className={CONTROL} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

const TextField = ({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  // "note": a 3-row box for longer text.
  type?: "text" | "number" | "note";
  placeholder?: string;
  className?: string;
}) => {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {type === "note" ? (
        <textarea
          id={id}
          rows={3}
          className={`${CONTROL} resize-y`}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type={type}
          inputMode={type === "number" ? "numeric" : undefined}
          min={type === "number" ? 0 : undefined}
          className={CONTROL}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
};

// One bordered box per variable so its controls read as a group.
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="flex flex-col gap-3 rounded-2xl border border-gray-200 dark:border-gray-700 px-3 pb-3 pt-1">
    <legend className="px-1 text-sm font-bold text-text-light dark:text-text-dark">{title}</legend>
    {children}
  </fieldset>
);

// "Type" (Minimum / Range / Maximum, plus any extra kinds), then the fields
// that type needs, side by side.
const RangeFields = ({
  unit,
  kinds,
  value,
  onChange,
}: {
  unit: string;
  kinds: readonly { kind: RangeKind; label: string }[];
  value: RangeForm;
  onChange: (change: Partial<RangeForm>) => void;
}) => (
  <div className="grid grid-cols-2 gap-3">
    <SelectField
      label="Type"
      className="col-span-2"
      value={value.kind}
      options={kinds.map((k) => ({ value: k.kind, label: k.label }))}
      onChange={(kind) => onChange({ kind })}
    />
    {value.kind === "note" ? (
      <TextField
        label="Note"
        type="note"
        className="col-span-2"
        value={value.note}
        placeholder="e.g. As many as possible"
        onChange={(note) => onChange({ note })}
      />
    ) : value.kind === "ratio" ? (
      <>
        <TextField label="Work" type="number" value={value.work} placeholder="e.g. 1" onChange={(work) => onChange({ work })} />
        <TextField label="Rest" type="number" value={value.rest} placeholder="e.g. 2" onChange={(rest) => onChange({ rest })} />
      </>
    ) : (
      <>
        {value.kind !== "max" && (
          <TextField
            label={`Minimum${unit}`}
            type="number"
            value={value.min}
            onChange={(min) => onChange({ min })}
            className={value.kind === "min" ? "col-span-2" : ""}
          />
        )}
        {value.kind !== "min" && (
          <TextField
            label={`Maximum${unit}`}
            type="number"
            value={value.max}
            onChange={(max) => onChange({ max })}
            className={value.kind === "max" ? "col-span-2" : ""}
          />
        )}
      </>
    )}
  </div>
);

// Manage → Guide: the org's training guide, a reference matrix of reps, sets,
// load and rest per goal. Shown from the group editor and superset form.
export const TrainingGuidePage = () => {
  const { goals, isLoading, error, save, remove } = useTrainingGoals();
  const [editing, setEditing] = useState<{ id?: string; input: GoalForm } | null>(null);
  const [formError, setFormError] = useState("");

  // Stable: Modal refocuses its first field whenever onClose changes, which
  // would pull focus out of the field on every keystroke.
  const closeEditor = useCallback(() => setEditing(null), []);

  const open = (goal?: TrainingGoal) => {
    setFormError("");
    setEditing(goal ? { id: goal.id, input: toForm(goal) } : { input: EMPTY });
  };

  const update = (change: Partial<GoalForm>) =>
    setEditing((current) => current && { ...current, input: { ...current.input, ...change } });

  const updateRange = (key: "reps" | "sets" | "rest" | "load") => (change: Partial<RangeForm>) =>
    setEditing(
      (current) =>
        current && { ...current, input: { ...current.input, [key]: { ...current.input[key], ...change } } }
    );

  const handleSave = async () => {
    if (!editing) return;
    const input = fromForm(editing.input);
    for (const { key, label, schema } of CHECKS) {
      const result = input[key] && schema.safeParse(input[key]);
      if (result && !result.success) {
        setFormError(`${label}: ${result.error.issues[0]?.message ?? "check the values"}`);
        return;
      }
    }
    const parsed = trainingGoalSchema.safeParse(input);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check the fields");
      return;
    }
    const taken = goals.some(
      (g) => g.id !== editing.id && g.name.toLowerCase() === parsed.data.name.toLowerCase()
    );
    if (taken) {
      setFormError("A goal with this name already exists");
      return;
    }
    try {
      await save.mutateAsync({ id: editing.id, input: parsed.data });
      setEditing(null);
    } catch {
      setFormError("Couldn't save. Try again.");
    }
  };

  const handleDelete = (goal: TrainingGoal) => {
    if (window.confirm(`Delete the "${goal.name}" goal?`)) remove.mutate(goal.id);
  };

  const form = editing?.input;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-bold text-text-light dark:text-text-dark">Training guide</h2>
          <p className="text-sm text-text-muted-light dark:text-text-muted-dark">
            Reference ranges by goal. Shown as "Training guide" when setting up exercise groups and supersets.
          </p>
        </div>
        <Button label="Add goal" className="min-h-11 shrink-0" onClick={() => open()} />
      </div>

      {isLoading ? (
        <p role="status" className="text-sm text-text-muted-light dark:text-text-muted-dark">
          Loading training guide…
        </p>
      ) : error ? (
        <EmptyState message="Couldn't load the training guide." />
      ) : goals.length === 0 ? (
        <EmptyState message="No goals yet. Add one, e.g. Muscular endurance: 12+ reps, 2–3 sets, ≤ 67% 1RM, ≤ 30 s rest." />
      ) : (
        <TrainingGuideTable
          goals={goals}
          actions={(goal) => (
            <div className="flex">
              <button type="button" aria-label={`Edit ${goal.name}`} className={ICON_BUTTON} onClick={() => open(goal)}>
                <FontAwesomeIcon icon={faPen} />
              </button>
              <button
                type="button"
                aria-label={`Delete ${goal.name}`}
                className={ICON_BUTTON}
                onClick={() => handleDelete(goal)}
              >
                <FontAwesomeIcon icon={faTrash} />
              </button>
            </div>
          )}
        />
      )}

      {editing && form && (
        <Modal title={editing.id ? "Edit goal" : "Add goal"} isOpen onClose={closeEditor}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleSave();
            }}
          >
            <Input
              label="Goal"
              value={form.name}
              placeholder="e.g. Muscular endurance"
              changeValue={(name) => update({ name })}
            />
            <Section title="Reps">
              <RangeFields unit="" kinds={COUNT_KINDS} value={form.reps} onChange={updateRange("reps")} />
            </Section>
            <Section title="Sets">
              <RangeFields unit="" kinds={COUNT_KINDS} value={form.sets} onChange={updateRange("sets")} />
            </Section>
            <Section title="Load">
              <SelectField
                label="Measured as"
                value={form.loadBasis}
                options={LOAD_BASES.map((b) => ({ value: b.basis, label: b.label }))}
                onChange={(loadBasis) => update({ loadBasis })}
              />
              {form.loadBasis === "note" ? (
                <TextField
                  label="Note"
                  type="note"
                  value={form.loadNote}
                  placeholder="e.g. Light"
                  onChange={(loadNote) => update({ loadNote })}
                />
              ) : form.loadBasis === "bodyweight" ? (
                <p className="text-sm text-text-muted-light dark:text-text-muted-dark">No numbers needed.</p>
              ) : (
                <RangeFields unit=" (%)" kinds={COUNT_KINDS} value={form.load} onChange={updateRange("load")} />
              )}
            </Section>
            <Section title="Rest">
              <RangeFields unit=" (s)" kinds={REST_KINDS} value={form.rest} onChange={updateRange("rest")} />
            </Section>
            <TextField label="Notes" type="note" value={form.notes} placeholder="Optional" onChange={(notes) => update({ notes })} />
            {formError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}
            <div className="flex gap-2 justify-end">
              <Button label="Cancel" decoration="cancel" onClick={closeEditor} />
              <Button label={save.isPending ? "Saving…" : "Save"} type="submit" disabled={save.isPending} />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
