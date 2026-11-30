import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RuntimeStoreState } from "../state";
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
