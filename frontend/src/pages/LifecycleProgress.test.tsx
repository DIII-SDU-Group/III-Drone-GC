import "@testing-library/jest-dom/vitest";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LifecycleOperation, OperatorStateSnapshot, SystemDomainState } from "../generated/contracts";
import { initialRuntimeStoreState, runtimeStoreReducer, type RuntimeStoreState } from "../state";
import { operationSummary } from "../format/lifecycle";
import { LifecycleProgressBanner, LifecycleProgressPanel } from "./LifecycleProgress";
import { RuntimePage } from "./RuntimePage";

function coldRestart(overrides: Partial<LifecycleOperation> = {}): LifecycleOperation {
  return {
    id: "req-42",
    command: "restart",
    title: "Restart (cold)",
    state: "running",
    source: "gui",
    elapsed_s: 12.5,
    phases: ["Shut down", "Boot", "Start"],
    steps: [
      { id: "Shut down/tf", label: "tf", phase: "Shut down", state: "done", detail: "finalized", elapsed_s: 0.4 },
      { id: "Shut down/service:micro_ros_agent", label: "DDS agent (micro_ros_agent)", phase: "Shut down", state: "done", detail: "stopped", elapsed_s: 0.2 },
      { id: "Boot/flight", label: "Open the flight record", phase: "Boot", state: "done", detail: "flight 2026-12-08_15-09-36Z", elapsed_s: 0.6 },
      { id: "Boot/service:micro_ros_agent", label: "DDS agent (micro_ros_agent)", phase: "Boot", state: "running", detail: "waiting for topic(s): /fmu/out/vehicle_status (3 s of 60 s)", elapsed_s: 3.0 },
      { id: "Start/tf", label: "tf", phase: "Start", state: "pending" },
    ],
    warnings: [],
    seq: 17,
    ...overrides,
  };
}

function system(operation: LifecycleOperation | null): SystemDomainState {
  return { api_state: "up", daemon_state: "responding", booted: true, active: false, freshness: "fresh", lifecycle_operation: operation };
}

afterEach(() => vi.useRealTimers());

