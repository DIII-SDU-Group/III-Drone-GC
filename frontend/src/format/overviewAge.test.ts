import { describe, expect, it } from "vitest";

import type { PowerlineDomainState } from "../generated/contracts";
import {
  describeOverviewCapture,
  formatOverviewAge,
  overviewAgeSeconds,
  overviewCaptureKey,
  staleOverviewWarning,
  staleOverviews,
} from "./overviewAge";

const now = Date.parse("2026-12-04T22:30:00Z");

function powerline(overrides: Partial<PowerlineDomainState> = {}): PowerlineDomainState {
  return {
    source_label: "powerline_status",
    stored_overview_capture: {
      captured_at: "2026-12-04T10:00:00Z",
      profile: "real",
      gnss_fix: "RTK fixed",
      gnss_eph_m: 0.014,
      gnss_epv_m: 0.021,
      flight_id: "2026-12-04T09-58-01Z",
    },
    pylon_overview: {
      pylon_ids: [1, 2],
      captures: [{ captured_at: "2026-12-04T09:00:00Z" }, { captured_at: "2026-12-04T21:00:00Z" }],
    },
    overview_capture_max_age_s: 12 * 3600,
    ...overrides,
  } as PowerlineDomainState;
}

describe("overview capture age", () => {
  it("measures and formats the age", () => {
    expect(overviewAgeSeconds("2026-12-04T22:00:00Z", now)).toBe(1800);
    expect(overviewAgeSeconds(null, now)).toBeNull();
    expect(overviewAgeSeconds("not a time", now)).toBeNull();
    expect(formatOverviewAge(45)).toBe("45 s");
    expect(formatOverviewAge(1800)).toBe("30 min");
    expect(formatOverviewAge(12.5 * 3600)).toBe("12.5 h");
    expect(formatOverviewAge(3 * 86400)).toBe("3.0 d");
  });

  it("describes a capture with its GNSS quality", () => {
    expect(describeOverviewCapture(powerline().stored_overview_capture, now)).toBe(
      "2026-12-04 10:00:00 UTC (12.5 h ago); real; RTK fixed, eph 0.01 m, epv 0.02 m; flight 2026-12-04T09-58-01Z",
    );
    expect(describeOverviewCapture(null, now)).toBe("no capture record");
  });

  it("lists the captures older than the runtime's threshold", () => {
    const stale = staleOverviews(powerline(), now);
    expect(stale.map((item) => item.label)).toEqual(["Power-line overview", "Pylon endpoint 1"]);
    const warning = staleOverviewWarning(stale);
    expect(warning).toContain("Power-line overview captured 12.5 h ago, Pylon endpoint 1 captured 13.5 h ago");
    expect(warning).toContain("Captured in an earlier base session? Recapture");
    expect(staleOverviews(powerline({ overview_capture_max_age_s: 24 * 3600 }), now)).toEqual([]);
    expect(staleOverviewWarning([])).toBeUndefined();
  });

  it("keys a confirmation to the stored captures", () => {
    const before = overviewCaptureKey(powerline());
    const recaptured = powerline({ stored_overview_capture: { captured_at: "2026-12-04T22:20:00Z" } });
    expect(overviewCaptureKey(recaptured)).not.toBe(before);
    expect(overviewCaptureKey(powerline())).toBe(before);
  });
});
