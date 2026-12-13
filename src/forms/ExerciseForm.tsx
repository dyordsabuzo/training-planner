import React, { useContext, useRef, useState } from "react";

import SourceDataContext from "../context/SourceDataContext";

import { FormButtons } from "./FormButtons";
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

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (findDuplicateName(sourceData.exercises, name, id)) {
      setNameError("An exercise with this name already exists.");
      return;
    }
    setNameError(undefined);

    // Sentence case, not each-word capitalised — "bench PRESS" and "Bench
    // Press" both save as "Bench press".
    const savedName = toSentenceCase(name);

    // TagInput only commits a tag on Enter/Tab/comma, so text still typed in
    // its box would be lost on Save. Pick it up here.
    const pendingTag = tagFieldRef.current?.querySelector("input")?.value.trim() ?? "";
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    if (type === "add") {
      sourceDataContext.addExercise({
        name: savedName,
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
      onCreated?.(savedName);
      closeForm();
    }

    if (type === "edit") {
      sourceDataContext.updateExercise({
        id,
        name: savedName,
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
      onSaved?.(savedName);
      // Show what was stored: the sentence-cased name and any pending tag.
      setName(savedName);
      setTags(finalTags);
      markSaved(savedValues(savedName, finalTags));
    }
  };

  return (
    <Modal
      title={type === "add" ? "Add exercise" : "Exercise"}
      isOpen={true}
      onClose={closeForm}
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
            <MultiSelect
              label={"Alternatives"}
              selected={alternatives}
              options={Object.keys(sourceData.exercises ?? {}).filter(
                (n) => n !== name
              )}
              onChange={setAlternatives}
              placeholder="Select alternative exercises"
            />
          </CollapsibleSection>

          <SavedStatus show={saved} />
          <FormButtons onCancel={closeForm} />
        </form>
    </Modal>
  );
};
