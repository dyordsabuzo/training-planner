import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { callFunction } from "../../common/firebase";
import AuthContext from "../../context/AuthContext";
import AppSettingsContext from "../../context/AppSettingsContext";
import { StartOrgForm } from "../../pages/others/StartOrgForm";
import { ProfileMenu } from "./ProfileMenu";

vi.mock("../../common/firebase", () => ({ callFunction: vi.fn() }));

afterEach(cleanup);

const openMenu = (onNewOrg?: () => void) => {
  render(
    <MemoryRouter>
      <ProfileMenu email="t@example.com" onNewOrg={onNewOrg} />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole("button"));
};

describe("New organisation", () => {
  it("is offered when allowed and closes the menu", () => {
    const onNewOrg = vi.fn();
    openMenu(onNewOrg);
    fireEvent.click(screen.getByRole("menuitem", { name: "New organisation" }));
    expect(onNewOrg).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("is hidden otherwise", () => {
    openMenu();
    expect(screen.queryByRole("menuitem", { name: "New organisation" })).toBeNull();
  });

  it("creates the org, switches to it and closes the popup", async () => {
    vi.mocked(callFunction).mockResolvedValue({ orgId: "new" });
    const refreshOrgs = vi.fn().mockResolvedValue(undefined);
    const onCreated = vi.fn();
    render(
      <AuthContext.Provider value={{ refreshOrgs } as any}>
        <AppSettingsContext.Provider value={{ functionsSuspended: false } as any}>
          <StartOrgForm onCreated={onCreated} />
        </AppSettingsContext.Provider>
      </AuthContext.Provider>
    );
    expect(screen.queryByText("Are you a trainer?")).toBeNull();
    fireEvent.change(screen.getByLabelText("Organisation name"), { target: { value: " Second Club " } });
    fireEvent.click(screen.getByRole("button", { name: "Create organisation" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callFunction).toHaveBeenCalledWith("createOrg", { name: "Second Club" });
    expect(refreshOrgs).toHaveBeenCalledWith("new");
  });
});
