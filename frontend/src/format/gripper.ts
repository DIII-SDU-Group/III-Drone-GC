import type { PayloadDomainState } from "../generated/contracts";

// The magnetic charger gripper's states, as the Runtime derives them from the
// board's status and the charger/gripper node's commanded state
// (payload.latest.gripper_state): Close only arms the gripper; the board keeps
// reporting OPEN until a conducting cable enters and latches it (CLOSED).
export type GripperStateKey = "open" | "armed" | "closed" | "opening" | "unknown";

export type GripperView = {
  state: GripperStateKey;
  label: string;
  boardStatusAgeS: number | null;
  commanded: "open" | "close" | "unknown";
  commandedAgeS: number | null;
  lastRefusalReason: string | null;
  // Read-only evidence that the aircraft may hang on the cable (it refuses nothing).
  cableHoldReason: string | null;
  // False on an older Runtime that does not report the cable hold at all.
  cableHoldKnown: boolean;
};

const STATE_LABELS: Record<GripperStateKey, string> = {
  open: "Open",
  armed: "Armed (waiting for cable)",
  closed: "Closed (latched)",
  opening: "Opening (board still reports CLOSED)",
  unknown: "Unknown",
};

const STATE_KEYS = new Set<string>(Object.keys(STATE_LABELS));

// Every key is read defensively: an older Runtime has only gripper_status
// ("open" | "closed" | "unknown"), which is then the state shown.
export function gripperView(payload: PayloadDomainState | null | undefined): GripperView {
  const latest = (payload?.latest ?? {}) as Record<string, unknown>;
  const reported = text(latest.gripper_state);
  const state: GripperStateKey = reported && STATE_KEYS.has(reported)
    ? (reported as GripperStateKey)
    : fallbackState(payload?.gripper_status);
  const commanded = text(latest.gripper_commanded);
  return {
    state,
    label: (reported && STATE_KEYS.has(reported) ? text(latest.gripper_state_label) : null) ?? STATE_LABELS[state],
    boardStatusAgeS: seconds(latest.gripper_status_age_s),
    commanded: commanded === "open" || commanded === "close" ? commanded : "unknown",
    commandedAgeS: seconds(latest.gripper_commanded_age_s),
    lastRefusalReason: text(latest.gripper_last_refusal_reason),
    cableHoldReason: text(latest.cable_hold_reason),
    cableHoldKnown: "cable_hold_reason" in latest,
  };
}

export function gripperStateLabel(payload: PayloadDomainState | null | undefined): string {
  return gripperView(payload).label;
}

export function ageText(value: number | null, missing = "unknown"): string {
  if (value === null) return missing;
  if (value < 0) return "no frame yet";
  return value < 10 ? `${value.toFixed(1)} s` : `${Math.round(value)} s`;
}

export function commandedText(view: GripperView): string {
  const name = view.commanded === "close" ? "Close (arm)" : view.commanded === "open" ? "Open" : "unknown";
  return view.commandedAgeS === null || view.commanded === "unknown" ? name : `${name} (reported ${ageText(view.commandedAgeS)} ago)`;
}

// The cable hold only informs: restarts and the gripper controls go ahead.
export function cableHoldText(view: GripperView): string {
  if (view.cableHoldReason) return `the aircraft may hang on the cable: ${view.cableHoldReason}`;
  return view.cableHoldKnown ? "none" : "unknown";
}

function fallbackState(status: string | null | undefined): GripperStateKey {
  if (status === "open") return "open";
  if (status === "closed") return "closed";
  return "unknown";
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function seconds(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
