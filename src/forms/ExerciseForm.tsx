import React, { useCallback, useContext, useRef, useState } from "react";

import SourceDataContext from "../context/SourceDataContext";

import { FormButtons } from "./FormButtons";
import { useAutosave } from "./useAutosave";
import { ExercisePicker } from "./ExercisePicker";
import { SavedStatus, useSavedFlag } from "./SavedStatus";

import { findDuplicateName } from "../common/nameValidation";
import { toSentenceCase, toStringArray } from "../common/utils";
import { Input, MultiSelect, IncrementDecrement, CollapsibleSection, TagInput, ButtonSelection, Modal } from "@dyordsabuzo/ui-components";

type ExerciseData = {
  id?: string;
  name?: string;
  videoLink?: string;
  tags?: string[];
  targetRep?: string;
  targetSet?: string;
  rest?: string;
  supersets?: string[];
  alternatives: string[];
  isTimeBased: boolean;
  isWeightExercise: boolean;
  // Done left then right; group targets are split across the two sides.
  bilateral?: boolean;
};

type Props = {
  data: ExerciseData | null;
  type: string;
  closeForm: () => void;
  // Called with the saved name after an exercise is added.
  onCreated?: (name: string) => void;
  // Called with the saved name after an edit, so callers can follow a rename.
  onSaved?: (name: string) => void;
};

