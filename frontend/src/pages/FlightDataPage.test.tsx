import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FlightDataClient } from "../api/flightData";
import type { CommandResponse, FlightDataDomainState, FlightTimeline } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";
import { cutFlightDisabledReason } from "../format/flightData";
import { FlightDataPage } from "./FlightDataPage";

function flightData(overrides: Partial<FlightDataDomainState> = {}): FlightDataDomainState {
  return {
    freshness: "fresh",
    source_availability: "available",
    source_label: "system_daemon",
    root: "/home/iii/ws/flight-data",
    profile: "opti_track",
    flight: {
      id: "2026-12-02_14-02-10Z",
      dir: "/home/iii/ws/flight-data/opti_track/2026-12-02/2026-12-02_14-02-10Z",
      started_at: "2026-12-02T14:02:10Z",
      start_reason: "cut",
      armed: false,
      in_air: false,
      takeoffs: 1,
      airborne_seconds: 412,
      missions: ["opti-track-hover"],
      mission_active: true,
      mission_id: "opti-track-hover",
      custom_operation_active: false,
      gripper_closed: null,
      cut_hold: "mission",
      flown: true,
    },
    recording: {
      active: true,
      pid: 4242,
      bag_dir: "/home/iii/ws/flight-data/opti_track/2026-12-02/2026-12-02_14-02-10Z/rosbag",
      size_bytes: 28_000_000,
      topic_count: 31,
      started_at: "2026-12-02T14:02:11Z",
      error: null,
    },
    px4_link: { connected: true, armed: false, in_air: false, landed_state: "on_ground", error: null },
    px4_log: {
      state: "downloading",
      blocking: true,
      file: "2026-12-02_14-03-01Z.ulg",
      flight_id: "2026-12-02_13-40-02Z",
      size_bytes: 16_000_000,
      progress: 0.4,
      eta_seconds: 42,
      pending_count: 3,
      pending_bytes: 48_000_000,
      missing_count: 1,
      unattributed_count: 0,
      request: {
        id: "pull-1",
        flights: ["2026-12-02_13-40-02Z"],
        state: "running",
        files: [],
        done: 1,
        total: 2,
        started_at: "2026-12-02T14:04:00Z",
      },
      sd_card: { dirs_max: 7, free_bytes: 8_000_000_000, total_bytes: 16_000_000_000, log_count: 12, listed_bytes: 900_000_000, error: null },
      at_risk: [],
      warning: null,
      last_listed_at: "2026-12-02T14:02:12Z",
      last_pulled: { file: "2026-12-02_13-41-00Z.ulg", flight_id: "2026-12-02_13-40-02Z", size_bytes: 12_000_000, at: "2026-12-02T14:04:30Z" },
      arming_lock: { engaged: true, acknowledged: true, ack_age_seconds: 0.4, detail: null },
      last_error: null,
      detail: "downloading the logs iii flight-data pull asked for",
    },
    storage: { used_bytes: 2_000_000_000, budget_bytes: 40_000_000_000, min_free_bytes: 15_000_000_000, free_bytes: 50_000_000_000 },
    flights: [
      {
        id: "2026-12-01_09-58-00Z",
        started_at: "2026-12-01T09:58:00Z",
        ended_at: "2026-12-01T10:00:00Z",
        flown: false,
        takeoffs: 0,
        px4_logs: [{ file: "2026-12-01_10-00-00Z.ulg", size: 12_000_000, state: "on_px4", listed: "2026-12-01T10:00:00Z" }],
        size_bytes: 13_000_000,
      },
      {
        id: "2026-12-02_14-02-10Z",
        started_at: "2026-12-02T14:02:10Z",
        open: true,
        flown: null,
        takeoffs: 1,
        airborne_seconds: 412,
        missions: ["opti-track-hover"],
        size_bytes: 28_100_000,
      },
      {
        id: "2026-12-02_13-40-02Z",
        started_at: "2026-12-02T13:40:02Z",
        ended_at: "2026-12-02T14:02:10Z",
        flown: true,
        takeoffs: 2,
        airborne_seconds: 125,
        missions: ["opti-track-hover", "opti-track-maneuvers"],
        px4_logs: [
          { file: "2026-12-02_13-41-00Z.ulg", size: 100, state: "pulled" },
          { file: "2026-12-02_14-03-01Z.ulg", size: 16_000_000, state: "downloading" },
          { file: "2026-12-02_13-55-00Z.ulg", size: 200, state: "missing" },
        ],
        rosbag_size_bytes: 1_000_000,
        size_bytes: 17_000_000,
      },
      {
        id: "2026-12-02_10-00-00Z",
        started_at: "2026-12-02T10:00:00Z",
        cut_off: true,
        flown: true,
        takeoffs: 1,
        airborne_seconds: 30,
        // Written by an older daemon: pending is on PX4, staged is pulled.
        px4_logs: [
          { file: "2026-12-02_10-00-30Z.ulg", size: 300, state: "staged" },
          { file: "2026-12-02_10-01-30Z.ulg", size: 300, state: "pending" },
        ],
      },
    ],
    ...overrides,
  };
}

