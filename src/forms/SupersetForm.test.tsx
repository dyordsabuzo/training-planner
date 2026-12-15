import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import SourceDataContext from "../context/SourceDataContext";
import { SupersetForm } from "./SupersetForm";

// The guide reads Firestore via react-query; not under test here.
vi.mock("../components/guide/TrainingGuideButton", () => ({ TrainingGuideButton: () => null }));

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
  supersets: { Legs: { id: "ss1", name: "Legs", exercises: ["Squat", "Shared"], sessions: [] } },
  exercises: {
    Squat: { id: "e1", name: "Squat" },
    Shared: { id: "e2", name: "Shared", linked: { ownerName: "Org B" } },
    ...extraExercises,
  },
  sessions: {},
};

const renderForm = () => {
  const closeForm = vi.fn();
  const addExercise = vi.fn();
  const editSuperset = vi.fn();
  render(
    <SourceDataContext.Provider value={{ sourceData, editSuperset, updateExercise: vi.fn(), addExercise } as any}>
      <SupersetForm data={sourceData.supersets.Legs as any} entryType="edit" closeForm={closeForm} />
    </SourceDataContext.Provider>
  );
  return { closeForm, addExercise, editSuperset };
};

describe("SupersetForm opening an exercise", () => {
  afterEach(cleanup);

  it("opens an exercise on top and comes back to the superset when it closes", () => {
    const { closeForm } = renderForm();
    expect(screen.queryByRole("button", { name: "Open exercise Shared" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open exercise Squat" }));
    expect(screen.getByLabelText("Exercise Name")).toBeTruthy();
    // Escape closes only the modal on top.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByLabelText("Exercise Name")).toBeNull();
    expect(screen.getByLabelText("Superset Name")).toBeTruthy();
    expect(closeForm).not.toHaveBeenCalled();
  });

  it("keeps the exercise when it's renamed in its modal", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Open exercise Squat" }));
    fireEvent.change(screen.getByLabelText("Exercise Name"), { target: { value: "Back squat" } });
    fireEvent.submit(screen.getByLabelText("Exercise Name").closest("form")!);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getAllByText("Back squat").length).toBeGreaterThan(0);
  });
});

describe("SupersetForm creating an exercise", () => {
  afterEach(cleanup);

  it("creates a new exercise on top and adds it to the superset", () => {
    const { closeForm, addExercise } = renderForm();
    createFromDropdown("Exercises", "Goblet squat");
    // The add form is pre-filled with the search text.
    expect((screen.getByLabelText("Exercise Name") as HTMLInputElement).value).toBe("Goblet squat");
    fireEvent.submit(screen.getByLabelText("Exercise Name").closest("form")!);
    expect(addExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Goblet squat" }));
    expect(screen.queryByLabelText("Exercise Name")).toBeNull();
    expect(screen.getAllByText("Goblet squat").length).toBeGreaterThan(0);
    expect(closeForm).not.toHaveBeenCalled();
  });
});

describe("SupersetForm autosave", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("saves changes on its own and on Done, with no Save button", async () => {
    vi.useFakeTimers();
    const { editSuperset, closeForm } = renderForm();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Superset Name"), { target: { value: "Leg day" } });
    expect(editSuperset).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(800));
    expect(editSuperset).toHaveBeenLastCalledWith(expect.objectContaining({ id: "ss1", name: "Leg day" }));

    fireEvent.change(screen.getByLabelText("Superset Name"), { target: { value: "Leg day 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(editSuperset).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Leg day 2" }));
    expect(closeForm).toHaveBeenCalled();
  });

  it("doesn't save or close with a name that's taken", () => {
    const { editSuperset, closeForm } = renderForm();
    (sourceData.supersets as any).Arms = { id: "ss2", name: "Arms" };
    fireEvent.change(screen.getByLabelText("Superset Name"), { target: { value: "Arms" } });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByText("A superset with this name already exists.")).toBeTruthy();
    expect(editSuperset).not.toHaveBeenCalled();
    expect(closeForm).not.toHaveBeenCalled();
    delete (sourceData.supersets as any).Arms;
  });
});
