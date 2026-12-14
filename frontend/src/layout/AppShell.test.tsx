import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RuntimeStoreState } from "../state";
import { AppShell, type AppShellProps } from "./AppShell";
import { pageForPath, pathForPage } from "./routes";

function accepted(commandId: string) {
  return Promise.resolve({
    request_id: `request-${commandId}`,
    command_id: commandId,
    accepted: true,
    message: `${commandId} is transitioning`,
  });
}

function renderAppShell(props: Partial<AppShellProps> = {}) {
  return render(
    <AppShell
      onHold={() => accepted("px4.hold")}
      onCancelOperation={() => accepted("custom_operation.cancel")}
      {...props}
    />,
  );
}

function state(): RuntimeStoreState {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    domains: {
      system: { api_state: "running", daemon_state: "active", freshness: "fresh" },
      vehicle: { armed: true, in_air: true, nav_state: "mission", battery_remaining: 0.49, freshness: "fresh" },
      control: { owner: "browser", freshness: "fresh" },
      mission: {
        active_spec_id: "inspection",
        mission_state: "active",
        freshness: "fresh",
        modes: [{ mode_key: "reach_cable", display_name: "Reach Cable", registered: true, active: true, tree_running: true, tree_finished: false, freshness: "fresh" }],
        intents: [{ intent_key: "trigger_recharge_now", label: "Recharge now", service_name: "/recharge", flag_name: "recharge", value: true, sequence_id: 1, lifecycle: "effect_active" }],
      },
      operation: { active_operation_id: "hover-target", status: "running", freshness: "fresh" },
      configuration: {
        pending_edits: true,
        freshness: "fresh",
        latest: {
          manifest: {
            status: {
              pending_edits: false,
              unsaved: false,
              non_default: false,
              loaded_snapshot_id: "tracked/default.yaml",
              default_snapshot_id: "tracked/default.yaml",
              badges: [],
            },
            available_snapshots: [],
            nodes: [
              {
                node_id: "controller",
                label: "Controller",
                groups: [
                  {
                    group_id: "gains",
                    label: "Control gains",
                    node_id: "controller",
                    parameters: [
                      {
                        node_id: "controller",
                        group_id: "gains",
                        name: "/control/gains/p",
                        value_type: "float",
                        current_value: 1.2,
                        loaded_value: 1.2,
                        default_value: 1.0,
                        constraints: { minimum: 0, maximum: 10 },
                        restart_required: "none",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      flight_data: { freshness: "fresh", source_availability: "available", recording: { active: true, size_bytes: 28000000 }, storage: { free_bytes: 52000000000 }, px4_log: { state: "idle", blocking: false } },
    },
    events: [
      {
        event_id: "warning-1",
        source: "runtime",
        transport_source: "runtime",
        category: "health",
        severity: "warning",
        message: "stale perception",
      },
    ],
    command_results: [],
    connection: {
      connected: true,
      stale: false,
      reconnect_attempt: 0,
      next_reconnect_delay_ms: null,
      commands_disabled_reason: null,
    },
  };
}

describe("AppShell", () => {
  beforeEach(() => localStorage.clear());

  it("renders Dashboard first by default with a persistent status bar", () => {
    renderAppShell({ state: state() });

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    const navButtons = within(screen.getByLabelText("Operator pages")).getAllByRole("button");
    expect(navButtons[0]).toHaveTextContent("Dashboard");
    expect(navButtons[1]).toHaveTextContent("Mission");
    expect(screen.getByLabelText("Global runtime status")).toBeInTheDocument();
    expect(screen.getByText("running / active")).toBeInTheDocument();
    expect(screen.getByText("49% / armed / mission / fresh")).toBeInTheDocument();
    expect(screen.getByText("pending edits")).toBeInTheDocument();
    expect(screen.getByText("REC / 26.7 MiB / 48.4 GiB free")).toBeInTheDocument();
    expect(screen.getByText("Reach Cable / Recharge now: effect active")).toBeInTheDocument();
    expect(screen.getByText("1 warning")).toBeInTheDocument();
    expect(document.querySelector(".operator-console")).toHaveAttribute("data-min-viewport", "1440x900");
  });

  it("does not count the surfaces a profile lacks as dashboard issues", () => {
    const optiTrack = state();
    optiTrack.domains.perception = { freshness: "unknown", source_availability: "unavailable", degraded_reason: "perception status topics have not been received" };
    optiTrack.domains.powerline = { freshness: "unknown", source_availability: "unavailable", degraded_reason: "powerline status topics have not been received" };
    optiTrack.domains.payload = { freshness: "unknown", source_availability: "unavailable", degraded_reason: "payload status topics have not been received" };
    const { rerender } = renderAppShell({ state: optiTrack });
    expect(screen.getByRole("status")).toHaveTextContent("3 issues");

    optiTrack.domains.system = { ...optiTrack.domains.system, capabilities: { profile: "opti_track", payload_available: false, perception_available: false } };
    rerender(<AppShell state={optiTrack} onHold={() => accepted("px4.hold")} onCancelOperation={() => accepted("custom_operation.cancel")} />);

    expect(screen.getByRole("status")).toHaveTextContent("Live status");
  });

  it("shows the gripper's state in the status bar and opens the Payload page", () => {
    const armed = state();
    armed.domains.payload = {
      gripper_status: "open",
      freshness: "fresh",
      latest: { gripper_state: "armed", gripper_state_label: "Armed (waiting for cable)" },
    };
    renderAppShell({ state: armed, dispatchCommand: vi.fn() });
    const bar = within(screen.getByLabelText("Global runtime status"));
    const gripper = bar.getByRole("button", { name: /Gripper/ });
    expect(gripper).toHaveTextContent("Armed (waiting for cable)");

    fireEvent.click(gripper);
    expect(screen.getByRole("heading", { name: "Payload" })).toBeInTheDocument();
    expect(document.querySelector(".page-context")).toHaveTextContent("Gripper: Armed (waiting for cable)");
  });

  it("has no gripper in the status bar of a profile without payload", () => {
    const optiTrack = state();
    optiTrack.domains.system = { ...optiTrack.domains.system, capabilities: { profile: "opti_track", payload_available: false } };
    renderAppShell({ state: optiTrack });

    const bar = within(screen.getByLabelText("Global runtime status"));
    expect(bar.queryByRole("button", { name: /Gripper/ })).not.toBeInTheDocument();
  });

  it("shows III's state in the status bar", () => {
    const stopped = state();
    stopped.domains.system = { ...stopped.domains.system, iii_state: "stopped" };
    const { rerender } = renderAppShell({ state: stopped });
    const bar = within(screen.getByLabelText("Global runtime status"));
    expect(bar.getByText("running / active / III stopped")).toBeInTheDocument();

    const running = state();
    running.domains.system = { ...running.domains.system, iii_state: "running" };
    rerender(<AppShell state={running} onHold={() => accepted("px4.hold")} onCancelOperation={() => accepted("custom_operation.cancel")} />);
    expect(bar.getByText("running / active / III running")).toBeInTheDocument();
  });

  it("shows a PX4 log download in the status bar and as a banner on every page", () => {
    const downloading = state();
    downloading.domains.flight_data = {
      ...downloading.domains.flight_data,
      px4_log: { state: "downloading", blocking: true, file: "2026-12-02_14-03-01Z.ulg", progress: 0.4, size_bytes: 16000000, eta_seconds: 42 },
    };
    renderAppShell({ state: downloading });
    const bar = within(screen.getByLabelText("Global runtime status"));
    expect(bar.getByText("PX4 log downloading / 40 % / 42 s left")).toBeInTheDocument();
    expect(bar.getByRole("button", { name: /Flight data/ })).toHaveClass("status-item--alert");
    expect(bar.getByText("running / active / waiting for the PX4 log")).toBeInTheDocument();
    const banner = screen.getByRole("alert", { name: "PX4 log download in progress" });
    expect(banner).toHaveTextContent("PX4 log download in progress: arming is refused");
    expect(banner).toHaveTextContent("2026-12-02_14-03-01Z.ulg, 40 % of 15.3 MiB, about 42 s left");

    fireEvent.click(bar.getByRole("button", { name: /Flight data/ }));
    expect(screen.getByRole("heading", { name: "Flight data" })).toBeInTheDocument();
    // The Flight data page shows its own banner, once.
    expect(screen.getAllByRole("alert", { name: "PX4 log download in progress" })).toHaveLength(1);
  });

  it("shows a planned flight controller reboot instead of a vehicle fault", () => {
    const rebooting = state();
    rebooting.events = [
      { event_id: "reboot-1", source: "runtime", transport_source: "runtime", category: "px4_link", severity: "info", message: "PX4's link dropped: the flight controller is rebooting (planned, link dropped, waiting for PX4's heartbeat)" },
    ];
    rebooting.domains.vehicle = {
      armed: false, in_air: false, nav_state: null, freshness: "stale", source_availability: "degraded",
      degraded_reason: "flight controller rebooting (planned, link dropped, waiting for PX4's heartbeat): PX4 MAVSDK connection lost",
    };
    rebooting.domains.flight_data = {
      ...rebooting.domains.flight_data,
      px4_link: { connected: false, error: "PX4 heartbeat lost" },
      px4_reboot: { active: true, state: "returning", id: 1, requested_at: "2026-12-03T19:20:00Z", elapsed_seconds: 14, link_dropped_after_seconds: 1.2, timeout_seconds: 180, overdue: false },
    };
    renderAppShell({ state: rebooting });

    const bar = within(screen.getByLabelText("Global runtime status"));
    expect(bar.getByText("rebooting: waiting for PX4's heartbeat / 14 s")).toBeInTheDocument();
    expect(bar.getByRole("button", { name: /^PX4/ })).not.toHaveClass("status-item--alert");
    expect(bar.getByText("nominal")).toBeInTheDocument();
    expect(bar.getByText("running / active / PX4 rebooting")).toBeInTheDocument();
    // No operator warning, and the stale vehicle is not a dashboard issue.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelector(".page-context")).toHaveTextContent("PX4 rebooting");
    const banner = screen.getByLabelText("Flight controller reboot");
    expect(banner).toHaveTextContent("Flight controller rebooting (planned)");
    const stages = within(banner).getAllByRole("listitem");
    expect(stages.map((stage) => stage.getAttribute("data-status"))).toEqual(["done", "done", "current", "pending", "pending"]);
    expect(stages[1]).toHaveTextContent("Link dropped+1 s");
    expect(stages[2]).toHaveTextContent("Heartbeat backwaiting, 14 s");
    const vehiclePanel = screen.getByRole("heading", { name: "Vehicle" }).closest("section")!;
    expect(vehiclePanel).toHaveClass("diagnostic-panel--rebooting");
    expect(vehiclePanel).toHaveTextContent("PX4 reboot");

    fireEvent.click(bar.getByRole("button", { name: /^PX4/ }));
    expect(screen.getByRole("heading", { name: "Flight Controller Reboot" })).toBeInTheDocument();
    expect(document.querySelector(".page-context")).toHaveTextContent("rebooting: waiting for PX4's heartbeat / 14 s");
  });

  it("alerts when a flight controller reboot is overdue", () => {
    const overdue = state();
    overdue.events = [];
    overdue.domains.flight_data = {
      ...overdue.domains.flight_data,
      px4_link: { connected: false },
      px4_reboot: { active: true, state: "returning", id: 1, elapsed_seconds: 185, link_dropped_after_seconds: 1.2, timeout_seconds: 180, overdue: true },
    };
    renderAppShell({ state: overdue });

    const banner = screen.getByRole("alert", { name: "Flight controller reboot" });
    expect(banner).toHaveTextContent("Flight controller reboot overdue");
    expect(banner).toHaveTextContent("PX4 is not back after 3 min 05 s (timeout 3 min 00 s)");
    const bar = within(screen.getByLabelText("Global runtime status"));
    expect(bar.getByRole("button", { name: /^PX4/ })).toHaveClass("status-item--alert");
  });

  it("labels configuration unchanged when no edits are pending", () => {
    const unchanged = state();
    unchanged.domains.configuration!.pending_edits = false;
    unchanged.domains.configuration!.unsaved = true;

    renderAppShell({ state: unchanged });

    expect(within(screen.getByLabelText("Global runtime status")).getByText("unchanged")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Global runtime status")).queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("keeps pending command transitions explicit on every page", () => {
    const pending = state();
    pending.command_results = [{
      request_id: "mission-start",
      command_id: "mission.activate",
      status: "accepted",
      timestamp: "2026-05-27T18:01:00Z",
    }];
    pending.domains.control = {
      owner: "transitioning",
      freshness: "fresh",
      latest: { transition: { request_id: "mission-start", status: "transitioning" } },
    };
    renderAppShell({ state: pending });

    expect(screen.getByText("Command accepted")).toBeInTheDocument();
    expect(screen.getByText("Awaiting transition confirmation")).toBeInTheDocument();
    fireEvent.click(within(screen.getByLabelText("Operator pages")).getByRole("button", { name: "Map" }));
    expect(screen.getByText("mission.activate")).toBeInTheDocument();
  });

  it("does not render a historical accepted command after its owner is idle", () => {
    const stale = state();
    stale.command_results = [{
      request_id: "old-operation",
      command_id: "custom_operation.cable_aware_fly_to_position.start",
      action_id: "old-action",
      status: "running",
      timestamp: "2026-05-27T17:59:00Z",
    }];
    stale.domains.control = { owner: "px4_hold", freshness: "fresh", latest: { transition: null } };
    stale.domains.operation = {
      active_operation_id: null,
      status: "custom_operation_idle",
      freshness: "fresh",
      latest: { operation_active: false },
    };

    renderAppShell({ state: stale });

    expect(screen.queryByText("Awaiting transition confirmation")).not.toBeInTheDocument();
  });

  it("retains actionable warnings until the operator acknowledges them", () => {
    const { unmount } = renderAppShell({ state: state() });

    expect(screen.getByRole("alert")).toHaveTextContent("stale perception");
    fireEvent.click(screen.getByRole("button", { name: "Open details" }));
    expect(screen.getByRole("heading", { name: "Logs" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
    expect(screen.queryByText("stale perception")).not.toBeInTheDocument();
    expect(localStorage.getItem("iii-drone-acknowledged-alerts-v1")).toContain("event:warning-1");

    unmount();
    renderAppShell({ state: state() });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the status bar visible while navigating between pages", () => {
    renderAppShell({ state: state() });

    fireEvent.click(within(screen.getByLabelText("Operator pages")).getByRole("button", { name: "Runtime" }));

    expect(screen.getByRole("heading", { name: "Runtime" })).toBeInTheDocument();
    expect(screen.getByLabelText("Global runtime status")).toBeInTheDocument();
  });

  it("labels unknown vehicle booleans explicitly instead of treating them as false", () => {
    const unknown = state();
    unknown.domains.vehicle = { freshness: "unknown" };

    renderAppShell({ state: unknown });

    expect(screen.getByText("battery unknown / armed unknown / mode unknown / unknown")).toBeInTheDocument();
  });

  it("status bar items navigate to relevant detail pages", () => {
    renderAppShell({ state: state() });
    const statusBar = screen.getByLabelText("Global runtime status");

    fireEvent.click(within(statusBar).getByRole("button", { name: /Config/ }));
    expect(screen.getByRole("heading", { name: "Configuration" })).toBeInTheDocument();

    fireEvent.click(within(statusBar).getByRole("button", { name: /Flight data/ }));
    expect(screen.getByRole("heading", { name: "Flight data" })).toBeInTheDocument();

    fireEvent.click(within(statusBar).getByRole("button", { name: /PX4/ }));
    expect(screen.getByRole("heading", { name: "Flight" })).toBeInTheDocument();
  });

  it("wires Hold and active custom-operation cancel actions exactly once and reports transitions", async () => {
    const onHold = vi.fn(() => accepted("px4.hold"));
    const onCancelOperation = vi.fn(() => accepted("custom_operation.cancel"));
    renderAppShell({ state: state(), onHold, onCancelOperation });

    const holdButton = screen.getByRole("button", { name: "Hold" });
    const cancelButton = screen.getByRole("button", { name: "Cancel operation" });
    fireEvent.pointerDown(holdButton);
    fireEvent.pointerUp(holdButton);
    fireEvent.pointerDown(cancelButton);
    fireEvent.pointerUp(cancelButton);

    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onCancelOperation).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("px4.hold is transitioning")).toBeInTheDocument();
    expect(await screen.findByText("custom_operation.cancel is transitioning")).toBeInTheDocument();
  });

  it("shows a rejected global action without dispatching it again", async () => {
    const onHold = vi.fn().mockResolvedValue({
      request_id: "hold-rejected",
      command_id: "px4.hold",
      accepted: false,
      message: "Hold rejected",
      rejection: { code: "invalid_state", message: "PX4 state changed before dispatch" },
    });
    renderAppShell({ state: state(), onHold });

    const holdButton = screen.getByRole("button", { name: "Hold" });
    fireEvent.pointerDown(holdButton);
    fireEvent.pointerUp(holdButton);

    await waitFor(() => expect(screen.getByText("Command rejected")).toBeInTheDocument());
    expect(screen.getByText("PX4 state changed before dispatch")).toBeInTheDocument();
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it("disables Hold when runtime commands are disabled", () => {
    const onHold = vi.fn();
    const disconnected = {
      ...state(),
      connection: {
        connected: false,
        stale: true,
        reconnect_attempt: 1,
        next_reconnect_delay_ms: 1000,
        commands_disabled_reason: "Disconnected from runtime API.",
      },
    };
    renderAppShell({ state: disconnected, onHold });

    fireEvent.pointerUp(screen.getByRole("button", { name: "Hold" }));

    expect(onHold).not.toHaveBeenCalled();
    expect(screen.getAllByText("Disconnected from runtime API.")).not.toHaveLength(0);
  });

  it("prompts Stay or Discard before leaving configuration with pending edits", () => {
    renderAppShell({ state: state(), dispatchCommand: vi.fn() });
    const nav = screen.getByLabelText("Operator pages");

    fireEvent.click(within(nav).getByRole("button", { name: "Configuration" }));
    fireEvent.change(screen.getByLabelText("/control/gains/p"), { target: { value: "2.5" } });
    fireEvent.click(within(nav).getByRole("button", { name: "Runtime" }));

    expect(screen.getByRole("dialog", { name: "Pending edits" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(screen.getByRole("heading", { name: "Configuration" })).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole("button", { name: "Runtime" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));

    expect(screen.getByRole("heading", { name: "Runtime" })).toBeInTheDocument();
  });
});

describe("AppShell page URLs", () => {
  beforeEach(() => localStorage.clear());

  function goBack(path: string) {
    act(() => {
      window.history.replaceState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  }

  it("gives every page its own path and reads each back", () => {
    const pages = ["dashboard", "mission", "payload", "perception", "configuration", "flight-data", "logs", "map", "flight", "operations", "runtime"] as const;
    const paths = pages.map(pathForPage);
    expect(new Set(paths).size).toBe(pages.length);
    expect(pathForPage("dashboard")).toBe("/");
    expect(pathForPage("operations")).toBe("/custom-operations");
    for (const page of pages) {
      expect(pageForPath(pathForPage(page))).toBe(page);
      expect(pageForPath(`${pathForPage(page)}/`.replace("//", "/"))).toBe(page);
    }
    expect(pageForPath("/no-such-page")).toBeNull();
  });

  it("opens the page its URL names, as after a reload or a deep link", () => {
    window.history.replaceState(null, "", "/custom-operations");
    renderAppShell({ state: state() });

    expect(screen.getByRole("heading", { name: "Custom operations" })).toBeInTheDocument();
    expect(within(screen.getByLabelText("Operator pages")).getByRole("button", { name: "Custom operations" })).toHaveAttribute("aria-current", "page");
    expect(document.title).toBe("Custom operations · III Drone Ground Control");
  });

  it("shows the start page for an unknown path and corrects the URL", () => {
    window.history.replaceState(null, "", "/no-such-page");
    renderAppShell({ state: state() });

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("puts each page change in the URL, and back and forward move between pages", () => {
    renderAppShell({ state: state() });
    const nav = screen.getByLabelText("Operator pages");
    const lengthBefore = window.history.length;

    fireEvent.click(within(nav).getByRole("button", { name: "Mission" }));
    expect(window.location.pathname).toBe("/mission");
    fireEvent.click(within(nav).getByRole("button", { name: "Flight data" }));
    expect(window.location.pathname).toBe("/flight-data");
    expect(window.history.length).toBe(lengthBefore + 2);
    // The page already shown adds no history entry.
    fireEvent.click(within(nav).getByRole("button", { name: "Flight data" }));
    expect(window.history.length).toBe(lengthBefore + 2);

    goBack("/mission");
    expect(screen.getByRole("heading", { name: "Mission" })).toBeInTheDocument();
    goBack("/");
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    goBack("/flight-data");
    expect(screen.getByRole("heading", { name: "Flight data" })).toBeInTheDocument();
  });

  it("status bar links change the URL too", () => {
    renderAppShell({ state: state() });

    fireEvent.click(within(screen.getByLabelText("Global runtime status")).getByRole("button", { name: /Runtime/ }));

    expect(screen.getByRole("heading", { name: "Runtime" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/runtime");
  });

  it("asks before Back leaves staged configuration edits, and stays on the configuration URL", () => {
    window.history.replaceState(null, "", "/configuration");
    renderAppShell({ state: state(), dispatchCommand: vi.fn() });
    fireEvent.change(screen.getByLabelText("/control/gains/p"), { target: { value: "2.5" } });

    goBack("/mission");

    expect(screen.getByRole("dialog", { name: "Pending edits" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Configuration" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/configuration");

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByRole("heading", { name: "Mission" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/mission");
  });
});
