import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FlightDataClient } from "../api/flightData";
import type { FlightDataDomainState, FlightTimeline } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";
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
      last_staged: { file: "2026-12-01_10-00-00Z.ulg", flight_id: "2026-12-01_09-58-00Z", size: 12_000_000 },
      last_error: null,
      detail: "downloading the log PX4 closed at the cut",
    },
    auto_stop: {
      enabled: true,
      keep_running: ["configuration_server", "tf"],
      last: { at: "2026-12-02T14:02:10Z", stopped: ["pl_mapper"], kept: ["tf"], result: "stopped", detail: null },
    },
    storage: { used_bytes: 2_000_000_000, budget_bytes: 40_000_000_000, min_free_bytes: 15_000_000_000, free_bytes: 50_000_000_000 },
    flights: [
      {
        id: "2026-12-01_09-58-00Z",
        started_at: "2026-12-01T09:58:00Z",
        ended_at: "2026-12-01T10:00:00Z",
        flown: false,
        takeoffs: 0,
        px4_logs: [{ file: "2026-12-01_10-00-00Z.ulg", size: 12_000_000, state: "staged" }],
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
          { file: "2026-12-02_13-41-00Z.ulg", size: 100, state: "staged" },
          { file: "2026-12-02_14-03-01Z.ulg", size: 16_000_000, state: "downloading" },
        ],
        rosbag_size_bytes: 1_000_000,
        size_bytes: 17_000_000,
      },
      { id: "2026-12-02_10-00-00Z", started_at: "2026-12-02T10:00:00Z", cut_off: true, flown: true, takeoffs: 1, airborne_seconds: 30 },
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
  it("shows the PX4 log still downloading prominently", () => {
    render(<FlightDataPage state={state()} />);

    const banner = screen.getByRole("alert", { name: "PX4 log still downloading" });
    expect(banner).toHaveTextContent("PX4 log still downloading");
    expect(banner).toHaveTextContent("2026-12-02_14-03-01Z.ulg, 40 % of 15.3 MiB, about 42 s left");
    expect(within(banner).getByRole("progressbar", { name: "PX4 log download progress" })).toHaveAttribute("value", "0.4");
    expect(value("State")).toBe("downloading (newest log, blocking)");
    expect(value("Progress")).toBe("40 % of 15.3 MiB");
    expect(value("Time left")).toBe("42 s");
    expect(value("Back-fill remaining")).toBe("3");
    expect(value("Last staged")).toBe("2026-12-01_10-00-00Z.ulg into 2026-12-01_09-58-00Z (11.4 MiB)");
    expect(value("PX4 link")).toBe("connected / on_ground");
  });

  it("shows no banner while only the back-fill downloads", () => {
    const backfill = flightData();
    backfill.px4_log = { ...backfill.px4_log, blocking: false, state: "backfill" };
    render(<FlightDataPage state={state(backfill)} />);
    expect(screen.queryByRole("alert", { name: "PX4 log still downloading" })).not.toBeInTheDocument();
    expect(value("State")).toBe("backfill");
  });

  it("shows the open flight, the recording, the auto stop and the storage", () => {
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
    expect(value("Auto stop")).toBe("on: at each cut the daemon stops III except the nodes kept running");
    expect(value("Kept running")).toBe("configuration_server, tf");
    expect(screen.getByText("Stopped: pl_mapper. Kept: tf.")).toBeInTheDocument();
    expect(value("Used")).toBe("1.9 GiB of 37.3 GiB");
    expect(value("Free")).toBe("46.6 GiB");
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
      "1/2 staged, downloading",
      "16.2 MiB",
    ]);
    expect(within(rows[2]).getByText("cut off")).toBeInTheDocument();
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

  it("renders before any flight data arrived", () => {
    render(<FlightDataPage state={state(null)} />);
    expect(screen.getByText("No open flight.")).toBeInTheDocument();
    expect(screen.getByText("No flights yet.")).toBeInTheDocument();
    expect(screen.getByText("No PX4 log status yet.")).toBeInTheDocument();
  });
});
