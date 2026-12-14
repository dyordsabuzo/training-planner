import { ReactNode } from "react";
import { ReorderableList, SingleSelect } from "@dyordsabuzo/ui-components";

type Props = {
  label: string;
  selected: string[];
  options: string[];
  onChange: (exercises: string[]) => void;
  // Opens the add-exercise form, pre-filled with the dropdown's search text.
  onCreateExercise: (name: string) => void;
  renderItem?: (exercise: string) => ReactNode;
  placeholder?: string;
  emptyMessage?: string;
};

// Exercise list with the same controls as a session exercise group: a
// searchable dropdown that offers "Create new exercise" when nothing matches
// (the search shows once there are more than 7 options), and the reorderable
// list of what's picked.
export const ExercisePicker = ({
  label,
  selected,
  options,
  onChange,
  onCreateExercise,
  renderItem,
  placeholder = "Select an exercise to add",
  emptyMessage = "No exercises added yet",
}: Props) => (
  <div className="flex flex-col gap-2">
    <SingleSelect
      label={label}
      options={options.filter((name) => !selected.includes(name))}
      selected=""
      onChange={(exercise) => onChange([...selected, exercise])}
      placeholder={placeholder}
      onCreate={(query: string) => onCreateExercise(query)}
      createLabel="Create new exercise"
    />
    <ReorderableList
      items={selected}
      onReorder={onChange}
      onRemove={(exercise) => onChange(selected.filter((name) => name !== exercise))}
      renderItem={renderItem}
      emptyMessage={emptyMessage}
    />
  </div>
);
