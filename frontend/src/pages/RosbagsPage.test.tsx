import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { RuntimeStoreState } from "../state";
import { RosbagsPage } from "./RosbagsPage";

const ACTIVE = "2026-12-01/inspection-production/2026-12-01_14-20-00Z";

function state(overrides: Partial<RuntimeStoreState> = {}): RuntimeStoreState {
  return {
    generated_at: "2026-12-01T14:25:00Z",
    domains: {
      mission: { mission_state: "active", latest: {}, freshness: "fresh" },
      rosbag: {
        recording: true,
        segment: "inspection-production",
        recording_id: ACTIVE,
        output_dir: `/bags/${ACTIVE}`,
        storage_root: "/bags",
        started_at: "2026-12-01T14:20:00Z",
        duration_seconds: 3725,
        start_reason: "mission_started",
        flight_id: "2026-12-01_14-15-02Z",
        airborne: true,
        mission_active: true,
        mission_id: "inspection-production",
        custom_operation_active: false,
        topic_count: 87,
        size_bytes: 2048,
        free_space_bytes: 52000000000,
        freshness: "fresh",
        source_label: "rosbag_recorder",
        recordings: [
          {
            recording_id: ACTIVE,
            date: "2026-12-01",
            segment: "inspection-production",
            state: "recording",
            started_at: "2026-12-01T14:20:00Z",
            start_reason: "mission_started",
            size_bytes: 2048,
          },
          {
            recording_id: "2026-12-01/manual/2026-12-01_14-15-02Z",
            date: "2026-12-01",
            segment: "manual",
            state: "finished",
            started_at: "2026-12-01T14:15:02Z",
            start_reason: "takeoff",
            ended_at: "2026-12-01T14:20:00Z",
            end_reason: "mission_started",
            size_bytes: 4096,
          },
          {
            recording_id: "2026-11-30/manual/2026-11-30_09-00-00Z",
            date: "2026-11-30",
            segment: "manual",
            state: "incomplete",
            started_at: "2026-11-30T09:00:00Z",
            start_reason: "takeoff",
            size_bytes: 123,
          },
          {
            recording_id: "2026-12-01/manual/2026-12-01_10-00-00Z",
            date: "2026-12-01",
            segment: "manual",
            state: "finished",
            started_at: "2026-12-01T10:00:00Z",
            start_reason: "takeoff",
            ended_at: "2026-12-01T10:05:00Z",
            end_reason: "recorder_stopped",
            size_bytes: 1024,
          },
        ],
      },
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

function value(label: string): string {
  const term = screen.getByText(label, { selector: "dt" });
  return term.nextElementSibling?.textContent ?? "";
}

describe("RosbagsPage", () => {
  it("shows the flight recorder's status", () => {
    render(<RosbagsPage state={state()} />);

    expect(value("Recorder")).toBe("Recording");
    expect(value("Segment")).toBe("inspection-production");
    expect(value("Recording ID")).toBe(ACTIVE);
    expect(value("Started at")).toBe("2026-12-01T14:20:00Z");
    expect(value("Duration")).toBe("1:02:05");
    expect(value("Reason")).toBe("mission started");
    expect(value("Flight ID")).toBe("2026-12-01_14-15-02Z");
    expect(value("Airborne")).toBe("yes");
    expect(value("Mission")).toBe("active (inspection-production)");
    expect(value("Custom operation")).toBe("no");
    expect(value("Topics")).toBe("87");
    expect(value("Size")).toBe("2.0 KiB");
    expect(value("Free space")).toBe("48.4 GiB");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers no way to start, stop or download recordings", () => {
    render(<RosbagsPage state={state()} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("iii rosbag pull")).toBeInTheDocument();
  });

  it("shows an idle recorder and its error", () => {
    render(
      <RosbagsPage
        state={state({
          domains: {
            rosbag: {
              recording: false,
              airborne: false,
              mission_active: false,
              custom_operation_active: false,
              free_space_bytes: 52000000000,
              recording_error: "ros2 bag record exited with code 1",
              freshness: "fresh",
              recordings: [],
            },
          },
        })}
      />,
    );

    expect(value("Recorder")).toBe("Idle");
    expect(value("Segment")).toBe("none");
    expect(value("Duration")).toBe("not recording");
    expect(value("Mission")).toBe("no");
    expect(screen.getByRole("alert")).toHaveTextContent("ros2 bag record exited with code 1");
    expect(screen.getByText("No recordings yet.")).toBeInTheDocument();
  });

  it("groups recordings by date then segment, newest first", () => {
    render(<RosbagsPage state={state()} />);

    const days = screen.getAllByRole("region", { name: /^Recordings / });
    expect(days.map((day) => within(day).getByRole("heading", { level: 4 }).textContent)).toEqual(["2026-12-01", "2026-11-30"]);

    const today = days[0];
    expect(within(today).getAllByRole("heading", { level: 5 }).map((heading) => heading.textContent)).toEqual([
      "inspection-production",
      "manual",
    ]);
    const rows = within(today).getAllByRole("article");
    expect(rows.map((row) => row.querySelector("p")?.textContent)).toEqual([
      ACTIVE,
      "2026-12-01/manual/2026-12-01_14-15-02Z",
      "2026-12-01/manual/2026-12-01_10-00-00Z",
    ]);
    expect(rows[0]).toHaveTextContent("14:20:00Z – now");
    expect(rows[0]).toHaveTextContent("Recording");
    expect(rows[1]).toHaveTextContent("14:15:02Z – 14:20:00Z");
    expect(rows[1]).toHaveTextContent("started: takeoff; ended: mission started");
    expect(rows[1]).toHaveTextContent("Finished");
    expect(rows[1]).toHaveTextContent("4.0 KiB");
    expect(within(days[1]).getByRole("article")).toHaveTextContent("Incomplete");
  });

  it("shows PX4 log staging: a download in progress, the last staged log and an error", () => {
    const base = state();
    render(
      <RosbagsPage
        state={{
          ...base,
          domains: {
            ...base.domains,
            rosbag: {
              ...base.domains.rosbag,
              px4_logs: {
                enabled: true,
                state: "downloading",
                detail: "downloading 2026-12-01/2026-12-01_14-15-02Z.ulg",
                directory: "/home/iii/ws/flight-data/real/px4-logs",
                current_file: "2026-12-01/2026-12-01_14-15-02Z.ulg",
                current_size_bytes: 31457280,
                progress: 0.4,
                current_profile: "real",
                pending_count: 3,
                staged_count: 2,
                last_staged_file: "/home/iii/ws/flight-data/real/px4-logs/2026-12-01/2026-12-01_10-00-00Z.ulg",
                last_staged_size_bytes: 2097152,
                last_staged_at: "2026-12-01T10:06:00Z",
                last_error: "PX4 log staging failed: LOG_REQUEST_LIST timed out",
                last_error_at: "2026-12-01T09:00:00Z",
              },
            },
          },
        }}
      />,
    );

    expect(value("Staging")).toBe("Downloading 2026-12-01/2026-12-01_14-15-02Z.ulg into real: 40% of 30.0 MiB");
    expect(value("Backlog")).toBe("3 waiting; 2 staged since the runtime started");
    expect(value("Last staged")).toBe("2026-12-01_10-00-00Z.ulg (2.0 MiB)");
    expect(value("Staged at")).toBe("2026-12-01T10:06:00Z");
    expect(value("Log folder")).toBe("/home/iii/ws/flight-data/real/px4-logs");
    expect(screen.getByRole("alert")).toHaveTextContent("LOG_REQUEST_LIST timed out (2026-12-01T09:00:00Z)");
    expect(screen.getByText("iii px4 log pull")).toBeInTheDocument();
  });

  it("shows a cancelled download PX4 is still sending", () => {
    const base = state();
    render(
      <RosbagsPage
        state={{
          ...base,
          domains: {
            ...base.domains,
            rosbag: {
              ...base.domains.rosbag,
              px4_logs: { enabled: true, state: "draining", staged_count: 0, pending_count: null },
            },
          },
        }}
      />,
    );

    expect(value("Staging")).toBe("Waiting for PX4 to finish sending a cancelled log");
    expect(value("Backlog")).toBe("not listed yet; 0 staged since the runtime started");
  });

  it("says what the staging waits for: a disarm, or III to stop", () => {
    const base = state();
    const withStaging = (px4_logs: Record<string, unknown>) => ({
      ...base,
      domains: { ...base.domains, rosbag: { ...base.domains.rosbag, px4_logs } },
    }) as RuntimeStoreState;
    const { rerender } = render(
      <RosbagsPage state={withStaging({ enabled: true, state: "waiting_for_iii_stop", detail: "disarmed; waiting for III to stop", staged_count: 0 })} />,
    );
    expect(value("Staging")).toBe("Waiting for III to stop");
    expect(value("Detail")).toBe("disarmed; waiting for III to stop");
    rerender(<RosbagsPage state={withStaging({ enabled: true, state: "waiting_for_disarm", staged_count: 0 })} />);
    expect(value("Staging")).toBe("Waiting for the aircraft to disarm");
  });

  it("says when the runtime does not stage PX4 logs", () => {
    render(<RosbagsPage state={state()} />);

    expect(screen.getByText("This runtime does not stage PX4 logs.")).toBeInTheDocument();
    expect(screen.queryByText("Staging", { selector: "dt" })).not.toBeInTheDocument();
  });
});
