import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpotlightTour } from "./SpotlightTour";

// jsdom has no layout: give tagged elements a box so they count as shown.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const shown = this.dataset.tour && !this.hidden;
    return { top: 100, left: 20, bottom: 140, right: 220, width: shown ? 200 : 0, height: shown ? 40 : 0 } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const steps = [
  { target: "one", title: "First", body: "Body one" },
  { target: "missing", title: "Missing", body: "Not on the page" },
  { target: "two", title: "Second", body: "Body two" },
];

const renderTour = () => {
  const onClose = vi.fn();
  render(
    <>
      <div data-tour="one">One</div>
      <div data-tour="two">Two</div>
      <SpotlightTour steps={steps} onClose={onClose} />
    </>
  );
  return { onClose };
};

describe("SpotlightTour", () => {
  it("walks through the steps on the page, skipping missing ones", () => {
    const { onClose } = renderTour();
    expect(screen.getByRole("dialog", { name: "First" })).toBeTruthy();
    expect(screen.getByText("1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Second" })).toBeTruthy();
    expect(screen.queryByText("Not on the page")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "First" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("can be skipped or closed with Escape", () => {
    const { onClose } = renderTour();
    fireEvent.click(screen.getByRole("button", { name: "Skip tour" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes straight away when nothing can be shown", () => {
    const onClose = vi.fn();
    render(<SpotlightTour steps={[{ target: "nope", title: "x", body: "y" }]} onClose={onClose} />);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
