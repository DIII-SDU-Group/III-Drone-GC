import { useState } from "react";

import { DisabledControl, ToastRegion, type CommandResult, type ToastMessage } from "../components";
import type { RuntimeCommandDispatcher } from "../api/commands";
import { ageText, cableHoldText, commandedText, gripperView } from "../format/gripper";
import type { CommandResponse, GripperCommandParameters } from "../generated/contracts";
import { profileSurfaceUnavailableReason, type RuntimeStoreState } from "../state";

// The GUI's Open and Close are the operator's decision: they always reach the
// charger/gripper board, whatever PX4's armed, landed or thrust state, the
// board's reported state, the cable hold or the mission state. The Runtime
// sends them past its mission rule and Open check, and the node past its OPEN
// gate (it logs a WARN naming what it overrode and keeps an overridden OPEN
// until a Close). Mission trees, the MCP and the CLI never set this.
const OPERATOR_OVERRIDE = { operator_override: true } satisfies GripperCommandParameters;

export function PayloadPage({
  state,
  dispatchCommand,
}: {
  state: RuntimeStoreState;
  dispatchCommand: RuntimeCommandDispatcher;
}) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const profileRestriction = profileSurfaceUnavailableReason(state, "payload");
  const actionReason = gripperDisabledReason(state);
  const gripper = gripperView(state.domains.payload);

  async function run(commandId: string) {
    try {
      const response = await dispatchCommand(commandId, OPERATOR_OVERRIDE);
      const result = commandResponseToResult(response);
      setToasts((current) => [...current, { ...result, autoDismissMs: response.accepted ? 2400 : undefined }]);
    } catch (error) {
      const result = errorToResult(commandId, error);
      setToasts((current) => [...current, result]);
    }
  }

  return (
    <div className="workflow-page payload-page">
      {profileRestriction ? <p className="control-reason profile-restriction" role="note">{profileRestriction}</p> : null}
      <section className="workflow-section">
        <h3>Payload Status</h3>
        <dl className="status-list">
          <div>
            <dt>Gripper</dt>
            <dd className={`gripper-state gripper-state--${gripper.state}`} data-gripper-state={gripper.state}>{gripper.label}</dd>
          </div>
          <div>
            <dt>Board status age</dt>
            <dd>{ageText(gripper.boardStatusAgeS)}</dd>
          </div>
          <div>
            <dt>Commanded</dt>
            <dd>{commandedText(gripper)}</dd>
          </div>
          <div>
            <dt>Last refusal</dt>
            <dd>{gripper.lastRefusalReason ?? "none"}</dd>
          </div>
          <div>
            <dt>Cable hold</dt>
            <dd>{cableHoldText(gripper)}</dd>
          </div>
          <div>
            <dt>Charger</dt>
            <dd>{state.domains.payload?.charger_status ?? "unknown"}</dd>
          </div>
          <div>
            <dt>Mode</dt>
            <dd>{chargerMode(state)}</dd>
          </div>
          <div>
            <dt>Battery</dt>
            <dd>{state.domains.payload?.battery_voltage != null ? `${state.domains.payload.battery_voltage} V` : "unknown"}</dd>
          </div>
          <div>
            <dt>Charging power</dt>
            <dd>{state.domains.payload?.charging_power != null ? `${state.domains.payload.charging_power} W` : "unknown"}</dd>
          </div>
        </dl>
      </section>

      <section className="workflow-section">
        <h3>Gripper Controls</h3>
        <div className="segmented-control" role="group" aria-label="Gripper commands">
          <DisabledControl reason={actionReason}>
            <button
              type="button"
              aria-label="Open gripper"
              disabled={Boolean(actionReason)}
              onClick={() => void run("payload.gripper.open")}
            >
              Open
            </button>
          </DisabledControl>
          <DisabledControl reason={actionReason}>
            <button type="button" aria-label="Close gripper" disabled={Boolean(actionReason)} onClick={() => void run("payload.gripper.close")}>Close</button>
          </DisabledControl>
        </div>
      </section>

      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  );
}

// Open and Close are always offered and always sent (OPERATOR_OVERRIDE),
// whatever the reported gripper status, the mission or custom operation and
// the aircraft's state, also while an earlier command is still answering: a
// magnetic gripper's Close only arms it (it latches when a conducting cable
// enters), so the status stays "open" and the operator must still be able to
// send Open to disarm it, or resend either command. They are disabled only
// where nothing can reach a board: a profile without payload, or commands
// disabled because the Runtime API is not connected.
function gripperDisabledReason(state: RuntimeStoreState): string | undefined {
  const profileRestriction = profileSurfaceUnavailableReason(state, "payload");
  if (profileRestriction) {
    return profileRestriction;
  }
  if (state.connection.commands_disabled_reason) {
    return state.connection.commands_disabled_reason;
  }
  return undefined;
}

function chargerMode(state: RuntimeStoreState): string {
  const mode = state.domains.payload?.latest?.charger_operating_mode;
  return typeof mode === "string" || typeof mode === "number" ? String(mode) : "unknown";
}

function commandResponseToResult(response: CommandResponse): CommandResult {
  return {
    id: response.request_id,
    severity: response.accepted ? "success" : "danger",
    title: response.accepted ? "Command accepted" : "Command rejected",
    message: response.rejection?.message ?? response.message ?? response.command_id,
    timestamp: response.timestamp,
  };
}

function errorToResult(commandId: string, error: unknown): CommandResult {
  return {
    id: `${commandId}-error`,
    severity: "danger",
    title: "Command failed",
    message: error instanceof Error ? error.message : String(error),
  };
}
