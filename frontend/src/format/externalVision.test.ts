import { describe, expect, it } from "vitest";

import type { ExternalVisionState } from "../generated/contracts";
import { externalVisionRows } from "./externalVision";

function relayToPx4(vision: ExternalVisionState): string | undefined {
  return externalVisionRows(vision).find((row) => row.label === "Relay to PX4")?.value;
}

describe("externalVisionRows", () => {
  it("says whether the pose relay forwards to PX4", () => {
    expect(relayToPx4({ relay_calibrated: true, relay_forwarding: true })).toBe("forwarding");
    expect(relayToPx4({ relay_calibrated: true, relay_forwarding: false })).toBe("calibrated, not forwarding");
    expect(
      relayToPx4({
        relay_calibrated: false,
        relay_forwarding: false,
        relay_calibration_message: "no calibration file at /cal/calibration.yaml",
      }),
    ).toBe("not calibrated: no calibration file at /cal/calibration.yaml");
    expect(relayToPx4({})).toBe("unknown");
  });
});
