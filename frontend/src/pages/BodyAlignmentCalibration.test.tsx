import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../audio/feedback", () => ({ playFeedbackTone: vi.fn() }));

import { playFeedbackTone } from "../audio/feedback";
import type { OptiTrackCalibrationState } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";
import { BodyAlignmentCalibration } from "./BodyAlignmentCalibration";
import { FlightPage } from "./FlightPage";

const collecting: OptiTrackCalibrationState = {
  state: "collecting",
  session_id: "calibration-1-100",
  progress: 0.42,
  hint: "rotate about more axes: roll it left and right",
  elapsed_s: 21,
  timeout_s: 180,
  rotation_deg: 340,
  axis_spread: 0.08,
  residual_deg: 1.4,
  uncertainty_deg: 0.9,
  lag_ms: 35,
  estimate_roll_deg: 0.4,
  estimate_pitch_deg: -0.2,
  estimate_yaw_deg: 88.9,
  applied_roll_deg: 0,
  applied_pitch_deg: 0,
  applied_yaw_deg: 0,
  rigid_body_id: 10,
  calibration_file: "/home/iii/.config/iii_drone/opti_track/calibration.yaml",
  calibrated: true,
  calibrated_at: "2026-12-07T10:11:12+00:00",
  calibration_source: "legacy-import",
  freshness: "fresh",
};

const succeeded: OptiTrackCalibrationState = {
  ...collecting,
  state: "succeeded",
  progress: 1,
  message: "calibration complete",
  result_roll_deg: 0.5,
  result_pitch_deg: -0.3,
  result_yaw_deg: 89.6,
  applied_roll_deg: 0.5,
  applied_pitch_deg: -0.3,
  applied_yaw_deg: 89.6,
  calibration_source: "calibration",
  calibrated_at: "2026-12-09T12:00:00+00:00",
  persisted: true,
  persist_message:
    "saved to /home/iii/.config/iii_drone/opti_track/calibration.yaml; the relay is forwarding with roll 0.50, " +
    "pitch -0.30, yaw 89.60 deg",
};

function panel(calibration: OptiTrackCalibrationState, overrides: Partial<Parameters<typeof BodyAlignmentCalibration>[0]> = {}) {
  const props = {
    calibration,
    runCommand: vi.fn(),
    notify: vi.fn(),
    ...overrides,
  };
  return { props, view: render(<BodyAlignmentCalibration {...props} />) };
}

