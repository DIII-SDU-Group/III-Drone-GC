// The selected mission and the mission status, on every page.
//
// The selection is drone state: the mission executor stores it on the
// vehicle and the Runtime API reports it in the mission domain
// (specification.selection_*). The GUI never stores a selection; it shows
// what the drone reports, including why a stored selection fell back to the
// profile default and the last refused selection.

import { Route } from "lucide-react";

import type { RuntimeStoreState } from "../state";

type Tone = "ok" | "info" | "warning" | "danger" | "unknown";

// How long the header shows a cancelled mission start (PX4 left III Mission
// during its hold), in ms.
export const START_CANCELLED_SHOWN_MS = 15_000;

export type MissionHeadline = {
  selected: string;
  selectionDetail: string;
  selectionTone: Tone;
  status: string;
  statusDetail?: string;
  statusTone: Tone;
  // A refused selection (role alert) or why a start would be refused now.
  refusal?: { text: string; kind: "selection" | "start" };
};

const SELECTION_LABELS: Record<string, string> = {
  default: "profile default",
  selected: "selected by an operator, stored on the aircraft",
  restored: "restored on the aircraft after a restart",
  fallback: "profile default: the stored selection was not restored",
};

// Shared with the shell and its tests; a non-component export.
// eslint-disable-next-line react-refresh/only-export-components
export function missionHeadline(state: RuntimeStoreState, now: number = Date.now()): MissionHeadline {
  const mission = state.domains.mission;
  const spec = mission?.specification;
  const fresh = mission?.freshness === "fresh";
  const selected = spec?.catalog_id ?? mission?.active_spec_id ?? "unknown";

  const source = spec?.selection_source ?? "unknown";
  let selectionDetail = SELECTION_LABELS[source] ?? (spec?.catalog_id && spec.catalog_id === spec.default_catalog_id ? "profile default" : "");
  let selectionTone: Tone = source === "fallback" ? "warning" : source === "unknown" ? "unknown" : "ok";
  if (source === "fallback" && spec?.selection_note) selectionDetail = spec.selection_note;
  if (spec?.selection_persisted === false) {
    selectionTone = "warning";
    selectionDetail = spec.selection_note ?? "not stored on the aircraft: it does not survive a restart";
  }
  if (spec?.experimental) {
    selectionDetail = selectionDetail ? `${selectionDetail}; EXPERIMENTAL` : "EXPERIMENTAL";
    if (selectionTone === "ok") selectionTone = "warning";
  }
  if (!fresh) {
    selectionTone = "unknown";
    selectionDetail = mission ? "mission status is stale" : "no mission status";
  }

  const activeMode = mission?.modes?.find((mode) => mode.active || mode.tree_running);
  const finished = mission?.modes?.find((mode) => mode.tree_finished);
  const latest = mission?.latest ?? {};
  const exitReason = typeof latest.exit_reason === "string" && latest.exit_reason ? latest.exit_reason : undefined;
  const exitAt = typeof latest.exit_at === "string" && latest.exit_at ? ` at ${clock(latest.exit_at)}` : "";
  const rejections = Array.isArray(latest.activation_rejections)
    ? latest.activation_rejections.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];

  let status: string;
  let statusDetail: string | undefined;
  let statusTone: Tone;
  if (!fresh) {
    status = "unknown";
    statusDetail = mission?.degraded_reason ?? "mission status is stale or unavailable";
    statusTone = "unknown";
  } else if (mission?.mission_state === "active" || activeMode) {
    status = "running";
    statusDetail = activeMode?.display_name;
    statusTone = "info";
  } else if (finished) {
    // The mode's tree ended; the last PX4 takeover of this executor, if
    // any, is shown too (the executor keeps it across runs).
    status = "ended";
    statusDetail = finished.tree_success === false
      ? `${finished.display_name} failed`
      : `${finished.display_name} completed`;
    if (exitReason) statusDetail += `; last PX4 takeover: ${exitReason}${exitAt}`;
    statusTone = finished.tree_success === false ? "danger" : "ok";
  } else if (exitReason) {
    status = "ended";
    statusDetail = `PX4 took over: ${exitReason}${exitAt}`;
    statusTone = exitReason.includes("failsafe") ? "danger" : "warning";
  } else if (mission?.mission_state === "degraded") {
    status = "degraded";
    statusDetail = mission.degraded_reason ?? undefined;
    statusTone = "danger";
  } else if (mission?.mission_state === "ready") {
    status = "idle";
    statusDetail = rejections.length ? undefined : "ready to start";
    statusTone = "ok";
  } else {
    status = mission?.mission_state ?? "idle";
    statusTone = "unknown";
  }

  // The pilot flicked the switch to Mission and back within the hold: no
  // mission started. Shown briefly, unless a mission runs.
  const cancelledAt = typeof latest.start_cancelled_at === "string" ? Date.parse(latest.start_cancelled_at) : NaN;
  if (fresh && status !== "running" && !Number.isNaN(cancelledAt) && Math.abs(now - cancelledAt) <= START_CANCELLED_SHOWN_MS) {
    const elapsed = typeof latest.start_cancelled_elapsed_s === "number" ? latest.start_cancelled_elapsed_s : undefined;
    status = "start cancelled";
    statusDetail = `PX4 left the mission mode${elapsed !== undefined ? ` after ${elapsed.toFixed(1)} s` : ""} of the hold at ${clock(latest.start_cancelled_at as string)}; no mission started`;
    statusTone = "warning";
  }

  let refusal: MissionHeadline["refusal"];
  if (fresh && spec?.last_selection_refusal) {
    refusal = {
      kind: "selection",
      text: `Selection refused${spec.last_selection_refusal_at ? ` at ${clock(spec.last_selection_refusal_at)}` : ""}: ${spec.last_selection_refusal}`,
    };
  } else if (fresh && status !== "running" && rejections.length) {
    refusal = {
      kind: "start",
      text: `Start refused now: ${rejections[0]}${rejections.length > 1 ? ` (+${rejections.length - 1} more)` : ""}`,
    };
  }

  return { selected, selectionDetail, selectionTone, status, statusDetail, statusTone, refusal };
}

function clock(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleTimeString();
}

export function MissionHeader({ state, onOpenMission }: { state: RuntimeStoreState; onOpenMission: () => void }) {
  const headline = missionHeadline(state);
  return (
    <section className="mission-header" aria-label="Selected mission and mission status">
      <button type="button" className="mission-header__open" onClick={onOpenMission} aria-label="Open the Mission page">
        <Route aria-hidden="true" size={18} />
      </button>
      <div className={`mission-header__item mission-header__item--${headline.selectionTone}`}>
        <span className="eyebrow">Selected mission</span>
        <strong data-testid="mission-header-selected">{headline.selected}</strong>
        {headline.selectionDetail ? <small>{headline.selectionDetail}</small> : null}
      </div>
      <div className={`mission-header__item mission-header__item--${headline.statusTone}`}>
        <span className="eyebrow">Mission status</span>
        <strong data-testid="mission-header-status">{headline.status}</strong>
        {headline.statusDetail ? <small>{headline.statusDetail}</small> : null}
      </div>
      {headline.refusal ? (
        <p
          className={`mission-header__refusal mission-header__refusal--${headline.refusal.kind}`}
          role={headline.refusal.kind === "selection" ? "alert" : "status"}
          data-testid="mission-header-refusal"
        >
          {headline.refusal.text}
        </p>
      ) : null}
    </section>
  );
}
