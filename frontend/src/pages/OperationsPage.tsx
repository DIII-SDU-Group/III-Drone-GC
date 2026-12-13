import { useEffect, useMemo, useRef, useState } from "react";

import {
  DisabledControl,
  NumericField,
  PressAndHoldButton,
  ToastRegion,
  UrgentActionButton,
  type CommandResult,
  type ToastMessage,
} from "../components";
import type { RuntimeCommandDispatcher } from "../api/commands";
import type { CommandResponse } from "../generated/contracts";
import { customOperationUnavailableReason, type RuntimeStoreState } from "../state";
import { CUSTOM_OPERATION_ACTIVATE_COMMAND, CustomOperationActivateButton, flightDisabledReason } from "./FlightPage";

type FieldDef = {
  key: string;
  label: string;
  type: "number" | "text" | "frame";
  unit?: string;
  // Entered in degrees (or degrees per second) and sent in radians, as the
  // maneuver servers expect.
  degrees?: boolean;
  min?: number;
  max?: number;
  step?: number;
  defaultValue: string | number;
};

type OperationDef = {
  operation: string;
  label: string;
  commandId: string;
  requiresFrame?: boolean;
  requiresTargetContext?: boolean;
  requiresCableContext?: boolean;
  fields: FieldDef[];
};

const operationDefs: OperationDef[] = [
  {
    operation: "fly_to_position",
    label: "Fly to position",
    commandId: "custom_operation.fly_to_position.start",
    requiresFrame: true,
    fields: positionFields("drone"),
  },
  {
    operation: "cable_aware_fly_to_position",
    label: "Cable-aware fly to position",
    commandId: "custom_operation.cable_aware_fly_to_position.start",
    requiresFrame: true,
    requiresCableContext: true,
    fields: positionFields("world"),
  },
  {
    operation: "fly_to_object",
    label: "Fly to object",
    commandId: "custom_operation.fly_to_object.start",
    requiresTargetContext: true,
    fields: targetFields(),
  },
  {
    operation: "cable_landing",
    label: "Cable landing",
    commandId: "custom_operation.cable_landing.start",
    requiresCableContext: true,
    fields: [{ key: "target_cable_id", label: "Cable ID", type: "number", min: 0, max: 999, defaultValue: 0 }],
  },
  {
    operation: "cable_takeoff",
    label: "Cable takeoff",
    commandId: "custom_operation.cable_takeoff.start",
    requiresCableContext: true,
    fields: [
      { key: "target_cable_id", label: "Cable ID", type: "number", min: 0, max: 999, defaultValue: 0 },
      { key: "target_cable_distance", label: "Cable distance", type: "number", unit: "m", min: 0, max: 20, step: 0.1, defaultValue: 1 },
    ],
  },
  {
    operation: "hover",
    label: "Hover",
    commandId: "custom_operation.hover.start",
    fields: hoverFields(),
  },
  {
    operation: "hover_by_object",
    label: "Hover by object",
    commandId: "custom_operation.hover_by_object.start",
    requiresTargetContext: true,
    fields: [...targetFields(), ...hoverFields()],
  },
  {
    operation: "hover_on_cable",
    label: "Hover on cable",
    commandId: "custom_operation.hover_on_cable.start",
    requiresCableContext: true,
    fields: [
      { key: "target_cable_id", label: "Cable ID", type: "number", min: 0, max: 999, defaultValue: 0 },
      { key: "duration_s", label: "Duration", type: "number", unit: "s", min: 0, max: 600, step: 1, defaultValue: 10 },
      { key: "target_z_velocity", label: "Z velocity", type: "number", unit: "m/s", min: -5, max: 5, step: 0.1, defaultValue: 0 },
      { key: "target_yaw_rate", label: "Yaw rate", type: "number", unit: "deg/s", min: -180, max: 180, step: 1, defaultValue: 0, degrees: true },
    ],
  },
];

