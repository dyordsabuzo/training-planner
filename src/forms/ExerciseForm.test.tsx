import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import SourceDataContext from "../context/SourceDataContext";
import { ExerciseForm } from "./ExerciseForm";

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

// The dropdown's search (and so "Create new exercise") shows with more than 7 options.
const extraExercises = Object.fromEntries(
  ["A", "B", "C", "D", "E", "F", "G", "H"].map((l, i) => [`Move ${l}`, { id: `x${i}`, name: `Move ${l}` }])
);

// Opens the exercise dropdown under `label`, searches for `name` and picks Create new exercise.
const createFromDropdown = (label: string, name: string) => {
  const trigger = screen.getByText(label).parentElement!.querySelector('[aria-haspopup="listbox"]')!;
  fireEvent.click(trigger);
  fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Create new exercise" }));
};

const sourceData = {
  exercises: { Squat: { id: "e1", name: "Squat", alternatives: [] }, ...extraExercises },
  supersets: {},
};

describe("ExerciseForm alternatives", () => {
  afterEach(cleanup);

  it("creates a new exercise on top and adds it as an alternative", () => {
    const addExercise = vi.fn();
    const updateExercise = vi.fn();
    const closeForm = vi.fn();
    render(
      <SourceDataContext.Provider value={{ sourceData, addExercise, updateExercise } as any}>
        <ExerciseForm data={sourceData.exercises.Squat as any} type="edit" closeForm={closeForm} />
      </SourceDataContext.Provider>
    );
    fireEvent.click(screen.getByText("Advanced settings"));
    createFromDropdown("Alternatives", "Goblet squat");
    // Both forms label their name field the same way, so find them by placeholder.
    const names = screen.getAllByPlaceholderText("Exercise name") as HTMLInputElement[];
    expect(names[1].value).toBe("Goblet squat");
    fireEvent.submit(names[1].closest("form")!);
    expect(addExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Goblet squat" }));
    expect(screen.getAllByPlaceholderText("Exercise name")).toHaveLength(1);
    expect(closeForm).not.toHaveBeenCalled();

    fireEvent.submit(screen.getByLabelText("Exercise Name").closest("form")!);
    expect(updateExercise).toHaveBeenCalledWith(expect.objectContaining({ alternatives: ["Goblet squat"] }));
  });
});

describe("ExerciseForm autosave", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("saves an existing exercise on its own, sentence-casing the name", async () => {
    vi.useFakeTimers();
    const updateExercise = vi.fn();
    const onSaved = vi.fn();
    render(
      <SourceDataContext.Provider value={{ sourceData, updateExercise } as any}>
        <ExerciseForm data={sourceData.exercises.Squat as any} type="edit" closeForm={vi.fn()} onSaved={onSaved} />
      </SourceDataContext.Provider>
    );
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Exercise Name"), { target: { value: "back SQUAT" } });
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(updateExercise).toHaveBeenCalledWith(expect.objectContaining({ id: "e1", name: "Back squat" }));
    expect(onSaved).toHaveBeenCalledWith("Back squat");
    // The field keeps what was typed while editing.
    expect((screen.getByLabelText("Exercise Name") as HTMLInputElement).value).toBe("back SQUAT");
  });
});
