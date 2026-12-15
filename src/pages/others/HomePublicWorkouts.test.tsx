import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { callFunction } from "../../common/firebase";
import AuthContext from "../../context/AuthContext";
import SourceDataContext from "../../context/SourceDataContext";
import { HomePublicWorkouts } from "./HomePublicWorkouts";

vi.mock("../../common/firebase", () => ({ callFunction: vi.fn() }));

const item = (id: string, name: string) => ({
  collection: "sessions",
  id,
  orgId: "o1",
  name,
  tags: [],
  orgName: "Club",
  summary: { exercises: 3 },
});

let items: any[] = [];
let sourceData: any = {};
let preview: any = {};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  items = [item("s1", "Core sequence"), item("s2", "Arm day")];
  sourceData = {};
  preview = {
    collection: "sessions",
    name: "Core sequence",
    units: [{ name: "Core", exercises: ["Plank"], sets: 3, reps: 10 }],
    publicLinkToken: "tok",
  };
  vi.mocked(callFunction).mockImplementation(async (name: string) =>
    name === "listPublicCatalog" ? { items } : preview
  );
});
afterEach(cleanup);

const renderHome = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={{ activeOrgId: "mine" } as any}>
        <SourceDataContext.Provider value={{ sourceData } as any}>
          <MemoryRouter initialEntries={["/home"]}>
            <Routes>
              <Route path="/home" element={<HomePublicWorkouts />} />
              <Route path="/training-planner/public/o1/tok" element={<p>public run page</p>} />
            </Routes>
          </MemoryRouter>
        </SourceDataContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );

describe("HomePublicWorkouts", () => {
  it("lists public workouts and starts one without sign-up buttons", async () => {
    renderHome();
    fireEvent.click(await screen.findByText("Core sequence"));
    fireEvent.click(await screen.findByRole("button", { name: "Start workout" }));
    expect(await screen.findByText("public run page")).toBeTruthy();
  });

  it("shows no sign-up for a workout without a public link", async () => {
    preview = { ...preview, name: "Arm day", publicLinkToken: undefined };
    renderHome();
    fireEvent.click(await screen.findByText("Arm day"));
    expect(await screen.findByText("Preview only: this workout can't be started from here.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sign up|create an account/i })).toBeNull();
  });

  it("leaves out workouts the user already has", async () => {
    items = [item("s1", "Core sequence"), item("s2", "Arm day"), item("s3", "Leg day"), { ...item("s4", "Own day"), orgId: "mine" }];
    sourceData = {
      sessions: {
        "Core sequence · Club": { id: "x1", linked: { orgId: "o1", srcId: "s1" } },
        "Arm day": { id: "x2", source: { orgId: "o1", id: "s2" } },
        "Own day": { id: "s4" },
      },
    };
    renderHome();
    expect(await screen.findByText("Leg day")).toBeTruthy();
    expect(screen.queryByText("Core sequence")).toBeNull();
    expect(screen.queryByText("Arm day")).toBeNull();
    expect(screen.queryByText("Own day")).toBeNull();
  });

  it("hides the panel when the user already has every workout", async () => {
    items = [item("s1", "Core sequence")];
    sourceData = { sessions: { "Core sequence": { id: "x1", source: { orgId: "o1", id: "s1" } } } };
    const { container } = renderHome();
    await vi.waitFor(() => expect(callFunction).toHaveBeenCalled());
    await vi.waitFor(() => expect(container.textContent).toBe(""));
  });

  it("shows nothing when there are no public workouts", async () => {
    items = [];
    const { container } = renderHome();
    await vi.waitFor(() => expect(callFunction).toHaveBeenCalled());
    await vi.waitFor(() => expect(container.textContent).toBe(""));
  });
});
