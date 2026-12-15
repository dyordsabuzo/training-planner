import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveMutate = vi.fn(() => Promise.resolve());
const removeMutate = vi.fn();
let goals: any[] = [];

vi.mock("../common/trainingGoals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../common/trainingGoals")>()),
  useTrainingGoals: () => ({
    goals,
    isLoading: false,
    error: null,
    save: { mutateAsync: saveMutate, isPending: false },
    remove: { mutate: removeMutate },
  }),
}));

import { TrainingGuidePage } from "./TrainingGuidePage";
import { TrainingGuideButton } from "../components/guide/TrainingGuideButton";

const endurance = {
  id: "g1",
  name: "Muscular endurance",
  reps: { kind: "min", min: 12 },
  sets: { kind: "range", min: 2, max: 3 },
  load: { basis: "1rm", range: { kind: "max", max: 67 } },
  rest: { kind: "max", max: 30 },
  notes: "",
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  goals = [];
  saveMutate.mockClear();
  removeMutate.mockClear();
});
afterEach(cleanup);

// Controls inside one variable's box (Reps, Sets, Load, Rest).
const box = (title: string) => within(screen.getByText(title, { selector: "legend" }).closest("fieldset")!);
const type = (title: string, label: string, value: string) =>
  fireEvent.change(box(title).getByLabelText(label), { target: { value } });
const addGoal = (name: string) => {
  render(<TrainingGuidePage />);
  fireEvent.click(screen.getByRole("button", { name: "Add goal" }));
  fireEvent.change(screen.getByPlaceholderText("e.g. Muscular endurance"), { target: { value: name } });
};
const saved = (input: object) =>
  vi.waitFor(() =>
    expect(saveMutate).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining(input) }))
  );

describe("TrainingGuidePage", () => {
  it("shows the fields each type needs and saves them", async () => {
    addGoal("Strength");
    // Range (default): both bounds.
    type("Reps", "Minimum", "1");
    type("Reps", "Maximum", "6");
    // Minimum: only the minimum field.
    type("Sets", "Type", "min");
    expect(box("Sets").queryByLabelText("Maximum")).toBeNull();
    type("Sets", "Minimum", "3");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() =>
      expect(saveMutate).toHaveBeenCalledWith({
        id: undefined,
        input: {
          name: "Strength",
          reps: { kind: "range", min: 1, max: 6 },
          sets: { kind: "min", min: 3 },
          notes: "",
        },
      })
    );
  });

  it("shows only the maximum for a maximum and checks a range's order", async () => {
    addGoal("Power");
    type("Reps", "Minimum", "8");
    type("Reps", "Maximum", "5");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Reps: Minimum can't be more than maximum");
    type("Reps", "Type", "max");
    expect(box("Reps").queryByLabelText("Minimum")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved({ reps: { kind: "max", max: 5 } });
  });

  it("chooses how load is measured from a dropdown, then its range", async () => {
    addGoal("Aerobic");
    type("Load", "Measured as", "hrmax");
    type("Load", "Type", "max");
    type("Load", "Maximum (%)", "70");
    type("Rest", "Type", "ratio");
    expect(box("Rest").queryByLabelText("Minimum (s)")).toBeNull();
    type("Rest", "Work", "1");
    type("Rest", "Rest", "2");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved({
      load: { basis: "hrmax", range: { kind: "max", max: 70 } },
      rest: { kind: "ratio", work: 1, rest: 2 },
    });
  });

  it("offers a note in Load's type too", async () => {
    addGoal("Hypertrophy");
    type("Load", "Type", "note");
    expect(box("Load").queryByLabelText("Minimum (%)")).toBeNull();
    type("Load", "Note", "Moderate");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved({ load: { basis: "1rm", range: { kind: "note", note: "Moderate" } } });
  });

  it("takes no numbers for bodyweight at max effort", async () => {
    addGoal("Plyo");
    type("Load", "Measured as", "bodyweight");
    expect(box("Load").queryByLabelText("Type")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved({ load: { basis: "bodyweight" } });
  });

  it("takes a note instead of numbers", async () => {
    addGoal("Endurance");
    type("Reps", "Type", "note");
    expect(box("Reps").queryByLabelText("Minimum")).toBeNull();
    type("Reps", "Note", "As many as possible");
    type("Load", "Measured as", "note");
    type("Load", "Note", "Light");
    type("Rest", "Type", "note");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // A note type left empty is simply not set.
    await saved({ reps: { kind: "note", note: "As many as possible" }, load: { basis: "note", note: "Light" } });
    expect((saveMutate.mock.calls as any)[0][0].input.rest).toBeUndefined();
  });

  it("takes multi-line notes and shows their line breaks", async () => {
    addGoal("Endurance");
    const notes = screen.getByLabelText("Notes");
    expect(notes.tagName).toBe("TEXTAREA");
    fireEvent.change(notes, { target: { value: "Circuit style\nKeep moving" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await saved({ notes: "Circuit style\nKeep moving" });
    cleanup();
    goals = [{ ...endurance, notes: "Circuit style\nKeep moving" }];
    render(<TrainingGuidePage />);
    const shown = screen.getByText(/Circuit style/);
    expect(shown.textContent).toBe("Circuit style\nKeep moving");
    expect(shown.className).toContain("whitespace-pre-line");
  });

  it("keeps focus in a field while typing", () => {
    addGoal("Focus");
    const min = box("Reps").getByLabelText("Minimum") as HTMLInputElement;
    min.focus();
    fireEvent.change(min, { target: { value: "1" } });
    fireEvent.change(min, { target: { value: "12" } });
    expect(document.activeElement).toBe(min);
  });

  it("requires a goal name and rejects duplicates", async () => {
    goals = [endurance];
    addGoal("");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Goal is required");
    fireEvent.change(screen.getByPlaceholderText("e.g. Muscular endurance"), {
      target: { value: "muscular ENDURANCE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("A goal with this name already exists");
    expect(saveMutate).not.toHaveBeenCalled();
  });

  it("lists goals and deletes after confirming", () => {
    goals = [endurance];
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<TrainingGuidePage />);
    expect(screen.getByText("12+")).toBeTruthy();
    expect(screen.getByText("2–3")).toBeTruthy();
    expect(screen.getByText("≤ 67% 1RM")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete Muscular endurance" }));
    expect(removeMutate).toHaveBeenCalledWith("g1");
  });
});

describe("TrainingGuideButton", () => {
  it("is hidden when there are no goals", () => {
    render(<TrainingGuideButton />);
    expect(screen.queryByRole("button", { name: "Training guide" })).toBeNull();
  });

  it("opens the guide and Escape closes only the guide", () => {
    goals = [endurance];
    const parentEscape = vi.fn();
    document.addEventListener("keydown", parentEscape);
    render(<TrainingGuideButton />);
    fireEvent.click(screen.getByRole("button", { name: "Training guide" }));
    expect(screen.getByText("≤ 30 s")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("≤ 30 s")).toBeNull();
    expect(parentEscape).not.toHaveBeenCalled();
    document.removeEventListener("keydown", parentEscape);
  });
});
