import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import SessionContext from "../../context/SessionContext";
import SourceDataContext from "../../context/SourceDataContext";
import { ExercisePage } from "./ExercisePage";

// Confetti needs a real canvas.
vi.mock("../others/Celebration", () => ({ Celebration: () => null }));

beforeAll(() => {
  window.scrollTo = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as any;
});

const sessionData = () => ({
  session: "Day A",
  supersets: {
    "unit-0": {
      name: "Legs",
      kind: "group",
      type: "Rep-based",
      measured: true,
      targetSet: 3,
      targetRep: 8,
      rest: 60,
      exercises: [{ exercise: { name: "Squat" }, targetWeight: 60 }],
    },
  },
});

const renderRun = (limitedRun: boolean, data: any = sessionData()) =>
  render(
    <MemoryRouter>
      <SessionContext.Provider value={{ sessionData: data, exitPath: "/", limitedRun } as any}>
        <ExercisePage />
      </SessionContext.Provider>
    </MemoryRouter>
  );

describe("skipping the last group", () => {
  afterEach(cleanup);

  it("reaches the finish screen and saves the sets already logged", async () => {
    const saveRun = vi.fn();
    render(
      <MemoryRouter>
        <SessionContext.Provider value={{ sessionData: sessionData(), exitPath: "/", saveRun, saveProgress: vi.fn() } as any}>
          <ExercisePage />
        </SessionContext.Provider>
      </MemoryRouter>
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    // Past the rest timer, so the group is what's left to skip.
    fireEvent.click(screen.getByRole("button", { name: "Skip group" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /skip group|delete|confirm|yes/i }));
    expect(await screen.findByRole("button", { name: "Finish workout" })).toBeTruthy();
    expect(saveRun).toHaveBeenCalledTimes(1);
    expect(Object.keys(saveRun.mock.calls[0][0])).toEqual(["Legs"]);
  });
});

describe("rest timer", () => {
  afterEach(cleanup);

  it("counts the set just finished", () => {
    renderRun(false);
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.getByText("Completed 1 set of 3")).toBeTruthy();
  });
});

