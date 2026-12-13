

import React, { useContext, useState } from "react";
import SourceDataContext from "../context/SourceDataContext";

import { FormButtons } from "./FormButtons";
import { SavedStatus, useSavedFlag } from "./SavedStatus";

import { findDuplicateName } from "../common/nameValidation";
import { toStringArray } from "../common/utils";
import { Input, MultiSelect, ReorderableSelect, IncrementDecrement, CollapsibleSection, TagInput, ButtonSelection, Modal } from "@dyordsabuzo/ui-components";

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

  const handleDelete = () => {
    sourceDataContext.deleteSuperset(formData);
    closeForm();
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (findDuplicateName(sourceData.supersets, name, id)) {
      setNameError("A superset with this name already exists.");
      return;
    }
    setNameError(undefined);

    if (entryType === "add") {
      sourceDataContext.addSuperset({
        name,
        sessions,
        exercises,
        tags,
        rest,
        type,
        targetRep,
        targetSet,
        targetTime,
      });
      closeForm();
    }

    if (entryType === "edit") {
      sourceDataContext.editSuperset({
        id,
        name,
        sessions,
        exercises,
        tags,
        rest,
        type,
        targetRep,
        targetSet,
        targetTime,
      });
      onSaved?.(name);
      markSaved();
    }
  };

  return (
    <Modal
      title={entryType === "add" ? "Add superset" : "Superset"}
      isOpen={true}
      onClose={closeForm}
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
          <ReorderableSelect
            label={"Exercises"}
            selected={exercises}
            options={exerciseOptions}
            onChange={setExercises}
            placeholder="Select an exercise to add"
            emptyMessage="No exercises added yet"
          />
          <ButtonSelection
            label="Superset type"
            options={["Rep-based", "Time-based"]}
            selection={type}
            onSelect={(value: string) => {
              setType(value);
            }}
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

          <CollapsibleSection label="Advanced settings">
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
          </CollapsibleSection>

          <SavedStatus show={saved} />
          <FormButtons onCancel={closeForm} onDelete={entryType === "edit" ? handleDelete : undefined} />
        </form>
    </Modal>
  );
};