export const ExerciseForm = ({ data, type, closeForm, onCreated, onSaved }: Props) => {
  // Frozen at open: callers may pass a live lookup by name, which goes
  // undefined after a rename is saved and would lose the id.
  const [exerciseData] = useState<ExerciseData | null>(data);

  const id = exerciseData?.id ?? "";
  const [name, setName] = useState(exerciseData?.name ?? "");
  const [nameError, setNameError] = useState<string>();
  const [videoLink, setVideoLink] = useState(exerciseData?.videoLink ?? "");
  const [isWeightExercise, setIsWeightExercise] = useState(
    exerciseData?.isWeightExercise ?? true
  );
  const [bilateral, setBilateral] = useState(exerciseData?.bilateral ?? false);
  const [tags, setTags] = useState(toStringArray(exerciseData?.tags));
  const [targetRep, setTargetRep] = useState(exerciseData?.targetRep ?? "");
  const [targetSet, setTargetSet] = useState<string>(
    exerciseData?.targetSet ?? ""
  );
  const [rest, setRest] = useState<string>(exerciseData?.rest ?? "");
  const [supersets, setSupersets] = useState<string[]>(
    toStringArray(exerciseData?.supersets)
  );
  const [alternatives, setAlternatives] = useState<string[]>(
    toStringArray(exerciseData?.alternatives)
  );

  const savedValues = (n: string, t: string[]) =>
    [n, videoLink, isWeightExercise, bilateral, t, targetRep, targetSet, rest, supersets, alternatives];
  const [saved, markSaved] = useSavedFlag(savedValues(name, tags));

  const sourceDataContext = useContext(SourceDataContext);
  const sourceData: any = sourceDataContext.sourceData;
  const tagFieldRef = useRef<HTMLDivElement>(null);

  // Name to pre-fill in an add-exercise form opened on top for a new
  // alternative (null when closed).
  const [newAlternative, setNewAlternative] = useState<string | null>(null);

  // Valid name (not taken), shown as an error otherwise.
  const checkName = () => {
    const taken = !!findDuplicateName(sourceData.exercises, name, id);
    setNameError(taken ? "An exercise with this name already exists." : undefined);
    return !taken;
  };

  // TagInput only commits a tag on Enter/Tab/comma; text still typed in its
  // box is picked up when the form is saved explicitly (Done / close / Save).
  const tagsWithPending = () => {
    const pendingTag = tagFieldRef.current?.querySelector("input")?.value.trim() ?? "";
    return pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;
  };

  // Sentence case, not each-word capitalised — "bench PRESS" and "Bench
  // Press" both save as "Bench press".
  const fields = (finalTags: string[]) => ({
    name: toSentenceCase(name),
    videoLink,
    tags: finalTags,
    targetRep,
    targetSet,
    rest,
    supersets,
    alternatives,
    targetWeight: 0,
    isWeightExercise,
    bilateral,
  });

  // An existing exercise saves on its own (useAutosave). The typed name is
  // left as is; it's sentence-cased when stored.
  const saveEdit = (withPendingTag: boolean) => {
    if (!checkName()) return false;
    const finalTags = withPendingTag ? tagsWithPending() : tags;
    const exercise = fields(finalTags);
    sourceDataContext.updateExercise({ id, ...exercise });
    onSaved?.(exercise.name);
    if (finalTags !== tags) setTags(finalTags);
    markSaved(savedValues(name, finalTags));
    return true;
  };
  const flush = useAutosave(
    JSON.stringify(savedValues(toSentenceCase(name), tags)),
    () => saveEdit(false),
    type === "edit"
  );

  // Stable for Modal (it refocuses whenever onClose changes). Escape is
  // ignored here while the add-exercise form is open on top. Closing an
  // existing exercise saves what's left first.
  const closeRef = useRef(closeForm);
  closeRef.current = () => {
    if (newAlternative !== null) return;
    if (type === "edit" && !saveEditOnClose()) return;
    closeForm();
  };
  const handleClose = useCallback(() => closeRef.current(), []);
  // Saves before closing; a pending tag forces a save even with no other change.
  const saveEditOnClose = () => {
    if (tagsWithPending() !== tags) return saveEdit(true);
    if (!checkName()) return false;
    flush();
    return true;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (type === "edit") {
      if (tagsWithPending() !== tags) saveEdit(true);
      else flush();
      return;
    }

    if (!checkName()) return;
    const exercise = fields(tagsWithPending());
    sourceDataContext.addExercise(exercise);
    onCreated?.(exercise.name);
    closeForm();
  };

  return (
    <>
    <Modal
      title={type === "add" ? "Add exercise" : "Exercise"}
      isOpen={true}
      onClose={handleClose}
    >
        <form onSubmit={handleSubmit} className={`flex flex-col gap-4`}>
          <Input
            label={"Exercise Name"}
            required
            value={name}
            placeholder={"Exercise name"}
            error={nameError}
            changeValue={setName}
          />
          <Input
            label={"Video link"}
            value={videoLink}
            placeholder={"Video link"}
            changeValue={setVideoLink}
          />
          <ButtonSelection
            label="Weight exercise?"
            options={["Yes", "No"]}
            selection={isWeightExercise ? "Yes" : "No"}
            onSelect={(value: string) => {
              setIsWeightExercise(value === "Yes");
            }}
          />
          <ButtonSelection
            label="Bilateral (left & right)?"
            options={["Yes", "No"]}
            selection={bilateral ? "Yes" : "No"}
            onSelect={(value: string) => {
              setBilateral(value === "Yes");
            }}
          />
          <IncrementDecrement
            label={"Target Rep"}
            value={Number(targetRep) || 0}
            nonZero
            fullWidth
            updateValue={(v) => setTargetRep(String(v))}
          />
          <IncrementDecrement
            label={"Target Set"}
            value={Number(targetSet) || 0}
            nonZero
            fullWidth
            updateValue={(v) => setTargetSet(String(v))}
          />
          <IncrementDecrement
            label={"Rest"}
            value={Number(rest) || 0}
            unit={"s"}
            nonZero
            fullWidth
            updateValue={(v) => setRest(String(v))}
          />

          <CollapsibleSection label="Advanced settings">
            <MultiSelect
              label={"Supersets"}
              selected={supersets}
              options={Object.keys(sourceData.supersets ?? {})}
              onChange={setSupersets}
              placeholder="Select supersets"
            />
            <div ref={tagFieldRef}>
              <TagInput label={"Tags"} list={tags} options={[]} updateList={setTags} />
            </div>
            <ExercisePicker
              label={"Alternatives"}
              selected={alternatives}
              options={Object.keys(sourceData.exercises ?? {}).filter(
                (n) => n !== name
              )}
              onChange={setAlternatives}
              onCreateExercise={setNewAlternative}
              placeholder="Select an alternative exercise"
              emptyMessage="No alternatives added yet"
            />
          </CollapsibleSection>

          <SavedStatus show={saved} />
          {type === "edit" ? (
            <FormButtons onDone={handleClose} />
          ) : (
            <FormButtons onCancel={closeForm} />
          )}
        </form>
    </Modal>

    {/* Outside this <form> so the new exercise's submit doesn't bubble here. */}
    {newAlternative !== null && (
      <ExerciseForm
        data={{ name: newAlternative } as any}
        type="add"
        closeForm={() => setNewAlternative(null)}
        onCreated={(exercise) =>
          setAlternatives((current) => (current.includes(exercise) ? current : [...current, exercise]))
        }
      />
    )}
    </>
  );
};
