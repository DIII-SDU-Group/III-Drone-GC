import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RuntimeStoreState } from "../state";
import { customOperationActivationDisabledReason } from "./FlightPage";
import { OperationsPage } from "./OperationsPage";

function state(overrides: Partial<RuntimeStoreState> = {}): RuntimeStoreState {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    domains: {
      vehicle: { armed: true, in_air: true, freshness: "fresh" },
      perception: { freshness: "fresh" },
      powerline: { freshness: "fresh" },
      operation: {
        active_operation_id: "op-1",
        active_operation_type: "hover",
        status: "custom_operation_active",
        latest: { operation_active: true, operation_events: [{ event_type: "feedback", progress: 0.4 }] },
        freshness: "fresh",
      },
    },
    events: [],
    command_results: [{ request_id: "r", command_id: "custom_operation.hover.start", status: "running" }],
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

describe("OperationsPage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells the operator why an operation failed", () => {
    const failed = (operationId: string) =>
      state({
        domains: {
          ...state().domains,
          operation: {
            status: "custom_operation_active",
            latest: {
              operation_events: [
                {
                  event_type: "result",
                  operation_id: operationId,
                  operation: "fly_to_position",
                  payload: {
                    result: {
                      success: false,
                      error: "fly_to_position rejected: the target is 0.14 m above the ground, below the minimum of 0.25 m",
                    },
                  },
                },
              ],
            },
            freshness: "fresh",
          },
        },
      });
    const view = render(<OperationsPage state={failed("op-1")} dispatchCommand={vi.fn()} />);
    expect(screen.getByText(/Fly to position failed: fly_to_position rejected: the target is 0.14 m above the ground/)).toBeInTheDocument();
    // Already on screen when the page opened: not announced.
    expect(screen.queryByRole("heading", { name: "Fly to position failed" })).not.toBeInTheDocument();

    view.rerender(<OperationsPage state={failed("op-2")} dispatchCommand={vi.fn()} />);
    expect(screen.getAllByText("Fly to position failed").length).toBeGreaterThan(0);
  });

  it("names Core's stable reason code with the failure", () => {
    const failed = state({
      domains: {
        ...state().domains,
        operation: {
          status: "custom_operation_active",
          latest: {
            operation_events: [
              {
                event_type: "result",
                operation_id: "op-code",
                operation: "cable_aware_fly_to_position",
                payload: {
                  result: {
                    success: false,
                    error: "cable_aware_fly_to_position rejected: the target is 1.8000 m from conductor 4",
                    error_code: "TARGET_TOO_CLOSE_TO_CONDUCTOR",
                    goal_refused: true,
                  },
                },
              },
            ],
          },
          freshness: "fresh",
        },
      },
    });
    render(<OperationsPage state={failed} dispatchCommand={vi.fn()} />);
    expect(screen.getByText(/failed \(TARGET_TOO_CLOSE_TO_CONDUCTOR\): cable_aware_fly_to_position rejected/)).toBeInTheDocument();
  });

  it("renders typed forms for all current operation helpers without raw JSON", () => {
    render(<OperationsPage state={state()} dispatchCommand={vi.fn()} />);

    for (const label of [
      "Fly to position",
      "Cable-aware fly to position",
      "Fly to object",
      "Cable landing",
      "Cable takeoff",
      "Hover",
      "Hover by object",
      "Hover on cable",
    ]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByLabelText(/json/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /raw/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Unavailable custom operations")).not.toBeInTheDocument();
  });

  it("offers only the custom operations the runtime profile allows and says why", () => {
    const restricted = state();
    restricted.domains.system = { capabilities: { profile: "opti_track", custom_operations: ["fly_to_position", "hover"] } };
    render(<OperationsPage state={restricted} dispatchCommand={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Fly to position" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hover" })).toBeInTheDocument();
    for (const label of ["Cable-aware fly to position", "Fly to object", "Cable landing", "Cable takeoff", "Hover by object", "Hover on cable"]) {
      expect(screen.queryByRole("heading", { name: label })).not.toBeInTheDocument();
    }
    const reasons = screen.getByLabelText("Unavailable custom operations");
    for (const operation of ["cable_aware_fly_to_position", "fly_to_object", "cable_landing", "cable_takeoff", "hover_by_object", "hover_on_cable"]) {
      expect(reasons).toHaveTextContent(`Custom operation ${operation} is not available in the opti_track profile.`);
    }
  });

  it("offers only the drone and world frames, defaulting to a relative target", () => {
    render(<OperationsPage state={state()} dispatchCommand={vi.fn()} />);

    const frame = screen.getAllByLabelText("Coordinate frame")[0];
    expect(frame).toHaveValue("drone");
    expect(Array.from((frame as HTMLSelectElement).options).map((option) => option.value)).toEqual(["drone", "world"]);
    expect(screen.getAllByText(/Relative to the aircraft when the operation starts/)[0]).toBeInTheDocument();

    fireEvent.change(frame, { target: { value: "world" } });
    expect(screen.getAllByText(/World coordinates/)[0]).toBeInTheDocument();
  });

  it("sends an object target in the drone frame only, a cable, 1.5 m below it", () => {
    const dispatchCommand = vi.fn().mockResolvedValue({ request_id: "v", command_id: "custom_operation.validate", accepted: true });
    render(<OperationsPage state={state()} dispatchCommand={dispatchCommand} />);

    // No frame choice for object targets: world is not offered.
    expect(screen.queryAllByLabelText("Reference frame")).toHaveLength(0);
    const article = screen.getByRole("heading", { name: "Fly to object" }).closest("article") as HTMLElement;
    expect(within(article).queryByRole("option", { name: "world" })).not.toBeInTheDocument();
    fireEvent.click(within(article).getByRole("button", { name: "Validate" }));

    const [, parameters] = dispatchCommand.mock.calls[0];
    expect(parameters.arguments).toMatchObject({ reference_frame_id: "drone", target_type: 1 });
    expect(Number(parameters.arguments.target_transform_translation_z)).toBe(1.5);
  });

  it("sends a relative step with the yaw in radians", () => {
    const dispatchCommand = vi.fn().mockResolvedValue({ request_id: "v", command_id: "custom_operation.validate", accepted: true });
    render(<OperationsPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.change(screen.getAllByLabelText(/^X/)[0], { target: { value: "1" } });
    fireEvent.change(screen.getAllByLabelText(/^Yaw/)[0], { target: { value: "90" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Validate" })[0]);

    const [, parameters] = dispatchCommand.mock.calls[0];
    expect(parameters.arguments).toMatchObject({ frame_id: "drone", z: 0 });
    expect(Number(parameters.arguments.x)).toBe(1);
    expect(parameters.arguments.yaw).toBeCloseTo(Math.PI / 2);
  });

  it("validates readiness without starting the operation", () => {
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "validate-1",
      command_id: "custom_operation.validate",
      accepted: true,
      result: { validation: { ok: true } },
    });
    render(<OperationsPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.click(screen.getAllByRole("button", { name: "Validate" })[0]);

    expect(dispatchCommand).toHaveBeenCalledWith("custom_operation.validate", {
      operation: "fly_to_position",
      arguments: expect.objectContaining({ frame_id: "drone" }),
    });
  });

  it("starts operations with press-and-hold and hold confirmation", () => {
    vi.useFakeTimers();
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "start-1",
      command_id: "custom_operation.fly_to_position.start",
      accepted: true,
    });
    render(<OperationsPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.pointerDown(screen.getAllByRole("button", { name: "Start operation" })[0]);
    act(() => {
      vi.advanceTimersByTime(1500);
    });

    expect(dispatchCommand).toHaveBeenCalledWith("custom_operation.fly_to_position.start", {
      operation: "fly_to_position",
      arguments: expect.objectContaining({ frame_id: "drone" }),
      hold_confirmed: true,
    });
  });

  it("disables forms with clear reasons when required context is stale", () => {
    render(
      <OperationsPage
        state={state({
          domains: {
            ...state().domains,
            vehicle: { armed: true, in_air: false, freshness: "fresh" },
          },
        })}
        dispatchCommand={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Operation start requires fresh in-flight vehicle state.").length).toBeGreaterThan(0);
  });

  it("disables operation controls when CustomOperation mode is inactive", () => {
    render(
      <OperationsPage
        state={state({
          domains: {
            ...state().domains,
            operation: { status: "idle", latest: {}, freshness: "fresh" },
          },
        })}
        dispatchCommand={vi.fn()}
      />,
    );

    expect(screen.getByText("CustomOperation mode")).toBeInTheDocument();
    expect(screen.getByText("inactive")).toBeInTheDocument();
    expect(screen.getAllByText("CustomOperation mode is not active.").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Validate" })[0]).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Start operation" })[0]).toBeDisabled();
  });

  it("disables cancel when no operation is active", () => {
    render(
      <OperationsPage
        state={state({
          domains: {
            ...state().domains,
            operation: { status: "custom_operation_idle", latest: { operation_active: false }, freshness: "fresh" },
          },
        })}
        dispatchCommand={vi.fn()}
      />,
    );

    expect(screen.getByText("active")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel operation" })).toBeDisabled();
    expect(screen.getByText("No custom operation is active.")).toBeInTheDocument();
  });

  it("shows active operation feedback and one-click cancel", () => {
    const dispatchCommand = vi.fn().mockResolvedValue({
      request_id: "cancel-1",
      command_id: "custom_operation.cancel",
      accepted: true,
    });
    render(<OperationsPage state={state()} dispatchCommand={dispatchCommand} />);

    expect(screen.getByText("op-1")).toBeInTheDocument();
    // No operation has finished yet.
    expect(screen.getByText("Last result").nextElementSibling).toHaveTextContent("none");
    const cancelButton = screen.getByRole("button", { name: "Cancel operation" });
    fireEvent.pointerDown(cancelButton);
    fireEvent.pointerUp(cancelButton);

    expect(dispatchCommand).toHaveBeenCalledWith("custom_operation.cancel", {});
  });
});

describe("OperationsPage Custom Operation activation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Hovering under the pilot in Position: Custom Operation can be selected.
  function hovering(overrides: Partial<RuntimeStoreState["domains"]> = {}): RuntimeStoreState {
    return state({
      domains: {
        system: { booted: true, active: true, freshness: "fresh" },
        vehicle: { armed: true, in_air: true, nav_state: "position", freshness: "fresh", latest: { command_transport: { command_available: true } } },
        control: { owner: "unknown", freshness: "fresh", latest: { command_permissions: { "custom_operation.activate": [], "px4.hold": [] } } },
        operation: { status: "idle", latest: { custom_operation_modes_registered: true }, freshness: "fresh" },
        perception: { freshness: "fresh" },
        powerline: { freshness: "fresh" },
        ...overrides,
      },
      command_results: [],
    });
  }

  const activateButton = () => screen.getByRole("button", { name: "Activate custom operation" });

  it("activates Custom Operation with press-and-hold and the Flight page's command", () => {
    vi.useFakeTimers();
    const dispatchCommand = vi.fn().mockResolvedValue({ request_id: "activate-1", command_id: "custom_operation.activate", accepted: true });
    render(<OperationsPage state={hovering()} dispatchCommand={dispatchCommand} />);

    expect(screen.getByRole("region", { name: "Custom Operation mode" })).toHaveTextContent("inactive");
    expect(activateButton()).toBeEnabled();
    // A click is not a confirmation.
    fireEvent.pointerDown(activateButton());
    fireEvent.pointerUp(activateButton());
    expect(dispatchCommand).not.toHaveBeenCalled();

    fireEvent.pointerDown(activateButton());
    act(() => {
      vi.advanceTimersByTime(1500);
    });

    expect(dispatchCommand).toHaveBeenCalledTimes(1);
    expect(dispatchCommand).toHaveBeenCalledWith("custom_operation.activate");
  });

  it("is gated exactly as on the Flight page and says why", () => {
    const cases: Array<[string, RuntimeStoreState]> = [
      ["runtime refusal", hovering({ control: { owner: "unknown", freshness: "fresh", latest: { command_permissions: { "custom_operation.activate": ["Custom Operation mode is already active"] } } } })],
      ["on the ground", hovering({ vehicle: { armed: false, in_air: false, nav_state: "position", freshness: "fresh" } })],
      ["stack stopped", hovering({ system: { booted: true, active: false, freshness: "fresh" } })],
      ["mode not registered", hovering({ operation: { status: "idle", latest: { custom_operation_modes_registered: false }, freshness: "fresh" } })],
      ["stale vehicle", hovering({ vehicle: { armed: true, in_air: true, freshness: "stale" } })],
    ];
    for (const [label, caseState] of cases) {
      const reason = customOperationActivationDisabledReason(caseState);
      expect(reason, label).toBeTruthy();
      const view = render(<OperationsPage state={caseState} dispatchCommand={vi.fn()} />);
      expect(activateButton(), label).toBeDisabled();
      expect(screen.getByText(`Activation unavailable: ${reason}`), label).toBeInTheDocument();
      view.unmount();
    }
  });

  it("shows the activation's transition and its failure", () => {
    const transition = (status: string, message: string | null) =>
      hovering({
        control: {
          owner: status === "transitioning" ? "transitioning" : "degraded_conflict",
          freshness: "fresh",
          latest: { transition: { target: "custom_operation", command_id: "custom_operation.activate", status, message } },
        },
      });
    const view = render(<OperationsPage state={transition("transitioning", null)} dispatchCommand={vi.fn()} />);
    expect(screen.getByText("activating, waiting for PX4 to confirm the mode")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    view.rerender(<OperationsPage state={transition("timed_out", "Custom Operation mode was not confirmed before the transition timeout")} dispatchCommand={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Custom Operation activation timed out: Custom Operation mode was not confirmed before the transition timeout",
    );
  });

  it("shows a refused activation command", () => {
    const refused = hovering();
    refused.command_results = [
      { request_id: "a-1", command_id: "custom_operation.activate", status: "rejected", rejection: { code: "forbidden", message: "Custom Operation mode is not registered" } },
    ] as RuntimeStoreState["command_results"];
    render(<OperationsPage state={refused} dispatchCommand={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Custom Operation activation rejected: Custom Operation mode is not registered");
  });

  it("shows the selected mode and leaves it with Hold", () => {
    const dispatchCommand = vi.fn().mockResolvedValue({ request_id: "hold-1", command_id: "px4.hold", accepted: true });
    const selected = hovering({
      vehicle: { armed: true, in_air: true, nav_state: "custom_operation", freshness: "fresh", latest: { command_transport: { command_available: true } } },
      operation: { status: "custom_operation_idle", latest: { custom_operation_modes_registered: true, operation_active: false }, freshness: "fresh" },
      control: { owner: "custom_operation", freshness: "fresh", latest: { command_permissions: { "custom_operation.activate": ["Custom Operation mode is already active"], "px4.hold": [] } } },
    });
    render(<OperationsPage state={selected} dispatchCommand={dispatchCommand} />);

    const mode = screen.getByRole("region", { name: "Custom Operation mode" });
    expect(mode).toHaveTextContent("selected");
    expect(mode).toHaveTextContent("custom_operation");
    expect(activateButton()).toBeDisabled();
    const hold = screen.getByRole("button", { name: "Hold (leave Custom Operation)" });
    fireEvent.pointerDown(hold);
    fireEvent.pointerUp(hold);

    expect(dispatchCommand).toHaveBeenCalledWith("px4.hold");
  });
});
