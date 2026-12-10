import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RuntimeStoreState } from "../state";
import { RuntimePage } from "./RuntimePage";

function state(overrides: Partial<RuntimeStoreState> = {}): RuntimeStoreState {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    domains: {
      system: { api_state: "running", daemon_state: "active", booted: true, active: true, freshness: "fresh", latest: { profile: "sim" } },
      configuration: { source_availability: "available", freshness: "fresh", latest: { manifest: { status: { pending_constant_names: [] }, nodes: [] } } },
      vehicle: { armed: false, in_air: false, source_availability: "available", freshness: "fresh" },
      mission: { mission_state: "idle", freshness: "fresh", latest: {} },
    },
    events: [], command_results: [],
    connection: { connected: true, stale: false, reconnect_attempt: 0, next_reconnect_delay_ms: null, commands_disabled_reason: null },
    ...overrides,
  };
}

function response(commandId: string) {
  const nodes = Array.from({ length: 12 }, (_, index) => ({ id: `node-${index + 1}`, state: index % 2 ? "inactive" : "active" }));
  const services = [{ id: "micro_ros_agent", state: "ready", alive: true }];
  return Promise.resolve({
    request_id: `${commandId}-1`, command_id: commandId, accepted: true,
    result: commandId === "runtime.list_entities" ? { daemon: { managed_nodes: nodes } } : commandId === "runtime.list_services" ? { daemon: { services } } : {},
  });
}

async function hold(button: HTMLElement) {
  fireEvent.pointerDown(button);
  await act(async () => { vi.advanceTimersByTime(1500); await Promise.resolve(); });
  fireEvent.pointerUp(button);
}

afterEach(() => vi.useRealTimers());

