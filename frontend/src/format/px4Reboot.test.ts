import { describe, expect, it } from "vitest";

import type { FlightDataPx4Reboot } from "../generated/contracts";
import { px4RebootPlanned, px4RebootStages, px4RebootSummary } from "./px4Reboot";

function reboot(overrides: Partial<FlightDataPx4Reboot> = {}): FlightDataPx4Reboot {
  return { active: true, state: "sending", id: 1, requested_at: "2026-12-03T19:20:00Z", elapsed_seconds: 1, timeout_seconds: 180, overdue: false, ...overrides };
}

function statuses(value: FlightDataPx4Reboot) {
  return px4RebootStages(value).map((stage) => `${stage.label}:${stage.status}`);
}

describe("flight controller reboot stages", () => {
  it("follows requested, link dropped, heartbeat back, parameters readable and done", () => {
    expect(statuses(reboot())).toEqual([
      "Requested:done", "Link dropped:current", "Heartbeat back:pending", "Parameters readable:pending", "Done:pending",
    ]);
    expect(statuses(reboot({ state: "returning", link_dropped_after_seconds: 1.2, elapsed_seconds: 14 }))).toEqual([
      "Requested:done", "Link dropped:done", "Heartbeat back:current", "Parameters readable:pending", "Done:pending",
    ]);
    expect(statuses(reboot({ state: "parameters", link_dropped_after_seconds: 1.2, heartbeat_after_seconds: 29 }))).toEqual([
      "Requested:done", "Link dropped:done", "Heartbeat back:done", "Parameters readable:current", "Done:pending",
    ]);
    const done = reboot({ active: false, state: "done", link_dropped_after_seconds: 1.2, heartbeat_after_seconds: 29, parameters_after_seconds: 34, seconds: 34 });
    expect(statuses(done)).toEqual([
      "Requested:done", "Link dropped:done", "Heartbeat back:done", "Parameters readable:done", "Done:done",
    ]);
    expect(px4RebootStages(done).map((stage) => stage.afterSeconds)).toEqual([0, 1.2, 29, 34, 34]);
    expect(px4RebootSummary(done)).toBe("reboot done after 34 s");
  });

  it("shows where a failed reboot stopped", () => {
    const failed = reboot({ active: false, state: "failed", link_dropped_after_seconds: 1.2, seconds: 121, error: "PX4's heartbeat did not return" });
    expect(statuses(failed)).toEqual([
      "Requested:done", "Link dropped:done", "Heartbeat back:pending", "Parameters readable:pending", "Failed:failed",
    ]);
    expect(px4RebootSummary(failed)).toBe("reboot failed after 2 min 01 s");
  });

  it("treats the lost link as planned only while the reboot runs within its timeout", () => {
    expect(px4RebootPlanned({ px4_reboot: reboot({ state: "returning" }) })).toBe(true);
    expect(px4RebootPlanned({ px4_reboot: reboot({ state: "returning", overdue: true, elapsed_seconds: 181 }) })).toBe(false);
    expect(px4RebootPlanned({ px4_reboot: reboot({ active: false, state: "done" }) })).toBe(false);
    expect(px4RebootPlanned({ px4_reboot: { active: false, state: "idle", id: null } })).toBe(false);
    expect(px4RebootPlanned(undefined)).toBe(false);
    expect(px4RebootSummary(reboot({ state: "returning", elapsed_seconds: 14 }))).toBe("rebooting: waiting for PX4's heartbeat / 14 s");
    expect(px4RebootSummary(reboot({ state: "returning", elapsed_seconds: 181, overdue: true }))).toBe(
      "reboot overdue: waiting for PX4's heartbeat / 3 min 01 s",
    );
  });
});