export function OperationsPage({
  state,
  dispatchCommand,
}: {
  state: RuntimeStoreState;
  dispatchCommand: RuntimeCommandDispatcher;
}) {
  const initialValues = useMemo(() => initialOperationValues(), []);
  const [values, setValues] = useState(initialValues);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [readiness, setReadiness] = useState<Record<string, string>>({});
  const customOperationModeActive = isCustomOperationModeActive(state);
  const lastResult = lastOperationResult(state);
  const activation = customOperationActivation(state);
  useFailureNotice(lastResult, (toast) => setToasts((current) => [...current, toast]));
  // Operations the runtime profile does not offer are listed, not offered.
  const availableDefs = operationDefs.filter((def) => !customOperationUnavailableReason(state, def.operation));
  const restrictionReasons = operationDefs
    .map((def) => customOperationUnavailableReason(state, def.operation))
    .filter((reason): reason is string => Boolean(reason));

  async function runCommand(commandId: string, parameters?: Record<string, unknown>) {
    try {
      const response = parameters ? await dispatchCommand(commandId, parameters) : await dispatchCommand(commandId);
      const result = commandResponseToResult(response);
      setToasts((current) => [...current, { ...result, autoDismissMs: response.accepted ? 2400 : undefined }]);
      return response;
    } catch (error) {
      const result = errorToResult(commandId, error);
      setToasts((current) => [...current, result]);
      return null;
    }
  }

  async function validate(def: OperationDef) {
    const response = await runCommand("custom_operation.validate", {
      operation: def.operation,
      arguments: operationArguments(def, values[def.operation]),
    });
    if (response) {
      setReadiness((current) => ({
        ...current,
        [def.operation]: response.accepted ? "Ready" : response.rejection?.message ?? "Not ready",
      }));
    }
  }

  return (
    <div className="workflow-page operations-page">
      <section className="workflow-section" aria-label="Custom Operation mode">
        <div className="workflow-section__heading">
          <h3>Custom Operation Mode</h3>
          <span>{customOperationModeActive ? "selected" : "not selected"}</span>
        </div>
        <dl className="status-list">
          <div>
            <dt>CustomOperation mode</dt>
            <dd>{customOperationModeActive ? "active" : "inactive"}</dd>
          </div>
          <div>
            <dt>PX4 mode</dt>
            <dd>{state.domains.vehicle?.nav_state ?? state.domains.vehicle?.flight_mode ?? "unknown"}</dd>
          </div>
          <div>
            <dt>Control owner</dt>
            <dd>{state.domains.control?.owner ?? "unknown"}</dd>
          </div>
          <div>
            <dt>Activation</dt>
            <dd>{activation.text}</dd>
          </div>
        </dl>
        {activation.error ? <p className="control-reason" role="alert">{activation.error}</p> : null}
        <div className="operation-actions custom-operation-mode-actions">
          <CustomOperationActivateButton
            state={state}
            showReason
            onActivate={() => void runCommand(CUSTOM_OPERATION_ACTIVATE_COMMAND)}
          />
          <UrgentActionButton
            label="Hold (leave Custom Operation)"
            onAction={() => void runCommand("px4.hold")}
            disabledReason={flightDisabledReason(state, "px4.hold")}
          />
        </div>
        <p className="control-hint">
          The RC switch&apos;s Mission position starts III Mission, not Custom Operation: activate it here or on the
          Flight page, in flight. There is no separate deactivate command: Hold, or the pilot&apos;s mode switch, leaves it.
        </p>
      </section>

      <section className="workflow-section">
        <h3>Active Operation</h3>
        <dl className="status-list">
          <div>
            <dt>ID</dt>
            <dd>{state.domains.operation?.active_operation_id ?? "none"}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{state.domains.operation?.active_operation_type ?? "none"}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{state.domains.operation?.status ?? "idle"}</dd>
          </div>
          <div>
            <dt>Last result</dt>
            <dd>{lastResult ? resultText(lastResult) : "none"}</dd>
          </div>
        </dl>
        <UrgentActionButton
          label="Cancel operation"
          onAction={() => void runCommand("custom_operation.cancel", {})}
          disabledReason={operationCancelDisabledReason(state)}
        />
      </section>

      {restrictionReasons.length ? (
        <ul className="control-reason profile-restriction" aria-label="Unavailable custom operations">
          {restrictionReasons.map((reason) => <li key={reason}>{reason}</li>)}
        </ul>
      ) : null}

      <section className="operation-form-grid" aria-label="Custom operation forms">
        {availableDefs.map((def) => {
          const disabledReason = operationDisabledReason(state, def);
          return (
            <article className="operation-form" key={def.operation}>
              <div className="operation-form__heading">
                <h3>{def.label}</h3>
                <span>{def.operation}</span>
              </div>
              {def.requiresFrame ? (
                <p className="operation-form__frame-hint">{frameHint(String(values[def.operation].frame_id))}</p>
              ) : null}
              {def.fields.map((field) => (
                <OperationField
                  def={def}
                  disabledReason={field.type === "frame" ? disabledReason : undefined}
                  field={field}
                  key={field.key}
                  value={values[def.operation][field.key]}
                  onChange={(value) =>
                    setValues((current) => ({
                      ...current,
                      [def.operation]: { ...current[def.operation], [field.key]: value },
                    }))
                  }
                />
              ))}
              {readiness[def.operation] ? <p className="selected-runtime">Readiness: {readiness[def.operation]}</p> : null}
              <div className="operation-actions">
                <DisabledControl reason={disabledReason}><button type="button" disabled={Boolean(disabledReason)} onClick={() => void validate(def)}>Validate</button></DisabledControl>
                <PressAndHoldButton
                  label="Start operation"
                  onConfirm={() =>
                    void runCommand(def.commandId, {
                      operation: def.operation,
                      arguments: operationArguments(def, values[def.operation]),
                      hold_confirmed: true,
                    })
                  }
                  disabledReason={disabledReason}
                />
              </div>
            </article>
          );
        })}
      </section>

      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  );
}