describe("RuntimePage", () => {
  it("shows III's state and no auto stop", () => {
    const base = state();
    const stopped = state({ domains: { ...base.domains, system: { ...base.domains.system, iii_state: "stopped" } } });
    const dispatch = vi.fn((commandId: string) => response(commandId));
    const { rerender } = render(<RuntimePage state={stopped} dispatchCommand={dispatch} />);
    const value = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;
    expect(value("III")).toBe("stopped");
    expect(screen.queryByText(/auto stop/i)).not.toBeInTheDocument();

    rerender(<RuntimePage state={base} dispatchCommand={dispatch} />);
    expect(value("III")).toBe("unknown");
  });

  it("warns while a PX4 log downloads and shows the daemon's refusal", async () => {
    vi.useFakeTimers();
    const base = state();
    const downloading = state({
      domains: {
        ...base.domains,
        flight_data: { px4_log: { state: "downloading", blocking: true, file: "2026-12-02_14-03-01Z.ulg", progress: 0.4, eta_seconds: 42 } },
      },
    });
    const refusal = "PX4 log 2026-12-02_14-03-01Z.ulg still downloading: 40 %, about 42 s left";
    const dispatch = vi.fn((commandId: string) =>
      commandId === "runtime.restart"
        ? Promise.resolve({
            request_id: "restart-1",
            command_id: "runtime.restart",
            accepted: false,
            message: refusal,
            rejection: { code: "conflict" as const, message: refusal, details: { daemon_code: "PX4_LOG_DOWNLOAD_IN_PROGRESS" } },
          })
        : response(commandId),
    );
    render(<RuntimePage state={downloading} dispatchCommand={dispatch} />);
    const banner = screen.getByRole("alert", { name: "PX4 log download in progress" });
    expect(banner).toHaveTextContent("PX4 log download in progress: arming is refused");
    expect(banner).toHaveTextContent("2026-12-02_14-03-01Z.ulg, 40 %, about 42 s left");
    await hold(within(document.querySelector(".runtime-mutation-grid") as HTMLElement).getByRole("button", { name: "Restart" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.restart", { cold: false });
    await act(async () => { for (let index = 0; index < 5; index += 1) await Promise.resolve(); });
    expect(screen.getByText(refusal)).toBeInTheDocument();
    expect(screen.getByText("Command rejected")).toBeInTheDocument();
  });

  it("loads status, entities, and services automatically and paginates them", async () => {
    const dispatch = vi.fn((commandId: string) => response(commandId));
    render(<RuntimePage state={state()} dispatchCommand={dispatch} />);

    await waitFor(() => expect(dispatch).toHaveBeenCalledWith("runtime.status"));
    expect(dispatch).toHaveBeenCalledWith("runtime.list_entities");
    expect(dispatch).toHaveBeenCalledWith("runtime.list_services");
    expect(await screen.findByText("node-1")).toBeInTheDocument();
    expect(screen.queryByText("node-11")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Next" })[0]);
    expect(screen.getByText("node-11")).toBeInTheDocument();
  });

  it("fills the inventory and keeps refreshing while the dispatcher changes on every state update", async () => {
    // The field GUI's dispatcher got a new identity on every runtime state
    // update: the inventory effect was torn down mid-refresh, its results
    // were discarded and the tables stayed on "Loading..." for good.
    vi.useFakeTimers();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const calls: string[] = [];
    const makeDispatch = () => vi.fn(async (commandId: string) => {
      calls.push(commandId);
      await gate;
      return response(commandId);
    });
    const { rerender } = render(<RuntimePage state={state()} dispatchCommand={makeDispatch()} />);
    expect(screen.getByText("Loading managed entities...")).toBeInTheDocument();
    for (let update = 0; update < 3; update += 1) {
      rerender(<RuntimePage state={state({ generated_at: `2026-05-27T18:00:0${update + 1}Z` })} dispatchCommand={makeDispatch()} />);
    }
    await act(async () => { release?.(); for (let index = 0; index < 10; index += 1) await Promise.resolve(); });
    expect(screen.getByText("node-1")).toBeInTheDocument();
    expect(screen.queryByText("Loading managed entities...")).not.toBeInTheDocument();
    expect(screen.queryByText("Loading daemon services...")).not.toBeInTheDocument();
    expect(screen.getByText("micro_ros_agent")).toBeInTheDocument();

    // The auto refresh keeps running across further identity changes.
    const before = calls.filter((id) => id === "runtime.list_entities").length;
    rerender(<RuntimePage state={state({ generated_at: "2026-05-27T18:00:09Z" })} dispatchCommand={makeDispatch()} />);
    await act(async () => { vi.advanceTimersByTime(5100); for (let index = 0; index < 10; index += 1) await Promise.resolve(); });
    expect(calls.filter((id) => id === "runtime.list_entities").length).toBeGreaterThan(before);
  });

  it("sends warm and cold whole-system restart explicitly", async () => {
    vi.useFakeTimers();
    const dispatch = vi.fn((commandId: string) => response(commandId));
    render(<RuntimePage state={state()} dispatchCommand={dispatch} />);
    await hold(within(document.querySelector(".runtime-mutation-grid") as HTMLElement).getByRole("button", { name: "Restart" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.restart", { cold: false });
    await act(async () => {
      for (let index = 0; index < 10; index += 1) await Promise.resolve();
    });
    const coldRestart = screen.getByRole("checkbox", { name: "Cold restart" });
    expect(coldRestart).toBeEnabled();
    fireEvent.click(coldRestart);
    expect(coldRestart).toBeChecked();
    await hold(within(document.querySelector(".runtime-mutation-grid") as HTMLElement).getByRole("button", { name: "Restart" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.restart", { cold: true });
  });

  it("shows the aircraft's in-flight refusal and overrides only an unknown state on request", async () => {
    vi.useFakeTimers();
    const refusal = "stop refused: PX4 reports the aircraft armed (a whole-stack stop takes III's PX4 modes away)";
    const dispatch = vi.fn((commandId: string, parameters?: Record<string, unknown>) =>
      commandId === "runtime.stop" && !parameters?.force
        ? Promise.resolve({
            request_id: "stop-1",
            command_id: "runtime.stop",
            accepted: false,
            message: refusal,
            rejection: { code: "conflict" as const, message: refusal, details: { daemon_code: "LIFECYCLE_REFUSED_IN_FLIGHT" } },
          })
        : response(commandId),
    );
    render(<RuntimePage state={state()} dispatchCommand={dispatch} />);
    const grid = () => within(document.querySelector(".runtime-mutation-grid") as HTMLElement);
    // Boot and start are never gated by the vehicle state (in-flight recovery).
    expect(screen.getByText(/Boot, start and single-entity commands always run/)).toBeInTheDocument();
    await hold(grid().getByRole("button", { name: "Stop" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.stop", undefined);
    await act(async () => { for (let index = 0; index < 5; index += 1) await Promise.resolve(); });
    expect(screen.getByText(refusal)).toBeInTheDocument();
    const override = screen.getByRole("checkbox", { name: "Override an unknown vehicle state" });
    fireEvent.click(override);
    await act(async () => { for (let index = 0; index < 10; index += 1) await Promise.resolve(); });
    await hold(grid().getByRole("button", { name: "Stop" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.stop", { force: true });
    await act(async () => { for (let index = 0; index < 10; index += 1) await Promise.resolve(); });
    await hold(grid().getByRole("button", { name: "Restart" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.restart", { cold: false, force: true });
    await act(async () => { for (let index = 0; index < 10; index += 1) await Promise.resolve(); });
    await hold(grid().getByRole("button", { name: "Shutdown" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.shutdown", { force: true });
  });

  it("exposes disabled mutation reasons as accessible descriptions", () => {
    const disconnected = state({ connection: { connected: false, stale: true, reconnect_attempt: 1, next_reconnect_delay_ms: 1000, commands_disabled_reason: "Disconnected from runtime API." } });
    render(<RuntimePage state={disconnected} dispatchCommand={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Restart" })).toHaveAccessibleDescription("Disconnected from runtime API.");
    expect(screen.getByRole("checkbox", { name: "Cold restart" })).toBeDisabled();
  });

  it("applies pending constants with a cold restart of III, also with the stack stopped", async () => {
    vi.useFakeTimers();
    const base = state();
    const stopped = state({
      domains: {
        ...base.domains,
        system: { ...base.domains.system, active: false },
        configuration: {
          source_availability: "available", freshness: "fresh",
          latest: { manifest: { status: { pending_restart: true, pending_constant_names: ["/control/immutable_name"] }, nodes: [] } },
        },
      },
    });
    const dispatch = vi.fn((commandId: string) => response(commandId));
    render(<RuntimePage state={stopped} dispatchCommand={dispatch} />);
    expect(screen.getByText(/restarts III cold/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Apply pending constants" });
    expect(button).not.toHaveAccessibleDescription();
    await hold(button);
    expect(dispatch.mock.calls.some(([commandId]) => commandId === "runtime.parameter_cold_restart")).toBe(true);
  });

  it("disables restart and start while the flight controller reboots", () => {
    const base = state();
    const rebooting = state({
      domains: {
        ...base.domains,
        flight_data: { px4_reboot: { active: true, state: "returning", id: 1, elapsed_seconds: 14, overdue: false } },
      },
    });
    const reason = "The flight controller is rebooting; boot, start and restart wait until PX4 is back.";
    const grid = () => within(document.querySelector(".runtime-mutation-grid") as HTMLElement);
    const { rerender } = render(<RuntimePage state={rebooting} dispatchCommand={vi.fn()} />);
    expect(grid().getByRole("button", { name: "Restart" })).toHaveAccessibleDescription(reason);
    expect(grid().getByRole("button", { name: "Stop" })).not.toHaveAccessibleDescription(reason);

    const stopped = state({
      domains: {
        ...rebooting.domains,
        system: { ...base.domains.system, active: false },
      },
    });
    rerender(<RuntimePage state={stopped} dispatchCommand={vi.fn()} />);
    expect(grid().getByRole("button", { name: "Start" })).toHaveAccessibleDescription(reason);
  });

  it("dispatches exact row and bulk entity scopes with dependency and cold choices", async () => {
    vi.useFakeTimers();
    const dispatch = vi.fn((commandId: string) => response(commandId));
    render(<RuntimePage state={state()} dispatchCommand={dispatch} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByText("node-1")).toBeInTheDocument();

    const firstRow = screen.getByText("node-1").closest("tr")!;
    await hold(within(firstRow).getByRole("button", { name: "Stop" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.stop", { select_nodes: ["node-1"], include_dependencies: false, cleanup: true });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    fireEvent.click(screen.getByRole("checkbox", { name: "Select node-1" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select node-2" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Include dependencies" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Cold restart" }));
    await hold(screen.getByRole("button", { name: "Restart 2 selected" }));
    expect(dispatch).toHaveBeenCalledWith("runtime.restart", { select_nodes: ["node-1", "node-2"], cold: true, include_dependencies: true });
  });

  it("selects a page or all entities and never enables an empty bulk action", async () => {
    const dispatch = vi.fn((commandId: string) => response(commandId));
    render(<RuntimePage state={state()} dispatchCommand={dispatch} />);
    await screen.findByText("node-1");
    expect(screen.getByRole("button", { name: "Start 0 selected" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select current page" }));
    expect(screen.getByRole("button", { name: "Start 10 selected" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Select all 12" }));
    expect(screen.getByRole("button", { name: "Shutdown 12 selected" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByRole("button", { name: "Shutdown 0 selected" })).toBeDisabled();
  });

  it("keeps service lifecycle state-aware and logs independently accessible", async () => {
    const dispatch = vi.fn((commandId: string) => response(commandId));
    const openLogs = vi.fn();
    render(<RuntimePage state={state()} dispatchCommand={dispatch} onOpenLogs={openLogs} />);
    const service = (await screen.findByText("micro_ros_agent")).closest("tr")!;
    expect(within(service).getByRole("button", { name: "Start service" })).toBeDisabled();
    expect(within(service).getByRole("button", { name: "Stop service" })).toBeEnabled();
    fireEvent.click(within(service).getByRole("button", { name: "Logs" }));
    expect(openLogs).toHaveBeenCalledWith("micro_ros_agent");
  });
});
