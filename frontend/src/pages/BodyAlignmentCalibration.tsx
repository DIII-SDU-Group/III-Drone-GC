import { useEffect, useRef } from "react";

import { PressAndHoldButton, UrgentActionButton, type ToastMessage } from "../components";
import { playFeedbackTone } from "../audio/feedback";
import type { OptiTrackCalibrationState } from "../generated/contracts";

const CALIBRATION_COMMANDS = {
  start: "opti_track.calibration.start",
  cancel: "opti_track.calibration.cancel",
} as const;

// The OptiTrack body-alignment calibration (opti_track profile): the operator
// starts it, moves the aircraft by hand while the pose relay fits the
// rotation between the rigid body and the flight controller, and is told by
// a tone and a notice when it is done. The runtime saves the result to the
// aircraft's calibration file; the relay forwards nothing to PX4 without a
// calibration from that file, so the panel also shows the file's calibration
// and whether the relay forwards.
export function BodyAlignmentCalibration({
  calibration,
  forwarding,
  commandsDisabledReason,
  runCommand,
  notify,
}: {
  calibration: OptiTrackCalibrationState;
  // The relay forwards fresh poses to PX4 now (ExternalVisionState.relay_forwarding).
  forwarding?: boolean | null;
  commandsDisabledReason?: string;
  runCommand: (commandId: string) => void;
  notify: (toast: ToastMessage) => void;
}) {
  useCompletionFeedback(calibration, notify);
  const collecting = calibration.state === "collecting";
  const progress = Math.round(Math.min(Math.max(calibration.progress ?? 0, 0), 1) * 100);
  const startDisabledReason =
    commandsDisabledReason ?? (collecting ? "A calibration is running." : undefined);
  const cancelDisabledReason =
    commandsDisabledReason ?? (collecting ? undefined : "No calibration is running.");

  return (
    <section className="workflow-section body-alignment" aria-label="Body alignment calibration">
      <div className="workflow-section__heading">
        <h3>Body Alignment Calibration</h3>
        <span>{stateLabel(calibration)}</span>
      </div>
      <p
        className={calibration.calibrated === false ? "control-reason" : "body-alignment__relay"}
        aria-label="Pose relay forwarding"
      >
        {relayText(calibration, forwarding)}
      </p>
      <p className="body-alignment__instruction">
        Start, then move the aircraft by hand in the cage: turn it, tilt it nose up and down, and roll it left and
        right, keeping the markers visible. It finishes with a tone when the fit is good enough.
      </p>
      <div className="command-grid">
        <PressAndHoldButton
          label="Start calibration"
          onConfirm={() => runCommand(CALIBRATION_COMMANDS.start)}
          disabledReason={startDisabledReason}
        />
        <UrgentActionButton
          label="Cancel calibration"
          onAction={() => runCommand(CALIBRATION_COMMANDS.cancel)}
          disabledReason={cancelDisabledReason}
        />
      </div>
      {collecting ? (
        <>
          <div
            className="body-alignment__progress"
            role="progressbar"
            aria-label="Calibration progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          {calibration.hint ? <p className="body-alignment__hint">{calibration.hint}</p> : null}
        </>
      ) : null}
      {!collecting && calibration.message ? <p className="control-reason">{calibration.message}</p> : null}
      <dl className="status-list">
        {calibrationRows(calibration).map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function useCompletionFeedback(calibration: OptiTrackCalibrationState, notify: (toast: ToastMessage) => void) {
  // Only a change seen here counts: a finished session already on screen when
  // the page opens is not announced again.
  const previous = useRef<{ session?: string | null; state?: string } | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = { session: calibration.session_id, state: calibration.state };
    if (before === null || before.state !== "collecting" || before.session !== calibration.session_id) {
      return;
    }
    if (calibration.state === "succeeded") {
      playFeedbackTone("success");
      notify({
        id: `calibration-${calibration.session_id}-succeeded`,
        severity: "success",
        title: "Calibration complete",
        message: `Body alignment ${alignmentText(
          calibration.result_roll_deg,
          calibration.result_pitch_deg,
          calibration.result_yaw_deg,
        )} found; it is used once saved to the calibration file.`,
        autoDismissMs: 8000,
      });
    } else if (calibration.state === "failed") {
      playFeedbackTone("failure");
      notify({
        id: `calibration-${calibration.session_id}-failed`,
        severity: "warning",
        title: "Calibration failed",
        message: calibration.message ?? "The calibration ended without a result.",
      });
    }
  }, [calibration.session_id, calibration.state]); // eslint-disable-line react-hooks/exhaustive-deps
}

function stateLabel(calibration: OptiTrackCalibrationState): string {
  switch (calibration.state) {
    case "collecting":
      return `collecting ${Math.round((calibration.progress ?? 0) * 100)}%`;
    case "succeeded":
      return "complete";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    case "idle":
      return "not run";
    default:
      return "unknown";
  }
}

// "forwarding" or "not calibrated": the relay forwards poses only with a calibration.
function relayText(calibration: OptiTrackCalibrationState, forwarding?: boolean | null): string {
  if (calibration.calibrated === false) {
    return `Not calibrated: the relay forwards nothing to PX4. ${calibration.calibration_message ?? ""}`.trim();
  }
  if (calibration.calibrated !== true) return "Relay calibration unknown.";
  if (forwarding === true) return "Forwarding to PX4.";
  if (forwarding === false) return "Calibrated; not forwarding (no fresh OptiTrack pose).";
  return "Calibrated.";
}

function calibrationRows(calibration: OptiTrackCalibrationState): { label: string; value: string }[] {
  const rows = [
    {
      label: "Calibration in use",
      value:
        calibration.calibrated === true
          ? alignmentText(calibration.applied_roll_deg, calibration.applied_pitch_deg, calibration.applied_yaw_deg)
          : "none",
    },
  ];
  if (calibration.calibrated === true) {
    rows.push({ label: "Calibrated", value: calibratedText(calibration) });
  }
  if (calibration.calibration_file) {
    rows.push({ label: "Calibration file", value: calibration.calibration_file });
  }
  if (typeof calibration.rigid_body_id === "number") {
    rows.push({ label: "Rigid body", value: String(calibration.rigid_body_id) });
  }
  if (calibration.state === "succeeded") {
    rows.push({
      label: "Result",
      value: alignmentText(calibration.result_roll_deg, calibration.result_pitch_deg, calibration.result_yaw_deg),
    });
    rows.push({ label: "Saved", value: savedText(calibration) });
  }
  if (calibration.state === "collecting" || calibration.state === "succeeded" || calibration.state === "failed") {
    rows.push(
      {
        label: "Current estimate",
        value: alignmentText(
          calibration.estimate_roll_deg,
          calibration.estimate_pitch_deg,
          calibration.estimate_yaw_deg,
        ),
      },
      { label: "Rotation collected", value: degrees(calibration.rotation_deg, 0) },
      { label: "Axis coverage", value: number(calibration.axis_spread, 2) },
      { label: "Residual", value: degrees(calibration.residual_deg, 2) },
      { label: "Uncertainty", value: degrees(calibration.uncertainty_deg, 2) },
      { label: "OptiTrack delay", value: typeof calibration.lag_ms === "number" ? `${calibration.lag_ms.toFixed(0)} ms` : "unknown" },
      { label: "Time", value: timeText(calibration) },
    );
  }
  return rows;
}

function calibratedText(calibration: OptiTrackCalibrationState): string {
  const source = calibration.calibration_source ?? "unknown source";
  return `${calibration.calibrated_at ?? "unknown time"} (${source})`;
}

function savedText(calibration: OptiTrackCalibrationState): string {
  if (calibration.persisted === true) return calibration.persist_message ?? "saved";
  if (calibration.persisted === false) return calibration.persist_message ?? "not saved";
  return calibration.persist_message ?? "saving";
}

function alignmentText(roll?: number | null, pitch?: number | null, yaw?: number | null): string {
  if (typeof roll !== "number" || typeof pitch !== "number" || typeof yaw !== "number") return "unknown";
  return `roll ${roll.toFixed(1)}°, pitch ${pitch.toFixed(1)}°, yaw ${yaw.toFixed(1)}°`;
}

function degrees(value: number | null | undefined, digits: number): string {
  return typeof value === "number" ? `${value.toFixed(digits)}°` : "unknown";
}

function number(value: number | null | undefined, digits: number): string {
  return typeof value === "number" ? value.toFixed(digits) : "unknown";
}

function timeText(calibration: OptiTrackCalibrationState): string {
  if (typeof calibration.elapsed_s !== "number") return "unknown";
  const limit = typeof calibration.timeout_s === "number" ? ` of ${calibration.timeout_s.toFixed(0)} s` : "";
  return `${calibration.elapsed_s.toFixed(0)} s${limit}`;
}
