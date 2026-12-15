

import React, { useCallback, useContext, useRef, useState } from "react";
import SourceDataContext from "../context/SourceDataContext";

import { FormButtons } from "./FormButtons";
import { useAutosave } from "./useAutosave";
import { ExerciseForm } from "./ExerciseForm";
import { OpenItemPill } from "./OpenItemPill";
import { ExercisePicker } from "./ExercisePicker";
import { SavedStatus, useSavedFlag } from "./SavedStatus";

import { findDuplicateName } from "../common/nameValidation";
import { toStringArray } from "../common/utils";
import { Input, MultiSelect, IncrementDecrement, TagInput, ButtonSelection, Modal } from "@dyordsabuzo/ui-components";
import { TrainingGuideButton } from "../components/guide/TrainingGuideButton";

type FormData = {
  id?: string;
  name?: string;
  sessions?: string[];
  tags?: string[];
  exercises?: [];
  rest?: string;
  targetRep?: string;
  targetSet?: string;
  targetTime?: string;
  type: "Rep-based" | "Time-based" | null;
};

type Props = {
  data: FormData | null;
  entryType: string;
  closeForm: () => void;
  // Called with the saved name after an edit, so callers can follow a rename.
  onSaved?: (name: string) => void;
};

export const SupersetForm = ({ data, entryType, closeForm, onSaved }: Props) => {
  // Frozen at open: callers may pass a live lookup by name, which goes
  // undefined after a rename is saved and would lose the id.
  const [formData] = useState(data);

  const id = formData?.id ?? "";
  const [name, setName] = useState(formData?.name ?? "");
  const [nameError, setNameError] = useState<string>();
  const [sessions, setSessions] = useState<string[]>(toStringArray(formData?.sessions));
  const [exercises, setExercises] = useState<string[]>(
    toStringArray(formData?.exercises)
  );

  const [rest, setRest] = useState<string>(formData?.rest ?? "");
  const [tags, setTags] = useState(toStringArray(formData?.tags));
  const [type, setType] = useState<string>(formData?.type ?? "Rep-based");

  const [targetRep, setTargetRep] = useState(formData?.targetRep ?? "");
  const [targetSet, setTargetSet] = useState<string>(formData?.targetSet ?? "");
  const [targetTime, setTargetTime] = useState<string>(
    formData?.targetTime ?? ""
  );
  const [saved, markSaved] = useSavedFlag([name, sessions, exercises, rest, tags, type, targetRep, targetSet, targetTime]);

  const sourceDataContext = useContext(SourceDataContext);
  const sourceData: any = sourceDataContext.sourceData;
  const exerciseOptions = Object.keys(sourceData.exercises ?? {});
  const sessionOptions = Object.keys(sourceData.sessions ?? {});

  // Exercise opened on top of this form (data captured at open, so a rename
  // can't remount it); closing it comes back here.
  const [openedExercise, setOpenedExercise] = useState<{ name: string; data: any } | null>(null);
  // Name to pre-fill in the add-exercise form opened on top (null when closed).
  const [newExercise, setNewExercise] = useState<string | null>(null);
  const openExercise = (exercise: string) => {
    const data = sourceData.exercises?.[exercise];
    if (data && !data.linked) setOpenedExercise({ name: exercise, data });
  };
  // Follows a rename saved in the exercise modal, so the superset keeps it.
  const followExerciseRename = (from: string, to: string) => {
    if (from === to) return;
    setExercises((current) => current.map((n) => (n === from ? to : n)));
    setOpenedExercise((current) => (current ? { ...current, name: to } : current));
  };

  const fields = () => ({ name, sessions, exercises, tags, rest, type, targetRep, targetSet, targetTime });

  // Valid name (not taken), shown as an error otherwise.
  const checkName = () => {
    const taken = !!findDuplicateName(sourceData.supersets, name, id);
    setNameError(taken ? "A superset with this name already exists." : undefined);
    return !taken;
  };

  // An existing superset saves on its own, like the session form. Off once
  // it's deleted, so closing doesn't write it back.
  const deleted = useRef(false);
  const saveEdit = () => {
    if (deleted.current || !checkName()) return false;
    sourceDataContext.editSuperset({ id, ...fields() });
    onSaved?.(name);
    markSaved();
    return true;
  };
  const flush = useAutosave(JSON.stringify(fields()), saveEdit, entryType === "edit");

  // Stable for Modal (it refocuses whenever onClose changes). Escape is
  // ignored here while the exercise modal is open on top. Closing an
  // existing superset saves what's left first (and stays open on a bad name).
  const closeRef = useRef(closeForm);
  closeRef.current = () => {
    if (openedExercise || newExercise !== null) return;
    if (entryType === "edit" && !deleted.current) {
      if (!checkName()) return;
      flush();
    }
    closeForm();
  };
  const handleClose = useCallback(() => closeRef.current(), []);

  const handleDelete = () => {
    deleted.current = true;
    sourceDataContext.deleteSuperset(formData);
    closeForm();
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (entryType === "edit") {
      flush();
      return;
    }

    if (!checkName()) return;
    sourceDataContext.addSuperset(fields());
    closeForm();
  };

  return (
    <>
    <Modal
      title={entryType === "add" ? "Add superset" : "Superset"}
      isOpen={true}
      onClose={handleClose}
      size="lg"
    >
        <form onSubmit={handleSubmit} className={`flex flex-col gap-4`}>
          <Input
            label={"Superset Name"}
            required
            value={name}
            placeholder={"Exercise name"}
            error={nameError}
            changeValue={setName}
          />
          <ExercisePicker
            label={"Exercises"}
            selected={exercises}
            options={exerciseOptions}
            onChange={setExercises}
            onCreateExercise={setNewExercise}
            renderItem={(exercise) =>
              sourceData.exercises?.[exercise] && !sourceData.exercises[exercise].linked ? (
                <OpenItemPill kind="exercise" name={exercise} onOpen={openExercise} />
              ) : (
                exercise
              )
            }
          />
          <ButtonSelection
            label="Superset type"
            options={["Rep-based", "Time-based"]}
            selection={type}
            onSelect={(value: string) => {
              setType(value);
            }}
          />
          <TrainingGuideButton />
          {/* Targets the superset runs with (plan week targets fill any left blank). */}
          {type === "Rep-based" && (
            <IncrementDecrement
              label={"Target Rep"}
              value={Number(targetRep) || 0}
              nonZero
              fullWidth
              updateValue={(v) => setTargetRep(String(v))}
            />
          )}
          {type === "Time-based" && (
            <IncrementDecrement
              label={"Target Time"}
              value={Number(targetTime) || 0}
              unit={"s"}
              nonZero
              fullWidth
              updateValue={(v) => setTargetTime(String(v))}
            />
          )}
          <IncrementDecrement
            label={"Target Set"}
            value={Number(targetSet) || 0}
            nonZero
            fullWidth
            updateValue={(v) => setTargetSet(String(v))}
          />
          <MultiSelect
            label={"Linked sessions"}
            selected={sessions}
            options={sessionOptions}
            onChange={setSessions}
            placeholder="Select sessions"
          />
          <IncrementDecrement
            label={"Rest time"}
            value={Number(rest) || 0}
            unit={"s"}
            nonZero
            fullWidth
            updateValue={(v) => setRest(String(v))}
          />
          <TagInput
            key={"tags"}
            label={"Tags"}
            list={tags}
            options={[]}
            updateList={setTags}
          />

          <SavedStatus show={saved} />
          {entryType === "edit" ? (
            <FormButtons onDone={handleClose} onDelete={handleDelete} />
          ) : (
            <FormButtons onCancel={closeForm} />
          )}
        </form>
    </Modal>

    {/* Outside the superset <form> so its submit doesn't bubble to handleSubmit. */}
    {newExercise !== null && (
      <ExerciseForm
        data={{ name: newExercise } as any}
        type="add"
        closeForm={() => setNewExercise(null)}
        onCreated={(exercise) =>
          setExercises((current) => (current.includes(exercise) ? current : [...current, exercise]))
        }
      />
    )}
    {openedExercise && (
      <ExerciseForm
        key={`exercise-${openedExercise.data.id}`}
        data={openedExercise.data}
        type="edit"
        closeForm={() => setOpenedExercise(null)}
        onSaved={(saved) => followExerciseRename(openedExercise.name, saved)}
      />
    )}
    </>
  );
};
