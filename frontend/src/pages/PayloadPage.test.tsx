import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RuntimeStoreState } from "../state";
import { PayloadPage } from "./PayloadPage";

function state(overrides: Partial<RuntimeStoreState> = {}): RuntimeStoreState {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    domains: {
      payload: {
        gripper_status: "closed",
        charger_status: "charging",
        battery_voltage: 24.2,
        charging_power: 18.5,
        latest: { charger_operating_mode: "auto" },
        freshness: "fresh",
      },
      mission: { mission_state: "idle", latest: {}, freshness: "fresh" },
      operation: { status: "idle", latest: {}, freshness: "fresh" },
    },
    events: [],
    command_results: [],
    connection: {
      connected: true,
      stale: false,
      reconnect_attempt: 0,
      next_reconnect_delay_ms: null,
      commands_disabled_reason: null,
    },
    ...overrides,
  };
}

describe("PayloadPage", () => {
  it("shows gripper, charger, battery, and charging diagnostics", () => {
    render(<PayloadPage state={state()} dispatchCommand={vi.fn()} />);

    expect(screen.getByText("Closed (latched)")).toBeInTheDocument();
    expect(screen.getByText("charging")).toBeInTheDocument();
    expect(screen.getByText("auto")).toBeInTheDocument();
    expect(screen.getByText("24.2 V")).toBeInTheDocument();
    expect(screen.getByText("18.5 W")).toBeInTheDocument();
  });

  it("wires gripper open and close commands", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "open-1",
      command_id: "payload.gripper.open",
      accepted: true,
      message: "opened",
    });
    const { rerender } = render(<PayloadPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.click(screen.getByRole("button", { name: "Open gripper" }));
    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.open"));
    rerender(<PayloadPage state={state({ domains: { payload: { ...state().domains.payload, gripper_status: "open" } } })} dispatchCommand={dispatchCommand} />);
    fireEvent.click(screen.getByRole("button", { name: "Close gripper" }));

    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.close"));
  });

  it.each(["open", "closed", "unknown"])("offers Open and Close whatever the reported status (%s)", async (gripperStatus) => {
    let calls = 0;
    const dispatchCommand = vi.fn().mockImplementation(async (commandId: string) => ({
      request_id: `gripper-${++calls}`,
      command_id: commandId,
      accepted: true,
    }));
    const current = state();
    current.domains.payload = { ...current.domains.payload, gripper_status: gripperStatus };
    render(<PayloadPage state={current} dispatchCommand={dispatchCommand} />);
    const openButton = () => screen.getByRole("button", { name: "Open gripper" });
    const closeButton = () => screen.getByRole("button", { name: "Close gripper" });

    expect(openButton()).toBeEnabled();
    expect(closeButton()).toBeEnabled();
    expect(openButton()).toHaveTextContent(/^Open$/);
    expect(closeButton()).toHaveTextContent(/^Close$/);
    expect(screen.queryByText("Closed")).not.toBeInTheDocument();

    for (const [button, expectedCalls] of [[openButton, 1], [closeButton, 2], [closeButton, 3], [openButton, 4]] as const) {
      await waitFor(() => expect(button()).toBeEnabled());
      fireEvent.click(button());
      await waitFor(() => expect(dispatchCommand).toHaveBeenCalledTimes(expectedCalls));
    }
    expect(dispatchCommand.mock.calls.map(([command]) => command)).toEqual([
      "payload.gripper.open",
      "payload.gripper.close",
      "payload.gripper.close",
      "payload.gripper.open",
    ]);
  });

  it("disables gripper controls in mission mode", () => {
    render(
      <PayloadPage
        state={state({ domains: { mission: { mission_state: "active", latest: {}, freshness: "fresh" } } })}
        dispatchCommand={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Open gripper" })).toHaveAccessibleDescription("gripper commands are disabled in Mission mode");
    expect(screen.getByRole("button", { name: "Open gripper" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close gripper" })).toBeDisabled();
  });

  it("disables gripper controls during active custom operation", () => {
    render(
      <PayloadPage
        state={state({ domains: { operation: { active_operation_id: "op-1", status: "running", latest: {}, freshness: "fresh" } } })}
        dispatchCommand={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Close gripper" })).toHaveAccessibleDescription("gripper commands are disabled while a custom operation action is active");
    expect(screen.getByRole("button", { name: "Open gripper" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close gripper" })).toBeDisabled();
  });

  it("disables gripper controls with the reason when the profile has no payload", () => {
    const restricted = state();
    restricted.domains.system = { capabilities: { profile: "opti_track", payload_available: false } };
    render(<PayloadPage state={restricted} dispatchCommand={vi.fn()} />);

    const reason = "Payload control is not available in the opti_track profile.";
    expect(screen.getByRole("note")).toHaveTextContent(reason);
    expect(screen.getByRole("button", { name: "Open gripper" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close gripper" })).toHaveAccessibleDescription(reason);
  });

  it.each([
    ["open", "Open"],
    ["armed", "Armed (waiting for cable)"],
    ["closed", "Closed (latched)"],
    ["opening", "Opening (board still reports CLOSED)"],
    ["unknown", "Unknown"],
  ])("shows the gripper state %s as %s", (gripperState, label) => {
    const current = state();
    current.domains.payload = {
      ...current.domains.payload,
      gripper_status: gripperState === "closed" || gripperState === "opening" ? "closed" : "open",
      latest: { ...current.domains.payload?.latest, gripper_state: gripperState, gripper_state_label: label },
    };
    const { container } = render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    const value = container.querySelector("[data-gripper-state]");
    expect(value).toHaveTextContent(new RegExp(`^${label.replace(/[()]/g, "\\$&")}$`));
    expect(value).toHaveAttribute("data-gripper-state", gripperState);
    expect(screen.getByText("Gripper").closest("div")).toHaveTextContent(label);
    expect(screen.getByRole("button", { name: "Open gripper" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Close gripper" })).toBeEnabled();
  });

  it("labels the state itself when the Runtime sends no label", () => {
    const current = state();
    current.domains.payload = { ...current.domains.payload, gripper_status: "open", latest: { gripper_state: "armed" } };
    render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    expect(screen.getByText("Armed (waiting for cable)")).toBeInTheDocument();
  });

  it("falls back to the board status on an older Runtime", () => {
    const current = state();
    current.domains.payload = { ...current.domains.payload, gripper_status: "closed", latest: { charger_operating_mode: "auto" } };
    render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    expect(screen.getByText("Closed (latched)")).toHaveAttribute("data-gripper-state", "closed");
    const row = (label: string) => screen.getByText(label).closest("div") as HTMLElement;
    expect(row("Board status age")).toHaveTextContent("unknown");
    expect(row("Commanded")).toHaveTextContent("unknown");
    expect(row("Last refusal")).toHaveTextContent("none");
    expect(row("Cable hold")).toHaveTextContent("unknown");
    expect(screen.queryByLabelText("Open precheck")).not.toBeInTheDocument();
  });

  it("shows the board age, the commanded state, the last refusal and the cable hold", () => {
    const current = state();
    current.domains.payload = {
      ...current.domains.payload,
      gripper_status: "closed",
      latest: {
        gripper_state: "closed",
        gripper_state_label: "Closed (latched)",
        gripper_status_age_s: 0.42,
        gripper_commanded: "close",
        gripper_commanded_age_s: 0.3,
        gripper_last_refusal_reason: "OPEN refused: PX4 reports the aircraft disarmed",
        gripper_open_precheck: "the aircraft is not in flight with upward thrust",
        cable_hold_reason: "the gripper is latched on a cable",
      },
    };
    render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    const row = (label: string) => screen.getByText(label).closest("div") as HTMLElement;
    expect(row("Board status age")).toHaveTextContent("0.4 s");
    expect(row("Commanded")).toHaveTextContent("Close (arm) (reported 0.3 s ago)");
    expect(row("Last refusal")).toHaveTextContent("OPEN refused: PX4 reports the aircraft disarmed");
    expect(row("Cable hold")).toHaveTextContent("restarts refused: the gripper is latched on a cable");
  });

  it("says no board frame yet and no cable hold", () => {
    const current = state();
    current.domains.payload = {
      ...current.domains.payload,
      gripper_status: "unknown",
      latest: { gripper_state: "unknown", gripper_status_age_s: -1, gripper_commanded: "unknown", cable_hold_reason: null },
    };
    render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    const row = (label: string) => screen.getByText(label).closest("div") as HTMLElement;
    expect(row("Board status age")).toHaveTextContent("no frame yet");
    expect(row("Commanded")).toHaveTextContent("unknown");
    expect(row("Cable hold")).toHaveTextContent("none");
  });

  it("names why Open will be refused but still sends it and shows the refusal", async () => {
    const reason = "the aircraft is not in flight with upward thrust";
    const current = state();
    current.domains.payload = {
      ...current.domains.payload,
      gripper_status: "closed",
      latest: { gripper_state: "closed", gripper_open_precheck: reason },
    };
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "open-1",
      command_id: "payload.gripper.open",
      accepted: false,
      rejection: { code: "forbidden", message: `OPEN refused: ${reason}` },
    });
    render(<PayloadPage state={current} dispatchCommand={dispatchCommand} />);

    expect(screen.getByLabelText("Open precheck")).toHaveTextContent(`Open will be refused: ${reason}`);
    const open = screen.getByRole("button", { name: "Open gripper" });
    expect(open).toBeEnabled();
    expect(open).toHaveAccessibleDescription(`Open will be refused: ${reason}`);
    expect(screen.getByRole("button", { name: "Close gripper" })).toBeEnabled();

    fireEvent.click(open);

    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.open"));
    expect(await screen.findByRole("status")).toHaveTextContent(`OPEN refused: ${reason}`);
  });

  it("keeps the mission reason as the Open button's description while disabled", () => {
    const current = state({ domains: { mission: { mission_state: "active", latest: {}, freshness: "fresh" } } });
    current.domains.payload = { gripper_status: "closed", latest: { gripper_state: "closed", gripper_open_precheck: "not in flight" } };
    render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Open gripper" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Open gripper" })).toHaveAccessibleDescription("gripper commands are disabled in Mission mode");
    expect(screen.getByLabelText("Open precheck")).toHaveTextContent("Open will be refused: not in flight");
  });

  it("shows command rejections", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "close-1",
      command_id: "payload.gripper.open",
      accepted: false,
      rejection: { code: "forbidden", message: "service unavailable" },
    });
    render(<PayloadPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.click(screen.getByRole("button", { name: "Open gripper" }));

    expect(await screen.findByRole("status")).toHaveTextContent("service unavailable");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
