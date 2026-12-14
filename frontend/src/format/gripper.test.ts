import { describe, expect, it } from "vitest";

import { ageText, cableHoldText, commandedText, gripperView } from "./gripper";

describe("gripperView", () => {
  it("reads every Runtime key", () => {
    const view = gripperView({
      gripper_status: "open",
      latest: {
        gripper_state: "armed",
        gripper_state_label: "Armed (waiting for cable)",
        gripper_status_age_s: 0.8,
        gripper_commanded: "close",
        gripper_commanded_age_s: 12.4,
        gripper_last_refusal_reason: "OPEN refused: not in flight",
        cable_hold_reason: null,
      },
    });

    expect(view).toEqual({
      state: "armed",
      label: "Armed (waiting for cable)",
      boardStatusAgeS: 0.8,
      commanded: "close",
      commandedAgeS: 12.4,
      lastRefusalReason: "OPEN refused: not in flight",
      cableHoldReason: null,
      cableHoldKnown: true,
    });
    expect(commandedText(view)).toBe("Close (arm) (reported 12 s ago)");
    expect(cableHoldText(view)).toBe("none");
    expect(cableHoldText({ ...view, cableHoldReason: "Core reports the aircraft on the cable" })).toBe(
      "the aircraft may hang on the cable: Core reports the aircraft on the cable",
    );
  });

  it.each([
    [undefined, "unknown", "Unknown"],
    ["open", "open", "Open"],
    ["closed", "closed", "Closed (latched)"],
    ["unknown", "unknown", "Unknown"],
    ["bogus", "unknown", "Unknown"],
  ])("falls back to gripper_status %s on an older Runtime", (status, state, label) => {
    const view = gripperView(status === undefined ? undefined : { gripper_status: status });

    expect(view.state).toBe(state);
    expect(view.label).toBe(label);
    expect(view.commanded).toBe("unknown");
    expect(view.cableHoldKnown).toBe(false);
    expect(cableHoldText(view)).toBe("unknown");
  });

  it("ignores malformed values", () => {
    const view = gripperView({
      gripper_status: "closed",
      latest: {
        gripper_state: "latched-ish",
        gripper_state_label: "Something else",
        gripper_status_age_s: "0.4",
        gripper_commanded: "toggle",
        gripper_last_refusal_reason: "",
        cable_hold_reason: 3,
      },
    });

    expect(view.state).toBe("closed");
    expect(view.label).toBe("Closed (latched)");
    expect(view.boardStatusAgeS).toBeNull();
    expect(view.commanded).toBe("unknown");
    expect(view.lastRefusalReason).toBeNull();
    expect(view.cableHoldReason).toBeNull();
  });

  it("formats ages", () => {
    expect(ageText(null)).toBe("unknown");
    expect(ageText(-1)).toBe("no frame yet");
    expect(ageText(0.25)).toBe("0.3 s");
    expect(ageText(42.4)).toBe("42 s");
  });
});
