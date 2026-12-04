import { useId, useState } from "react";

import { DisabledControl, ToastRegion, type CommandResult, type ToastMessage } from "../components";
import type { RuntimeCommandDispatcher } from "../api/commands";
import { ageText, cableHoldText, commandedText, gripperView } from "../format/gripper";
import type { CommandResponse } from "../generated/contracts";
import { profileSurfaceUnavailableReason, type RuntimeStoreState } from "../state";

export function PayloadPage({
  state,
  dispatchCommand,
}: {
  state: RuntimeStoreState;
  dispatchCommand: RuntimeCommandDispatcher;
}) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingCommand, setPendingCommand] = useState<string | null>(null);
  const disabledReason = gripperDisabledReason(state);
  const profileRestriction = profileSurfaceUnavailableReason(state, "payload");
  const actionReason = gripperActionDisabledReason(disabledReason, pendingCommand);
  const gripper = gripperView(state.domains.payload);
  const openNoteId = useId();

  async function run(commandId: string) {
    if (pendingCommand) return;
    setPendingCommand(commandId);
    try {
      const response = await dispatchCommand(commandId);
      const result = commandResponseToResult(response);
      setToasts((current) => [...current, { ...result, autoDismissMs: response.accepted ? 2400 : undefined }]);
    } catch (error) {
      const result = errorToResult(commandId, error);
      setToasts((current) => [...current, result]);
    } finally {
      setPendingCommand(null);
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
              aria-describedby={gripper.openPrecheck && !actionReason ? openNoteId : undefined}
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
        {/* The gate is enforced onboard (Runtime and the charger/gripper node);
            the GUI always sends and shows why Open would be refused now. */}
        {gripper.openPrecheck ? (
          <p className="control-reason" id={openNoteId} role="note" aria-label="Open precheck">Open will be refused: {gripper.openPrecheck}</p>
        ) : null}
      </section>

      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  );
}

// Open and Close are always offered whatever the reported gripper status: a
// magnetic gripper's Close only arms it (it latches when a conducting cable
// enters), so the status stays "open" and the operator must still be able to
// send Open to disarm it, or resend either command. Whether Open is safe (the
// aircraft in flight with upward thrust) is decided onboard: the Runtime and
// the charger/gripper node refuse it, and the toast shows their reason.
function gripperActionDisabledReason(globalReason?: string, pendingCommand?: string | null): string | undefined {
  if (globalReason) return globalReason;
  if (pendingCommand) return "A gripper command is pending.";
  return undefined;
}

function gripperDisabledReason(state: RuntimeStoreState): string | undefined {
  const profileRestriction = profileSurfaceUnavailableReason(state, "payload");
  if (profileRestriction) {
    return profileRestriction;
  }
  if (state.connection.commands_disabled_reason) {
    return state.connection.commands_disabled_reason;
  }
  if (state.domains.mission?.latest?.mission_active === true || state.domains.mission?.mission_state === "active") {
    return "gripper commands are disabled in Mission mode";
  }
  if (state.domains.operation?.latest?.operation_active === true || state.domains.operation?.active_operation_id) {
    return "gripper commands are disabled while a custom operation action is active";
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