describe("ExercisePage limited run", () => {
  afterEach(cleanup);

  it("removes skipping and every way to change targets", () => {
    renderRun(true);
    expect(screen.queryByRole("button", { name: /skip/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /adjust/i })).toBeNull();
    expect(screen.queryByText("Tap to adjust")).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel session" })).toBeTruthy();
    expect(screen.getByText("60")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
  });

  it("asks visitors to time their own rest, with no timer, until they continue", () => {
    const { container } = renderRun(true);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("heading", { name: "Rest" })).toBeTruthy();
    expect(screen.getByText("Completed 1 set of 3")).toBeTruthy();
    expect(screen.getByText(/Time your own rest/)).toBeTruthy();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(container.querySelector("svg circle")).toBeNull();
    expect(container.querySelector(".animate-slide-up")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.queryByRole("heading", { name: "Rest" })).toBeNull();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("fills a bar for each completed set", () => {
    renderRun(true);
    const bars = () => screen.getByRole("img", { name: /sets completed/ }).getAttribute("aria-label");
    expect(bars()).toBe("0 of 3 sets completed");
    expect(screen.getByRole("img", { name: /sets completed/ }).children).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(bars()).toBe("1 of 3 sets completed");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(bars()).toBe("1 of 3 sets completed");
  });

  it.each([undefined, "", 0])("runs 3 sets when sets are %j", (targetSet) => {
    const data = sessionData();
    data.supersets["unit-0"].targetSet = targetSet as any;
    renderRun(true, data);
    expect(screen.getByRole("img", { name: "0 of 3 sets completed" })).toBeTruthy();
    expect(screen.getByText("of 3")).toBeTruthy();
  });

  it("keeps the controls on a normal run", () => {
    renderRun(false);
    expect(screen.getByRole("button", { name: /Tap to adjust sets/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip exercise" })).toBeTruthy();
  });
});

const unit = (name: string, extra: object = {}) => ({
  name,
  key: name,
  kind: "group",
  type: "Rep-based",
  measured: false,
  targetSet: 1,
  targetRep: 8,
  exercises: [{ exercise: { name: `${name} move` }, targetWeight: 0 }],
  ...extra,
});

const renderWith = (data: any, extra: object = {}) =>
  render(
    <MemoryRouter>
      <SessionContext.Provider value={{ sessionData: data, exitPath: "/", saveProgress: vi.fn(), ...extra } as any}>
        <ExercisePage />
      </SessionContext.Provider>
    </MemoryRouter>
  );

describe("warm-up random pick", () => {
  afterEach(cleanup);

  const warmup = () => ({
    session: "Day A",
    supersets: {
      "Warm-up": unit("Warm-up", {
        exercises: ["A", "B", "C", "D", "E", "F"].map((name) => ({ exercise: { name }, targetWeight: 0 })),
      }),
    },
  });

  it("runs 4 random exercises when chosen", () => {
    renderWith(warmup());
    fireEvent.click(screen.getByRole("button", { name: "Do these 4" }));
    expect(screen.getByText("Exercise 1 of 4")).toBeTruthy();
  });

  it("keeps the full list when chosen", () => {
    renderWith(warmup());
    fireEvent.click(screen.getByRole("button", { name: "Full list (6)" }));
    expect(screen.getByText("Exercise 1 of 6")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Do these 4" })).toBeNull();
  });

  it("isn't offered for short warm-ups", () => {
    renderWith({ session: "Day A", supersets: { "Warm-up": unit("Warm-up") } });
    expect(screen.queryByRole("button", { name: "Do these 4" })).toBeNull();
  });
});

describe("priority groups", () => {
  afterEach(cleanup);

  const data = () => ({
    session: "Day A",
    supersets: { Main: unit("Main", { priority: true }), Extra: unit("Extra"), Core: unit("Core") },
  });

  it("offers to complete the workout once priority groups are done", async () => {
    const saveRun = vi.fn();
    renderWith(data(), { saveRun });
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.getByText("All priority groups done")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Complete workout" }));
    expect(await screen.findByRole("button", { name: "Finish workout" })).toBeTruthy();
    expect(saveRun).toHaveBeenCalledTimes(1);
    expect(saveRun.mock.calls[0][1]).toBeUndefined();
  });

  it("continues with optional groups and doesn't ask again", () => {
    renderWith(data(), { saveRun: vi.fn() });
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Continue optional groups" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.queryByText("All priority groups done")).toBeNull();
    expect(screen.getByRole("button", { name: /^Next/ })).toBeTruthy();
  });

  const mixed = () => ({
    session: "Day A",
    supersets: {
      Main: unit("Main", { priority: true }),
      Extra: unit("Extra"),
      Core: unit("Core", { priority: true }),
      Cool: unit("Cool"),
    },
  });

  it("offers to skip an optional group between priority ones", () => {
    renderWith(mixed(), { saveRun: vi.fn() });
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.queryByText("All priority groups done")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Skip Extra (optional)" }));
    expect(screen.getAllByText("Core").length).toBeGreaterThan(0);
    expect(screen.queryByText("Extra move")).toBeNull();
    // Only optional groups remain after Core.
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.getByText("All priority groups done")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Skip Cool/ })).toBeNull();
  });

  it("doesn't offer to skip a priority group", () => {
    renderWith({
      session: "Day A",
      supersets: { Extra: unit("Extra"), Main: unit("Main", { priority: true }) },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.queryByRole("button", { name: /\(optional\)$/ })).toBeNull();
  });

  it("doesn't prompt when no group is priority", () => {
    renderWith({ session: "Day A", supersets: { Extra: unit("Extra"), Core: unit("Core") } });
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.queryByText("All priority groups done")).toBeNull();
    expect(screen.queryByRole("button", { name: /\(optional\)$/ })).toBeNull();
  });
});

describe("cancelling the work timer", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("counts the set and moves to resting", async () => {
    vi.useFakeTimers();
    renderRun(false, {
      session: "Day A",
      supersets: {
        Core: {
          name: "Core",
          kind: "superset",
          type: "Time-based",
          measured: true,
          targetSet: 3,
          targetTime: 30,
          rest: 60,
          exercises: [{ exercise: { name: "Plank" }, targetWeight: 0 }],
        },
      },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    await act(() => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByText("IN PROGRESS")).toBeTruthy();

    fireEvent.click(screen.getByText("IN PROGRESS"));
    expect(screen.queryByRole("button", { name: "Finish now" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel timer" }));
    expect(screen.getByText("Completed 1 set of 3")).toBeTruthy();
  });
});

describe("time-based get ready countdown", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  const data = () => ({
    session: "Day A",
    supersets: {
      Core: {
        name: "Core",
        kind: "group",
        type: "Time-based",
        measured: true,
        targetSet: 1,
        targetTime: 30,
        exercises: [{ exercise: { name: "Plank" }, targetWeight: 0 }],
      },
    },
  });

  it("counts down before starting the exercise timer, and can be cancelled", async () => {
    vi.useFakeTimers();
    renderRun(false, data());
    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    expect(screen.getByText("GET READY")).toBeTruthy();
    expect(screen.queryByText("IN PROGRESS")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("GET READY")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: "Start" })[0]);
    await act(() => vi.advanceTimersByTimeAsync(5100));
    expect(screen.queryByText("GET READY")).toBeNull();
    expect(screen.getByText("IN PROGRESS")).toBeTruthy();
  });
});

describe("bilateral exercise", () => {
  afterEach(cleanup);

  const data = (leftRight: boolean) => ({
    session: "Day A",
    supersets: {
      Row: {
        name: "Row",
        kind: "group",
        type: "Rep-based",
        measured: true,
        targetSet: 3,
        targetRep: 10,
        leftRight,
        exercises: [{ exercise: { name: "Single-arm row", bilateral: true }, targetWeight: 0 }],
      },
    },
  });

  it("splits the target reps across left and right", () => {
    renderRun(true, data(false));
    expect(screen.getByText("5")).toBeTruthy();
    expect(screen.getByText(/Per side/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /left done/i })).toBeTruthy();
  });

  it("keeps the full target each side when the group is already left & right", () => {
    renderRun(true, data(true));
    expect(screen.getByText("10")).toBeTruthy();
    expect(screen.getByText(/Each side/)).toBeTruthy();
  });
});

describe("locked targets", () => {
  afterEach(cleanup);

  const renderLocked = (lockTargets: boolean) =>
    render(
      <MemoryRouter>
        <SourceDataContext.Provider value={{ sourceData: { sessions: { "Day A": { name: "Day A", lockTargets } } } } as any}>
          <SessionContext.Provider value={{ sessionData: sessionData(), exitPath: "/" } as any}>
            <ExercisePage />
          </SessionContext.Provider>
        </SourceDataContext.Provider>
      </MemoryRouter>
    );

  it("shows targets without any way to change them, but keeps skipping", () => {
    renderLocked(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Tap to adjust")).toBeNull();
    expect(screen.queryByRole("button", { name: /adjust sets/i })).toBeNull();
    expect(screen.getByText("60")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
    expect(screen.getByRole("button", { name: /skip exercise/i })).toBeTruthy();
  });

  it("shows BODYWEIGHT instead of a zero weight", () => {
    const data = sessionData();
    data.supersets["unit-0"].exercises[0].targetWeight = 0;
    render(
      <MemoryRouter>
        <SourceDataContext.Provider value={{ sourceData: { sessions: { "Day A": { name: "Day A", lockTargets: true } } } } as any}>
          <SessionContext.Provider value={{ sessionData: data, exitPath: "/" } as any}>
            <ExercisePage />
          </SessionContext.Provider>
        </SourceDataContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getByText("BODYWEIGHT")).toBeTruthy();
  });

  it("lets targets be changed when the session isn't locked", () => {
    renderLocked(false);
    expect(screen.getByRole("button", { name: /adjust sets/i })).toBeTruthy();
  });
});

describe("rest between groups", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  const group = (name: string) => ({
    name,
    kind: "group",
    type: "Rep-based",
    measured: false,
    targetSet: 1,
    targetRep: 5,
    exercises: [{ exercise: { name: `${name} move` }, targetWeight: 0 }],
  });
  const data = () => ({
    session: "Day A",
    supersets: { First: group("First"), Second: group("Second") },
  });
  const renderWithRest = (groupRest?: number) =>
    render(
      <MemoryRouter>
        <SourceDataContext.Provider value={{ sourceData: { sessions: { "Day A": { name: "Day A", groupRest } } } } as any}>
          <SessionContext.Provider value={{ sessionData: data(), exitPath: "/" } as any}>
            <ExercisePage />
          </SessionContext.Provider>
        </SourceDataContext.Provider>
      </MemoryRouter>
    );

  it("goes to the usual summary when no rest is set", () => {
    renderWithRest();
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.queryByText("RESTING")).toBeNull();
    expect(screen.getByRole("button", { name: "Next exercise group" })).toBeTruthy();
  });

  it("rests with the next group shown, then starts it", async () => {
    vi.useFakeTimers();
    renderWithRest(10);
    fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
    expect(screen.getByText("RESTING")).toBeTruthy();
    expect(screen.getByText("First finished")).toBeTruthy();
    expect(screen.getByText("Next exercise group after rest")).toBeTruthy();
    expect(screen.getAllByText("Second").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Skip rest · start Second" })).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(11000));
    expect(screen.queryByText("RESTING")).toBeNull();
    expect(screen.getAllByText("Second move").length).toBeGreaterThan(0);
    expect(screen.queryByText("First finished")).toBeNull();
  });
});

describe("exercise video", () => {
  afterEach(cleanup);

  const data = () => {
    const d = sessionData();
    d.supersets["unit-0"].exercises[0].exercise = { name: "Squat", videoLink: "https://youtu.be/dQw4w9WgXcQ" } as any;
    return d;
  };
  const renderVideo = (autoPlayVideo: boolean) =>
    render(
      <MemoryRouter>
        <SourceDataContext.Provider
          value={{ sourceData: { sessions: { "Day A": { name: "Day A", lockTargets: true, autoPlayVideo } } } } as any}
        >
          <SessionContext.Provider value={{ sessionData: data(), exitPath: "/" } as any}>
            <ExercisePage />
          </SessionContext.Provider>
        </SourceDataContext.Provider>
      </MemoryRouter>
    );

  it("opens in the mini-player, keeping the targets on screen", () => {
    renderVideo(false);
    expect(screen.queryByRole("region", { name: "Squat video" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /watch video/i }));
    const panel = screen.getByRole("region", { name: "Squat video" });
    expect(panel.querySelector("iframe")?.getAttribute("src")).not.toContain("mute=1");
    expect(screen.getByText("60")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close video" }));
    expect(screen.queryByRole("region", { name: "Squat video" })).toBeNull();
  });

  it("auto-plays muted when the session asks for it", async () => {
    renderVideo(true);
    const panel = await screen.findByRole("region", { name: "Squat video" });
    expect(panel.querySelector("iframe")?.getAttribute("src")).toContain("mute=1");
  });
});

describe("prompt for targets", () => {
  afterEach(cleanup);

  const renderWith = (session: any) =>
    render(
      <MemoryRouter>
        <SourceDataContext.Provider value={{ sourceData: { sessions: { "Day A": { name: "Day A", ...session } } } } as any}>
          <SessionContext.Provider value={{ sessionData: sessionData(), exitPath: "/" } as any}>
            <ExercisePage />
          </SessionContext.Provider>
        </SourceDataContext.Provider>
      </MemoryRouter>
    );

  it("doesn't show the targets popup by default", () => {
    renderWith({});
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the targets popup before the exercise when the session asks for it", () => {
    renderWith({ promptTargets: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("never prompts when targets are locked", () => {
    renderWith({ promptTargets: true, lockTargets: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("exercise page tour", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const hidden = this.closest(".hidden") !== null;
      return { top: 100, left: 20, bottom: 140, right: 220, width: hidden ? 0 : 200, height: hidden ? 0 : 40 } as DOMRect;
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("opens by itself the first time, then only from the ? button", async () => {
    vi.useFakeTimers();
    renderRun(false);
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(screen.getByRole("dialog", { name: "Where you are" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip tour" }));
    expect(screen.queryByRole("dialog", { name: "Where you are" })).toBeNull();
    cleanup();

    renderRun(false);
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(screen.queryByRole("dialog", { name: "Where you are" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How this page works" }));
    expect(screen.getByRole("dialog", { name: "Where you are" })).toBeTruthy();
  });

  it("explains finishing a rep set with Done", async () => {
    renderRun(false);
    fireEvent.click(screen.getByRole("button", { name: "How this page works" }));
    let guard = 0;
    while (!screen.queryByRole("heading", { name: "Finish the set" }) && guard++ < 15) {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(screen.getByText(/Tap Done when you've finished/)).toBeTruthy();
  });
});