describe("BodyAlignmentCalibration", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(playFeedbackTone).mockClear();
  });

  it("shows progress, the next hand motion and the fit quality while collecting", () => {
    panel(collecting);

    const region = screen.getByRole("region", { name: "Body alignment calibration" });
    expect(region).toHaveTextContent("collecting 42%");
    expect(screen.getByRole("progressbar", { name: "Calibration progress" })).toHaveAttribute("aria-valuenow", "42");
    expect(screen.getByText("rotate about more axes: roll it left and right")).toBeInTheDocument();
    expect(region).toHaveTextContent("roll 0.4°, pitch -0.2°, yaw 88.9°");
    expect(region).toHaveTextContent("35 ms");
    expect(region).toHaveTextContent("21 s of 180 s");
  });

  it("starts with press-and-hold and cancels with one click", () => {
    vi.useFakeTimers();
    const idle = panel({ state: "idle", applied_roll_deg: 0, applied_pitch_deg: 0, applied_yaw_deg: 0 });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Start calibration" }));
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(idle.props.runCommand).toHaveBeenCalledWith("opti_track.calibration.start");
    expect(screen.getByRole("button", { name: "Cancel calibration" })).toBeDisabled();
    idle.view.unmount();

    const running = panel(collecting);
    expect(screen.getByRole("button", { name: "Start calibration" })).toBeDisabled();
    const cancel = screen.getByRole("button", { name: "Cancel calibration" });
    fireEvent.pointerDown(cancel);
    fireEvent.pointerUp(cancel);
    expect(running.props.runCommand).toHaveBeenCalledWith("opti_track.calibration.cancel");
  });

  it("disables both buttons while commands are unavailable", () => {
    panel(collecting, { commandsDisabledReason: "Disconnected from runtime API." });
    expect(screen.getByRole("button", { name: "Start calibration" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel calibration" })).toBeDisabled();
  });

  it("plays a tone and announces the result when the running session succeeds", () => {
    const { props, view } = panel(collecting);
    view.rerender(<BodyAlignmentCalibration {...props} calibration={succeeded} />);

    expect(playFeedbackTone).toHaveBeenCalledWith("success");
    expect(props.notify).toHaveBeenCalledWith(
      expect.objectContaining({ severity: "success", title: "Calibration complete" }),
    );
    expect(vi.mocked(props.notify).mock.calls[0][0].message).toContain("yaw 89.6°");
    const region = screen.getByRole("region", { name: "Body alignment calibration" });
    expect(region).toHaveTextContent("complete");
    expect(region).toHaveTextContent("saved to /home/iii/.config/iii_drone/opti_track/calibration.yaml");
  });

  it("shows the file's calibration and whether the relay forwards", () => {
    const forwarding = panel(succeeded, { forwarding: true });
    const region = screen.getByRole("region", { name: "Body alignment calibration" });
    expect(screen.getByLabelText("Pose relay forwarding")).toHaveTextContent("Forwarding to PX4.");
    expect(region).toHaveTextContent("Calibration in use");
    expect(region).toHaveTextContent("roll 0.5°, pitch -0.3°, yaw 89.6°");
    expect(region).toHaveTextContent("2026-12-09T12:00:00+00:00 (calibration)");
    expect(region).toHaveTextContent("/home/iii/.config/iii_drone/opti_track/calibration.yaml");
    forwarding.view.unmount();

    const stale = panel(succeeded, { forwarding: false });
    expect(screen.getByLabelText("Pose relay forwarding")).toHaveTextContent(
      "Calibrated; not forwarding (no fresh OptiTrack pose).",
    );
    stale.view.unmount();

    panel({
      state: "idle",
      calibrated: false,
      calibration_message: "no calibration file at /home/iii/.config/iii_drone/opti_track/calibration.yaml",
      calibration_file: "/home/iii/.config/iii_drone/opti_track/calibration.yaml",
    });
    expect(screen.getByLabelText("Pose relay forwarding")).toHaveTextContent(
      "Not calibrated: the relay forwards nothing to PX4. no calibration file at",
    );
    expect(screen.getByText("Calibration in use").parentElement).toHaveTextContent(/^Calibration in use\s*none$/);
  });

  it("plays the failure tone when the running session fails", () => {
    const { props, view } = panel(collecting);
    view.rerender(
      <BodyAlignmentCalibration
        {...props}
        calibration={{ ...collecting, state: "failed", message: "timed out before the fit was good enough" }}
      />,
    );
    expect(playFeedbackTone).toHaveBeenCalledWith("failure");
    expect(props.notify).toHaveBeenCalledWith(
      expect.objectContaining({ severity: "warning", message: "timed out before the fit was good enough" }),
    );
  });

  it("does not announce a session that had already finished when the page opened", () => {
    const { props } = panel(succeeded);
    expect(playFeedbackTone).not.toHaveBeenCalled();
    expect(props.notify).not.toHaveBeenCalled();
  });
});

function flightState(profile: string, calibration?: OptiTrackCalibrationState): RuntimeStoreState {
  return {
    generated_at: "2026-10-29T10:00:00Z",
    domains: {
      system: { booted: true, active: true, freshness: "fresh", capabilities: { profile } },
      vehicle: {
        armed: false,
        in_air: false,
        freshness: "fresh",
        external_vision: { ready: true, freshness: "fresh", calibration },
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
  } as unknown as RuntimeStoreState;
}

describe("FlightPage body alignment", () => {
  it("offers the calibration only in the opti_track profile", () => {
    const view = render(<FlightPage state={flightState("opti_track", collecting)} dispatchCommand={vi.fn()} />);
    expect(screen.getByRole("region", { name: "Body alignment calibration" })).toBeInTheDocument();
    view.unmount();

    render(<FlightPage state={flightState("sim", collecting)} dispatchCommand={vi.fn()} />);
    expect(screen.queryByRole("region", { name: "Body alignment calibration" })).not.toBeInTheDocument();
  });
});