describe("Lifecycle progress", () => {
  it("shows each step with its state, detail and time, grouped by phase", () => {
    render(<LifecycleProgressPanel system={system(coldRestart())} />);
    const panel = screen.getByRole("region", { name: "Lifecycle operation" });
    expect(within(panel).getByRole("heading", { name: "Restart (cold)" })).toBeInTheDocument();
    expect(within(panel).getByRole("status")).toHaveTextContent("running, 12.5 s - 3 of 5 steps");
    const boot = within(panel).getByRole("list", { name: "Boot steps" });
    const agent = within(boot).getByText("DDS agent (micro_ros_agent)").closest("li") as HTMLElement;
    expect(agent).toHaveAttribute("data-state", "running");
    expect(agent).toHaveTextContent("waiting for topic(s): /fmu/out/vehicle_status (3 s of 60 s)");
    // Starting is never shown as an error.
    expect(agent).not.toHaveClass("lifecycle-step--failed");
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    const shutdown = within(panel).getByRole("list", { name: "Shut down steps" });
    expect(within(shutdown).getByText("finalized").closest("li")).toHaveAttribute("data-state", "done");
    expect(within(panel).getByRole("list", { name: "Start steps" })).toHaveTextContent("pending");
  });

  it("ticks the elapsed time of a running operation from the time its snapshot arrived", () => {
    vi.useFakeTimers();
    render(<LifecycleProgressPanel system={system(coldRestart())} />);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(screen.getByRole("status")).toHaveTextContent("running, 15.5 s");
  });

  it("shows a failure and its failed step, and a process that exited as failed", () => {
    const failed = coldRestart({
      state: "failed",
      error: "System start failed before all managed nodes reached ACTIVE.",
      steps: [
        { id: "Start/camera", label: "cable_camera", phase: "Start", state: "failed", detail: "its process exited (return code -11)", elapsed_s: 2.0 },
        { id: "Start/tf", label: "tf", phase: "Start", state: "done", detail: "active", elapsed_s: 0.8 },
      ],
      phases: ["Start"],
    });
    render(<LifecycleProgressPanel system={system(failed)} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed: System start failed before all managed nodes reached ACTIVE.");
    const camera = screen.getByText("cable_camera").closest("li") as HTMLElement;
    expect(camera).toHaveAttribute("data-state", "failed");
    expect(camera).toHaveTextContent("its process exited (return code -11)");
  });

  it("finds a running operation again after a reload: it is in the first snapshot", () => {
    // A reload: a fresh store, then the WebSocket's first snapshot.
    const snapshot = { system: system(coldRestart()) } as OperatorStateSnapshot;
    const reloaded: RuntimeStoreState = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot });
    const dispatch = vi.fn(() => Promise.resolve({ request_id: "x", command_id: "runtime.status", accepted: true, result: {} }));
    render(<RuntimePage state={reloaded} dispatchCommand={dispatch} />);
    const panel = screen.getByRole("region", { name: "Lifecycle operation" });
    expect(panel).toHaveAttribute("data-operation-id", "req-42");
    expect(within(panel).getByText("waiting for topic(s): /fmu/out/vehicle_status (3 s of 60 s)")).toBeInTheDocument();
    // Another lifecycle command waits until this one ends.
    const restart = within(document.querySelector(".runtime-mutation-grid") as HTMLElement).getByRole("button", { name: "Restart" });
    expect(restart).toBeDisabled();
  });

  it("follows each patch of the operation", () => {
    const first = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: { system: system(coldRestart()) } as OperatorStateSnapshot });
    const done = coldRestart({ state: "succeeded", elapsed_s: 48.2, result: "III is booted (sim).", steps: coldRestart().steps!.map((step) => ({ ...step, state: "done" as const })), seq: 90 });
    const second = runtimeStoreReducer(first, {
      type: "websocket_message",
      message: { message_type: "patch", payload: { domain: "system", state: system(done) } } as never,
    });
    const { rerender } = render(<LifecycleProgressPanel system={first.domains.system} />);
    rerender(<LifecycleProgressPanel system={second.domains.system} />);
    expect(screen.getByRole("status")).toHaveTextContent("succeeded, 48.2 s - 5 of 5 steps");
    expect(screen.getByText("Succeeded: III is booted (sim).")).toBeInTheDocument();
  });

  it("shows a banner on every other page while an operation runs", () => {
    const open = vi.fn();
    const { rerender } = render(<LifecycleProgressBanner system={system(coldRestart())} onOpen={open} />);
    const banner = screen.getByRole("status", { name: "Lifecycle operation running" });
    expect(banner).toHaveTextContent("Restart (cold): running - Boot: DDS agent (micro_ros_agent) (waiting for topic(s)");
    within(banner).getByRole("button", { name: "Show steps" }).click();
    expect(open).toHaveBeenCalled();
    rerender(<LifecycleProgressBanner system={system(coldRestart({ state: "succeeded" }))} onOpen={open} />);
    expect(screen.queryByRole("status", { name: "Lifecycle operation running" })).not.toBeInTheDocument();
  });

  it("summarizes a queued operation", () => {
    expect(operationSummary(coldRestart({ state: "queued", queued_behind: "boot", steps: [] }))).toBe("Restart (cold): queued behind boot");
  });
});

describe("Service states on the Runtime page", () => {
  it("shows a starting service as starting with what it waits for, never as dead", () => {
    const base: RuntimeStoreState = runtimeStoreReducer(initialRuntimeStoreState, {
      type: "snapshot",
      snapshot: {
        system: {
          ...system(null),
          latest: {
            services: {
              micro_ros_agent: { alive: true, ready: false, state: "starting", state_detail: "waiting for topic(s): /fmu/out/vehicle_status (4 s of 60 s)" },
              opti_track_pose_relay: { alive: false, ready: false, state: "exited", state_detail: "exited with return code 1; restarting in 2.0 s" },
            },
          },
        },
      } as OperatorStateSnapshot,
    });
    const dispatch = vi.fn(() => new Promise<never>(() => undefined));
    render(<RuntimePage state={base} dispatchCommand={dispatch} />);
    expect(screen.getByText("starting (waiting for topic(s): /fmu/out/vehicle_status (4 s of 60 s))")).toBeInTheDocument();
    expect(screen.getByText("exited (exited with return code 1; restarting in 2.0 s)")).toBeInTheDocument();
    expect(screen.queryByText("dead")).not.toBeInTheDocument();
  });
});