function state(data: FlightDataDomainState | null = flightData()): RuntimeStoreState {
  return {
    generated_at: "2026-12-02T14:05:00Z",
    domains: { flight_data: data ?? undefined },
    events: [],
    command_results: [],
    connection: { connected: true, stale: false, reconnect_attempt: 0, next_reconnect_delay_ms: null, commands_disabled_reason: null },
  };
}

const value = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

const TIMELINE: FlightTimeline = {
  flight: { id: "2026-12-02_13-40-02Z", started_at: "2026-12-02T13:40:02Z", ended_at: "2026-12-02T14:02:10Z" },
  events: [
    { t: "2026-12-02T13:40:02Z", event: "flight_opened", fields: { reason: "cut" } },
    { t: "2026-12-02T13:41:00Z", event: "armed", fields: {} },
  ],
  segments: [
    { kind: "ground", label: "Ground before first arm", start: "2026-12-02T13:40:02Z", end: "2026-12-02T13:41:00Z", duration_seconds: 58, details: {} },
    { kind: "airborne", label: "Airborne 1", start: "2026-12-02T13:41:05Z", end: "2026-12-02T13:43:10Z", duration_seconds: 125, details: {} },
    {
      kind: "mission",
      label: "Mission opti-track-hover",
      start: "2026-12-02T13:41:30Z",
      end: "2026-12-02T13:43:00Z",
      duration_seconds: 90,
      details: { mission_id: "opti-track-hover", result: "succeeded" },
    },
  ],
  unreadable_lines: 0,
};