function OperationField({
  def,
  field,
  value,
  disabledReason,
  onChange,
}: {
  def: OperationDef;
  field: FieldDef;
  value: string | number;
  disabledReason?: string;
  onChange: (value: string | number) => void;
}) {
  const id = `${def.operation}-${field.key}`;
  if (field.type === "number") {
    return (
      <NumericField
        id={id}
        label={field.label}
        value={Number(value)}
        unit={field.unit ?? "value"}
        min={field.min ?? -9999}
        max={field.max ?? 9999}
        step={field.step ?? 1}
        onChange={onChange}
      />
    );
  }
  if (field.type === "frame") {
    return (
      <div className="field-stack">
        <label htmlFor={id}>{field.label}</label>
        <DisabledControl reason={disabledReason} className="disabled-control--fill"><select id={id} value={String(value)} disabled={Boolean(disabledReason)} onChange={(event) => onChange(event.target.value)}>
          {COORDINATE_FRAMES.map((frame) => (
            <option key={frame.id} value={frame.id}>{frame.label}</option>
          ))}
        </select></DisabledControl>
      </div>
    );
  }
  return (
    <div className="field-stack">
      <label htmlFor={id}>{field.label}</label>
      <input id={id} value={String(value)} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

// Positions are given in the world frame (the lab's Motive frame indoors) or
// relative to the aircraft; the maneuver server fixes a drone-frame target in
// the world frame once, when the operation starts.
const COORDINATE_FRAMES = [
  { id: "drone", label: "drone (relative to the aircraft)" },
  { id: "world", label: "world" },
] as const;

function frameHint(frameId: string): string {
  return frameId === "drone"
    ? "Relative to the aircraft when the operation starts: x forward, y left, z up; yaw relative to its heading. All zero holds the current position."
    : "World coordinates (the Motive frame in the lab): x, y, z up from the origin; yaw counter-clockwise from +x.";
}

function positionFields(frameDefault: "drone" | "world"): FieldDef[] {
  return [
    { key: "frame_id", label: "Coordinate frame", type: "frame", defaultValue: frameDefault },
    { key: "x", label: "X", type: "number", unit: "m", min: -100, max: 100, step: 0.1, defaultValue: 0 },
    { key: "y", label: "Y", type: "number", unit: "m", min: -100, max: 100, step: 0.1, defaultValue: 0 },
    // A drone-frame target defaults to no change; a world-frame one to 2 m up.
    { key: "z", label: "Z", type: "number", unit: "m", min: -20, max: 100, step: 0.1, defaultValue: frameDefault === "drone" ? 0 : 2 },
    { key: "yaw", label: "Yaw", type: "number", unit: "deg", min: -180, max: 180, step: 1, defaultValue: 0, degrees: true },
  ];
}

// An object target is the object's place relative to the aircraft at the
// target, in the drone frame (the only frame accepted for fly-to-object and
// hover-by-object; the GUI offers no other). Type 1 is a cable; the default
// stands off 1.5 m below it (Core refuses less than
// /control/maneuver_controller/object_min_standoff_m: a zero offset would put
// the aircraft on the object). The target is fixed relative to the object.
function targetFields(): FieldDef[] {
  return [
    { key: "target_id", label: "Target ID", type: "number", min: 0, max: 9999, defaultValue: 0 },
    { key: "target_type", label: "Target type", type: "number", min: 0, max: 99, defaultValue: 1 },
    { key: "target_transform_translation_z", label: "Object above the target", type: "number", unit: "m", min: 0, max: 10, step: 0.1, defaultValue: 1.5 },
  ];
}

function hoverFields(): FieldDef[] {
  return [
    { key: "duration_s", label: "Duration", type: "number", unit: "s", min: 0, max: 600, step: 1, defaultValue: 10 },
    { key: "sustain_duration_s", label: "Sustain duration", type: "number", unit: "s", min: 0, max: 600, step: 1, defaultValue: 0 },
  ];
}

function initialOperationValues(): Record<string, Record<string, string | number>> {
  return Object.fromEntries(
    operationDefs.map((def) => [def.operation, Object.fromEntries(def.fields.map((field) => [field.key, field.defaultValue]))]),
  );
}

function operationArguments(def: OperationDef, values: Record<string, string | number>): Record<string, unknown> {
  const fields = Object.fromEntries(
    def.fields.map((field) => [
      field.key,
      field.degrees ? (Number(values[field.key]) * Math.PI) / 180 : values[field.key],
    ]),
  );
  // Object targets are always in the drone frame.
  return def.requiresTargetContext ? { ...fields, reference_frame_id: "drone" } : fields;
}

function operationDisabledReason(state: RuntimeStoreState, def: OperationDef): string | undefined {
  if (state.connection.commands_disabled_reason) {
    return state.connection.commands_disabled_reason;
  }
  if (!isCustomOperationModeActive(state)) {
    return "CustomOperation mode is not active.";
  }
  const vehicle = state.domains.vehicle;
  if (!vehicle || vehicle.freshness === "stale" || vehicle.in_air !== true) {
    return "Operation start requires fresh in-flight vehicle state.";
  }
  if (def.requiresTargetContext && state.domains.perception?.freshness === "stale") {
    return "Target operation requires fresh perception context.";
  }
  if (def.requiresCableContext && state.domains.powerline?.freshness === "stale") {
    return "Cable operation requires fresh powerline context.";
  }
  return undefined;
}

function isCustomOperationModeActive(state: RuntimeStoreState): boolean {
  const operation = state.domains.operation;
  if (!operation || operation.source_availability === "unavailable") {
    return false;
  }
  if (operation.degraded_reason) {
    return false;
  }
  if (operation.status === "custom_operation_idle" || operation.status === "custom_operation_active") {
    return true;
  }
  const latest = operation.latest ?? {};
  return latest.control_owner === "custom_operation" || latest.operation_state_label === "custom_operation_idle";
}

type ActivationState = { text: string; error?: string };

// The Custom Operation activation as the runtime reports it: its control
// transition (activating, confirmed, timed out, rejected), or the refusal of
// the newest activation command.
function customOperationActivation(state: RuntimeStoreState): ActivationState {
  const transition = state.domains.control?.latest?.transition;
  if (isRecord(transition) && transition.target === "custom_operation") {
    const status = String(transition.status ?? "unknown");
    const message = typeof transition.message === "string" && transition.message ? transition.message : undefined;
    if (status === "transitioning") return { text: "activating, waiting for PX4 to confirm the mode" };
    if (status === "active") return { text: message ?? "Custom Operation mode confirmed" };
    if (status === "timed_out" || status === "rejected") {
      return {
        text: status === "timed_out" ? "timed out" : "rejected",
        error: `Custom Operation activation ${status === "timed_out" ? "timed out" : "was rejected"}: ${message ?? "no reason given"}`,
      };
    }
    return { text: message ? `${status}: ${message}` : status };
  }
  const result = [...state.command_results].reverse().find((item) => item.command_id === CUSTOM_OPERATION_ACTIVATE_COMMAND);
  if (result && ["failed", "rejected", "cancelled"].includes(result.status)) {
    return {
      text: result.status,
      error: `Custom Operation activation ${result.status}: ${result.rejection?.message ?? "no reason given"}`,
    };
  }
  if (result && ["accepted", "running"].includes(result.status)) {
    return { text: "requested" };
  }
  return { text: "none" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOperationActive(state: RuntimeStoreState): boolean {
  const operation = state.domains.operation;
  return Boolean(operation?.active_operation_id || operation?.latest?.operation_active === true);
}

// Shared by the global safety controls; a non-component export intentionally makes this a full-refresh boundary.
// eslint-disable-next-line react-refresh/only-export-components
export function operationCancelDisabledReason(state: RuntimeStoreState): string | undefined {
  if (state.connection.commands_disabled_reason) {
    return state.connection.commands_disabled_reason;
  }
  const runtimeReasons = state.domains.control?.latest?.command_permissions;
  if (runtimeReasons && typeof runtimeReasons === "object") {
    const reasons = (runtimeReasons as Record<string, unknown>)["custom_operation.cancel"];
    if (Array.isArray(reasons) && reasons.length > 0) {
      return reasons.map(String).join("; ");
    }
  }
  return isOperationActive(state) ? undefined : "No custom operation is active.";
}

// code: Core's stable reason code (ManeuverReasonCode, the result's error_code); the
// error's wording may change, the code does not.
type OperationResult = { operationId: string; operation: string; outcome: "succeeded" | "failed" | "cancelled"; error?: string; code?: string };

// The newest finished operation, from the runtime's operation events.
function lastOperationResult(state: RuntimeStoreState): OperationResult | null {
  const events = state.domains.operation?.latest?.operation_events;
  if (!Array.isArray(events)) return null;
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index] as { event_type?: string; operation_id?: string; operation?: string; payload?: { result?: Record<string, unknown> } };
    if (event?.event_type !== "result") continue;
    const result = event.payload?.result ?? {};
    const cancelled = result.cancelled === true || result.status === "cancelled";
    const error = typeof result.error === "string" && result.error ? result.error : undefined;
    const code = typeof result.error_code === "string" && result.error_code ? result.error_code : undefined;
    return {
      operationId: String(event.operation_id ?? ""),
      operation: String(event.operation ?? "operation"),
      outcome: cancelled ? "cancelled" : result.success === true ? "succeeded" : "failed",
      error,
      code,
    };
  }
  return null;
}

function resultText(result: OperationResult): string {
  const label = operationLabel(result.operation);
  const code = result.code ? ` (${result.code})` : "";
  return result.outcome === "failed" ? `${label} failed${code}: ${result.error ?? "no reason given"}` : `${label} ${result.outcome}`;
}

function operationLabel(operation: string): string {
  return operationDefs.find((def) => def.operation === operation)?.label ?? operation;
}

// Tells the operator once when an operation fails, with its reason; a result
// already on screen when the page opens is not announced again.
function useFailureNotice(result: OperationResult | null, notify: (toast: ToastMessage) => void) {
  const seen = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const key = result ? `${result.operationId}:${result.outcome}` : null;
    if (seen.current === undefined) {
      seen.current = key;
      return;
    }
    if (key === seen.current) return;
    seen.current = key;
    if (result?.outcome === "failed") {
      notify({
        id: `operation-${result.operationId}-failed`,
        severity: "danger",
        title: `${operationLabel(result.operation)} failed`,
        message: `${result.error ?? "The operation ended without a reason."}${result.code ? ` (${result.code})` : ""}`,
      });
    }
  }, [result?.operationId, result?.outcome]); // eslint-disable-line react-hooks/exhaustive-deps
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
