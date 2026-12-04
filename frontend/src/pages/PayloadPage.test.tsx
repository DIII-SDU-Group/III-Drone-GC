import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("wires gripper open and close commands with the operator override", async () => {
    const dispatchCommand = vi.fn().mockImplementation(async (commandId: string) => ({
      request_id: `${commandId}-1`,
      command_id: commandId,
      accepted: true,
      message: "sent",
    }));
    const { rerender } = render(<PayloadPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.click(screen.getByRole("button", { name: "Open gripper" }));
    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.open", { operator_override: true }));
    rerender(<PayloadPage state={state({ domains: { payload: { ...state().domains.payload, gripper_status: "open" } } })} dispatchCommand={dispatchCommand} />);
    fireEvent.click(screen.getByRole("button", { name: "Close gripper" }));

    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.close", { operator_override: true }));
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
    expect(dispatchCommand.mock.calls.every(([, parameters]) => parameters?.operator_override === true)).toBe(true);
  });

  it.each([
    ["Mission mode", { mission: { mission_state: "active", latest: { mission_active: true }, freshness: "fresh" } }],
    ["a custom operation", { operation: { active_operation_id: "op-1", status: "running", latest: { operation_active: true }, freshness: "fresh" } }],
  ] satisfies [string, Partial<RuntimeStoreState["domains"]>][])("keeps Open and Close enabled and sent in %s", async (_label, domains) => {
    const dispatchCommand = vi.fn().mockImplementation(async (commandId: string) => ({
      request_id: `${commandId}-1`,
      command_id: commandId,
      accepted: true,
    }));
    const current = state();
    current.domains = { ...current.domains, ...domains };
    render(<PayloadPage state={current} dispatchCommand={dispatchCommand} />);

    const open = screen.getByRole("button", { name: "Open gripper" });
    const close = screen.getByRole("button", { name: "Close gripper" });
    expect(open).toBeEnabled();
    expect(close).toBeEnabled();
    expect(open).not.toHaveAccessibleDescription(/disabled/);
    fireEvent.click(open);
    fireEvent.click(close);
    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledTimes(2));
    expect(dispatchCommand.mock.calls).toEqual([
      ["payload.gripper.open", { operator_override: true }],
      ["payload.gripper.close", { operator_override: true }],
    ]);
  });

  it("sends Close while an Open is still answering", async () => {
    let answerOpen: (value: unknown) => void = () => undefined;
    const dispatchCommand = vi.fn().mockImplementation((commandId: string) =>
      commandId === "payload.gripper.open"
        ? new Promise((resolve) => { answerOpen = resolve; })
        : Promise.resolve({ request_id: "close-1", command_id: commandId, accepted: true }),
    );
    render(<PayloadPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.click(screen.getByRole("button", { name: "Open gripper" }));
    expect(screen.getByRole("button", { name: "Close gripper" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Close gripper" }));
    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.close", { operator_override: true }));
    await act(async () => {
      answerOpen({ request_id: "open-1", command_id: "payload.gripper.open", accepted: true });
    });
  });

  it("disables gripper controls while commands cannot reach the Runtime API", () => {
    const disconnected = state();
    disconnected.connection = { ...disconnected.connection, connected: false, commands_disabled_reason: "Disconnected from runtime API." };
    render(<PayloadPage state={disconnected} dispatchCommand={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Open gripper" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close gripper" })).toHaveAccessibleDescription("Disconnected from runtime API.");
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
        cable_hold_reason: "the gripper reports CLOSED (latched)",
      },
    };
    render(<PayloadPage state={current} dispatchCommand={vi.fn()} />);

    const row = (label: string) => screen.getByText(label).closest("div") as HTMLElement;
    expect(row("Board status age")).toHaveTextContent("0.4 s");
    expect(row("Commanded")).toHaveTextContent("Close (arm) (reported 0.3 s ago)");
    expect(row("Last refusal")).toHaveTextContent("OPEN refused: PX4 reports the aircraft disarmed");
    expect(row("Cable hold")).toHaveTextContent("the aircraft may hang on the cable: the gripper reports CLOSED (latched)");
    expect(row("Cable hold")).not.toHaveTextContent("refused");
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

  it("sends Open on a latched gripper and shows the node's override message", async () => {
    const current = state();
    current.domains.payload = {
      ...current.domains.payload,
      gripper_status: "closed",
      // An older Runtime may still send its Open check: the GUI no longer shows it.
      latest: { gripper_state: "closed", gripper_open_precheck: "the aircraft is not in flight", cable_hold_reason: "the gripper reports CLOSED (latched)" },
    };
    const message = "OPEN sent as an operator override (GUI); overrode: the board reports the gripper CLOSED (latched) and PX4 reports the aircraft disarmed";
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "open-1",
      command_id: "payload.gripper.open",
      accepted: true,
      message,
    });
    render(<PayloadPage state={current} dispatchCommand={dispatchCommand} />);

    expect(screen.queryByText(/will be refused/)).not.toBeInTheDocument();
    const open = screen.getByRole("button", { name: "Open gripper" });
    expect(open).toBeEnabled();
    expect(open).not.toHaveAccessibleDescription(/refused/);
    expect(screen.getByRole("button", { name: "Close gripper" })).toBeEnabled();

    fireEvent.click(open);

    await waitFor(() => expect(dispatchCommand).toHaveBeenCalledWith("payload.gripper.open", { operator_override: true }));
    expect(await screen.findByRole("status")).toHaveTextContent(message);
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
