import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router";
import SourceDataContext from "../context/SourceDataContext";
import SimulateSessionPage from "./SimulateSessionPage";

beforeAll(() => {
  window.scrollTo = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

const sourceData = (targetSet: string) => ({
  exercises: { Squat: { id: "e1", name: "Squat" } },
  supersets: { Legs: { id: "ss1", name: "Legs", exercises: ["Squat"], targetSet, targetRep: "8" } },
  sessions: { "Day A": { id: "s1", name: "Day A", supersets: ["Legs"], groups: [] } },
});

const page = (data: any) => (
  <MemoryRouter initialEntries={["/simulate/Day%20A"]}>
    <SourceDataContext.Provider value={{ sourceData: data } as any}>
      <Routes>
        <Route path="/simulate/:sessionName" element={<SimulateSessionPage />} />
      </Routes>
    </SourceDataContext.Provider>
  </MemoryRouter>
);

describe("SimulateSessionPage", () => {
  afterEach(cleanup);

  it("picks up superset edits made before the run starts", () => {
    const { rerender } = render(page(sourceData("4")));
    expect(screen.getByText("4 sets")).toBeTruthy();
    rerender(page(sourceData("5")));
    expect(screen.getByText("5 sets")).toBeTruthy();
  });
});
