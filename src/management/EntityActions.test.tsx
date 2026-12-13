import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntityActions } from "./EntityActions";

const openMenuAt = (buttonTop: number, menuHeight: number) => {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(menuHeight);
  render(<EntityActions onEdit={vi.fn()} onClone={vi.fn()} onDelete={vi.fn()} />);
  const button = screen.getByRole("button", { name: "More actions" });
  button.getBoundingClientRect = () => ({ top: buttonTop, bottom: buttonTop + 44, right: 300 }) as DOMRect;
  fireEvent.click(button);
  return screen.getByRole("menu");
};

describe("ActionMenu position", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens below the button when there's room", () => {
    expect(openMenuAt(100, 150).style.top).toBe("148px");
  });

  it("opens above the button near the bottom of the page", () => {
    expect(openMenuAt(520, 150).style.top).toBe("366px");
  });
});