describe("FlightDataPage", () => {
  it("shows a PX4 log download in progress prominently: arming is refused", () => {
    render(<FlightDataPage state={state()} />);

    const banner = screen.getByRole("alert", { name: "PX4 log download in progress" });
    expect(banner).toHaveTextContent("PX4 log download in progress: arming is refused");
    expect(banner).toHaveTextContent("2026-12-02_14-03-01Z.ulg, 40 % of 15.3 MiB, about 42 s left (log 2 of 2)");
    expect(banner).toHaveTextContent("III's arming authority has PX4 deny arming until it ends");
    expect(within(banner).getByRole("progressbar", { name: "PX4 log download progress" })).toHaveAttribute("value", "0.4");
    expect(value("State")).toBe("downloading (arming refused)");
    expect(value("On PX4")).toBe("3 logs (45.8 MiB)");
    expect(value("Missing")).toBe("1");
    expect(value("Downloading")).toBe("2026-12-02_14-03-01Z.ulg into 2026-12-02_13-40-02Z");
    expect(value("Progress")).toBe("40 % of 15.3 MiB");
    expect(value("Time left")).toBe("42 s");
    expect(value("Pull request")).toBe("running: 1/2 logs");
    expect(value("PX4 SD card")).toBe("7.5 GiB free of 14.9 GiB, 12 logs listed");
    expect(value("Arming check")).toBe("refusing arming");
    expect(value("Last listed")).toBe("2026-12-02 14:02:12Z");
    expect(value("Last pulled")).toBe("2026-12-02_13-41-00Z.ulg into 2026-12-02_13-40-02Z (11.4 MiB) at 2026-12-02 14:04:30Z");
    expect(value("PX4 link")).toBe("connected / on_ground");
    const px4Logs = screen.getByRole("heading", { name: "PX4 Logs" }).closest("section") as HTMLElement;
    expect(within(px4Logs).getByText("iii flight-data pull --latest")).toBeInTheDocument();
    expect(within(px4Logs).getByText("iii flight-data pull --all")).toBeInTheDocument();
    expect(screen.queryByText(/auto stop/i)).not.toBeInTheDocument();
  });

  it("shows no banner while no download runs and warns of PX4's log rotation", () => {
    const idle = flightData();
    idle.px4_log = {
      ...idle.px4_log,
      blocking: false,
      state: "idle",
      file: null,
      progress: null,
      eta_seconds: null,
      request: null,
      sd_card: null,
      arming_lock: { engaged: false, acknowledged: true },
      warning: "PX4 keeps 7 day folders: logs still on PX4 may be deleted at its next boot.",
      at_risk: [{ flight_id: "2026-12-01_09-58-00Z", file: "2026-12-01_10-00-00Z.ulg", size: 12_000_000 }],
    };
    render(<FlightDataPage state={state(idle)} />);
    expect(screen.queryByRole("alert", { name: "PX4 log download in progress" })).not.toBeInTheDocument();
    const warning = screen.getByRole("alert", { name: "PX4 log rotation warning" });
    expect(warning).toHaveClass("px4-log-warning");
    expect(warning).toHaveTextContent("PX4 keeps 7 day folders: logs still on PX4 may be deleted at its next boot.");
    expect(warning).toHaveTextContent("2026-12-01_10-00-00Z.ulg of 2026-12-01_09-58-00Z (11.4 MiB)");
    expect(value("State")).toBe("idle");
    expect(value("Downloading")).toBe("none");
    expect(value("Progress")).toBe("not downloading");
    expect(value("Pull request")).toBe("none");
    expect(value("PX4 SD card")).toBe("unknown");
    expect(value("Arming check")).toBe("allows arming");
  });

  it("shows the open flight, the recording and the storage", () => {
    render(<FlightDataPage state={state()} />);

    expect(value("Flight")).toBe("2026-12-02_14-02-10Z");
    expect(value("Since")).toBe("2026-12-02 14:02:10Z (cut)");
    expect(value("Aircraft")).toBe("disarmed / on the ground");
    expect(value("Takeoffs")).toBe("1 (6 min 52 s airborne)");
    expect(value("Mission")).toBe("active (opti-track-hover)");
    expect(value("Hold")).toBe("held open by the active mission");
    expect(value("Recorder")).toBe("Recording");
    expect(value("Topics")).toBe("31");
    expect(value("Size")).toBe("26.7 MiB");
    expect(value("Used")).toBe("1.9 GiB of 37.3 GiB");
    expect(value("Free")).toBe("46.6 GiB");
  });

  it("warns when unpulled flights are kept over the storage limits", () => {
    const short = flightData();
    short.storage = {
      ...short.storage,
      free_bytes: 10_000_000_000,
      hard_floor_bytes: 2_000_000_000,
      keeps_unpulled: true,
      unpulled_kept_count: 3,
      unpulled_kept_bytes: 12_000_000_000,
      recording_blocked: false,
      warning_kind: "unpulled",
      warning: "Flight data storage is short (10.0 GB free, below the 15.0 GB kept free) and the 3 oldest flights (12.0 GB) are not pulled, so nothing is deleted. Pull them (iii flight-data pull --all); recording continues down to 2.0 GB free, then stops",
    };
    render(<FlightDataPage state={state(short)} />);
    const banner = screen.getByRole("alert", { name: "Flight data storage warning" });
    expect(banner).toHaveTextContent("Flight data storage is short");
    expect(banner).toHaveTextContent("are not pulled, so nothing is deleted. Pull them (iii flight-data pull --all)");
    expect(value("Kept, not pulled")).toBe("3 flights (11.2 GiB)");
    expect(value("Recording stops below")).toBe("1.9 GiB free");
    expect(screen.getByText(/never a flight that was not pulled/)).toBeInTheDocument();
  });

  it("says when recording stopped at the hard floor and that SIM keeps no free-space floor", () => {
    const full = flightData();
    full.storage = {
      ...full.storage,
      free_bytes: 1_500_000_000,
      hard_floor_bytes: 2_000_000_000,
      keeps_unpulled: false,
      min_free_bytes: null,
      recording_blocked: true,
      warning_kind: "floor",
      warning: "Recording stopped: 1.50 GB free on the flight data disk, below the hard floor of 2.0 GB",
    };
    render(<FlightDataPage state={state(full)} />);
    const banner = screen.getByRole("alert", { name: "Flight data storage warning" });
    expect(banner).toHaveTextContent("Recording stopped: flight data storage full");
    expect(value("Kept free")).toBe("not enforced (nothing to pull here)");
    expect(screen.getByText(/never for free space/)).toBeInTheDocument();
  });

  it("shows recording errors and an unavailable daemon", () => {
    const failing = flightData({ source_availability: "unavailable", error_reason: "No response from system daemon." });
    failing.recording = { ...failing.recording, active: false, error: "ros2 bag record exited" };
    render(<FlightDataPage state={state(failing)} />);
    expect(screen.getByText("Flight data status unavailable: No response from system daemon.")).toBeInTheDocument();
    expect(screen.getByText("Recording error: ros2 bag record exited")).toBeInTheDocument();
  });

  it("lists the flights newest first and marks the ones not flown", () => {
    render(<FlightDataPage state={state()} />);

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      "Flight 2026-12-02_14-02-10Z",
      "Flight 2026-12-02_13-40-02Z",
      "Flight 2026-12-02_10-00-00Z",
      "Flight 2026-12-01_09-58-00Z",
    ]);
    expect(within(rows[0]).getByText("open")).toBeInTheDocument();
    // The open flight's length runs to the runtime's last state time.
    expect(within(rows[0]).getAllByRole("cell")[1]).toHaveTextContent("2 min 50 s so far");
    const flown = within(rows[1]).getAllByRole("cell").map((cell) => cell.textContent);
    expect(flown.slice(0, 6)).toEqual([
      "2026-12-02 13:40:02Z",
      "22 min 08 s",
      "2 min 05 s (2 takeoffs)",
      "opti-track-hover, opti-track-maneuvers",
      "1/3 pulled, downloading, 1 missing",
      "16.2 MiB",
    ]);
    expect(within(rows[2]).getByText("cut off")).toBeInTheDocument();
    expect(within(rows[2]).getAllByRole("cell")[4]).toHaveTextContent("1/2 pulled, 1 on PX4");
    expect(within(rows[3]).getAllByRole("cell")[4]).toHaveTextContent("0/1 pulled, 1 on PX4");
    expect(rows[3]).toHaveClass("flight-row--not-flown");
    expect(within(rows[3]).getByText("not flown")).toBeInTheDocument();
    expect(within(rows[3]).getAllByRole("cell")[2]).toHaveTextContent("none");
  });

  it("opens a flight's segment timeline", async () => {
    const client: FlightDataClient = { timeline: vi.fn(() => Promise.resolve(TIMELINE)) };
    render(<FlightDataPage state={state()} flightDataClient={client} />);

    const row = screen.getByRole("row", { name: "Flight 2026-12-02_13-40-02Z" });
    fireEvent.click(within(row).getByRole("button", { name: "Details" }));
    expect(client.timeline).toHaveBeenCalledWith("2026-12-02_13-40-02Z");

    const detail = await screen.findByRole("region", { name: "Flight 2026-12-02_13-40-02Z details" });
    expect(await within(detail).findByRole("img", { name: "Segments of flight 2026-12-02_13-40-02Z" })).toBeInTheDocument();
    const segmentRows = within(detail).getAllByRole("row").slice(1).map((segment) => within(segment).getAllByRole("cell").map((cell) => cell.textContent));
    expect(segmentRows).toEqual([
      ["Ground before first arm", "13:40:02Z", "13:41:00Z", "58 s"],
      ["Airborne 1", "13:41:05Z", "13:43:10Z", "2 min 05 s"],
      ["Mission opti-track-hover (succeeded)", "13:41:30Z", "13:43:00Z", "1 min 30 s"],
    ]);
    expect(value("PX4 logs")).toBe(
      "2026-12-02_13-41-00Z.ulg (pulled, 100 B); 2026-12-02_14-03-01Z.ulg (downloading, 15.3 MiB); 2026-12-02_13-55-00Z.ulg (missing, 200 B)",
    );
    expect(within(detail).getByText("2 timeline events")).toBeInTheDocument();
    expect(detail.querySelectorAll(".segment-bar--mission")).toHaveLength(1);

    fireEvent.click(within(detail).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Flight 2026-12-02_13-40-02Z details" })).not.toBeInTheDocument();
  });

  it("reports a timeline that cannot be read", async () => {
    const client: FlightDataClient = { timeline: vi.fn(() => Promise.reject(new Error("no flight 2026-12-02_13-40-02Z on this runtime host"))) };
    render(<FlightDataPage state={state()} flightDataClient={client} />);
    fireEvent.click(within(screen.getByRole("row", { name: "Flight 2026-12-02_13-40-02Z" })).getByRole("button", { name: "Details" }));
    expect(await screen.findByText("Timeline unavailable: no flight 2026-12-02_13-40-02Z on this runtime host")).toBeInTheDocument();
  });

  it("cuts the open flight with a note once nothing holds it", async () => {
    const dispatch = vi.fn(() =>
      Promise.resolve({
        request_id: "r1",
        command_id: "flight_data.cut",
        accepted: true,
        result: { closed: "2026-12-02_14-02-10Z", opened: "2026-12-02_14-30-00Z" },
      }),
    );
    const idle = flightData();
    idle.flight = { ...idle.flight!, mission_active: false, cut_hold: null };
    render(<FlightDataPage state={state(idle)} dispatchCommand={dispatch} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Cut note" }), { target: { value: "battery swap" } });
    fireEvent.click(screen.getByRole("button", { name: "Cut flight" }));
    expect(await screen.findByText("Flight 2026-12-02_14-02-10Z closed; flight 2026-12-02_14-30-00Z is open.")).toBeInTheDocument();
    expect(dispatch).toHaveBeenCalledWith("flight_data.cut", { note: "battery swap" });
  });

  it("refuses the cut while armed, during a mission or without commands", () => {
    const dispatch = vi.fn();
    render(<FlightDataPage state={state()} dispatchCommand={dispatch} />);
    expect(screen.getByRole("button", { name: "Cut flight" })).toBeDisabled();
    expect(cutFlightDisabledReason(flightData(), true)).toBe("A mission is active.");
    const armed = flightData();
    armed.flight = { ...armed.flight!, armed: true };
    expect(cutFlightDisabledReason(armed, true)).toBe("The aircraft is armed: disarm first.");
    expect(cutFlightDisabledReason(flightData(), false)).toBe("Commands are unavailable.");
    expect(cutFlightDisabledReason(flightData({ flight: null }), true)).toBe("No open flight.");
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("shows a refused cut", async () => {
    const dispatch = vi.fn(() =>
      Promise.resolve({
        request_id: "r2",
        command_id: "flight_data.cut",
        accepted: false,
        rejection: { code: "handler_unavailable", message: "the aircraft is armed: disarm first", request_id: "r2", command_id: "flight_data.cut", retryable: true },
      } as CommandResponse),
    );
    const idle = flightData();
    idle.flight = { ...idle.flight!, mission_active: false, cut_hold: null };
    render(<FlightDataPage state={state(idle)} dispatchCommand={dispatch} />);
    fireEvent.click(screen.getByRole("button", { name: "Cut flight" }));
    expect(await screen.findByText("the aircraft is armed: disarm first")).toBeInTheDocument();
  });

  it("renders before any flight data arrived", () => {
    render(<FlightDataPage state={state(null)} />);
    expect(screen.getByText("No open flight.")).toBeInTheDocument();
    expect(screen.getByText("No flights yet.")).toBeInTheDocument();
    expect(screen.getByText("No PX4 log status yet.")).toBeInTheDocument();
  });
});
