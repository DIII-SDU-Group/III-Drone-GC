import { useEffect, useState, type ReactNode } from "react";

import type { RuntimeCommandDispatcher } from "../api/commands";
import { MapView } from "../components/MapView";
import { PressAndHoldButton, ToastRegion, type CommandResult, type ToastMessage } from "../components";
import { gripperStateLabel } from "../format/gripper";
import { formatOverviewAge, overviewAgeSeconds, overviewCaptureKey, staleOverviews, staleOverviewWarning } from "../format/overviewAge";
import type { CommandResponse, InspectionPreflightItem, MapState } from "../generated/contracts";
import { profileCapabilities, profileSurfaceUnavailableReason, runtimeProfile, type RuntimeStoreState } from "../state";

const APPROVAL_KEY = "iii-drone:inspection:perception-approved-at";
const PREPARATION_SNAPSHOT_KEY = "iii-drone:inspection:preparation-at-activation";
const MISSION_CATALOG_SCHEMA = "iii.mission-catalog/v1";

type MissionCatalogEntry = {
  id: string;
  classification: string;
  experimentalWarning: string | null;
};

export function MissionPage({
  state,
  mapState,
  dispatchCommand,
  onOpenPerception = () => undefined,
}: {
  state: RuntimeStoreState;
  mapState?: MapState | null;
  dispatchCommand: RuntimeCommandDispatcher;
  onOpenPerception?: () => void;
  onOpenConfiguration?: () => void;
  onOpenRuntime?: () => void;
}) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [approvedAt] = useState<string | null>(() => localStorage.getItem(APPROVAL_KEY));
  const [systemStartStages, setSystemStartStages] = useState<SystemStartStage[]>([]);
  const [catalogEntries, setCatalogEntries] = useState<MissionCatalogEntry[]>([]);
  const [catalogProfile, setCatalogProfile] = useState<string | null>(null);
  const [pendingCatalogId, setPendingCatalogId] = useState("");
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogMessage, setCatalogMessage] = useState<string | null>(null);
  const [catalogRefreshing, setCatalogRefreshing] = useState(false);
  const [catalogSelecting, setCatalogSelecting] = useState(false);
  // The operator's confirmation of old overviews, for exactly these captures.
  const [confirmedOverviewKey, setConfirmedOverviewKey] = useState<string | null>(null);
  const mission = state.domains.mission;
  const vehicle = state.domains.vehicle;
  const system = state.domains.system;
  const activeMode = mission?.modes?.find((mode) => mode.active || mode.tree_running);
  const missionInProgress = mission?.mission_state === "active" || Boolean(activeMode);
  const spec = mission?.specification;
  const ownedModeKey = typeof mission?.latest?.owned_mode === "string" ? mission.latest.owned_mode : undefined;
  const ownedMode = mission?.modes?.find((mode) => mode.mode_key === ownedModeKey);
  const startReason = missionStartDisabledReason(state, ownedModeKey);
  // A mission the runtime lets start from a disarmed, landed aircraft arms it.
  const startArms =
    !startReason && profileCapabilities(state)?.disarmed_mission_activation === true && vehicle?.armed === false && vehicle?.in_air === false;
  const startLabel = startArms
    ? `Arm and start ${ownedMode?.display_name ?? "Mission"}`
    : ownedModeKey === "inspection_demo" ? "Start Inspection" : `Start ${ownedMode?.display_name ?? "Mission"}`;
  const phaseDetail = missionPhaseDetail(mission);
  const trajectory = mapState?.trajectory;
  const activeIntents = mission?.intents?.filter((intent) => intent.lifecycle !== "cleared") ?? [];
  const livePreparation = preparationEvidence(state, approvedAt);
  const livePreparationKey = JSON.stringify(livePreparation);
  const preparation = missionInProgress ? loadPreparationSnapshot() ?? livePreparation : livePreparation;
  const runtimeProfile = missionCatalogProfile(spec?.active_profile, systemProfile(state));
  const selectionProfile = catalogProfile ?? runtimeProfile;
  const selectedCatalog = catalogEntries.find((entry) => entry.id === pendingCatalogId);
  const catalogMutationReason = missionCatalogMutationDisabledReason(state, selectionProfile, catalogSelecting);
  // A profile without overviews (opti_track) has no inspection preparation;
  // one without payload has no charger; one without a cable has no intents.
  const overviewRestriction = profileSurfaceUnavailableReason(state, "overviews");
  const payloadRestriction = profileSurfaceUnavailableReason(state, "payload");
  const intentRestriction = profileSurfaceUnavailableReason(state, "cable_intents");
  // An overview older than the runtime's threshold may come from an earlier
  // RTK base session: starting a mission that uses it needs a confirmation.
  const missionUsesOverviews = !overviewRestriction
    && (ownedModeKey === "inspection_demo" || stringList(mission?.latest?.required_capabilities).includes("overview"));
  const overviewAgeWarning = missionUsesOverviews
    ? staleOverviewWarning(staleOverviews(state.domains.powerline), state.domains.powerline?.overview_capture_max_age_s)
    : undefined;
  const overviewKey = overviewCaptureKey(state.domains.powerline);
  const overviewAgeConfirmed = confirmedOverviewKey === overviewKey;
  const startDisabledReason = startReason
    ?? (overviewAgeWarning && !overviewAgeConfirmed ? `Confirm the old overviews first: ${overviewAgeWarning}` : undefined);
  const applyCatalogReason = catalogMutationReason
    ?? (catalogEntries.length === 0 ? "Refresh installed missions before selecting one." : undefined)
    ?? (!pendingCatalogId ? "Select a compatible installed mission." : undefined);

  useEffect(() => {
    if (missionInProgress) return;
    try { sessionStorage.setItem(PREPARATION_SNAPSHOT_KEY, livePreparationKey); } catch { /* Session-only enhancement; live evidence remains available. */ }
  }, [livePreparationKey, missionInProgress]);

  async function run(commandId: string, parameters?: Record<string, unknown>) {
    try {
      const response = await dispatchCommand(commandId, parameters);
      if (commandId === "runtime.system_start") {
        setSystemStartStages(readSystemStartStages(response));
      }
      const result = commandResponseToResult(response);
      setToasts((current) => [...current, { ...result, autoDismissMs: response.accepted ? 2400 : undefined }]);
    } catch (error) {
      const result = errorToResult(commandId, error);
      setToasts((current) => [...current, result]);
    }
  }

  async function refreshMissionCatalog() {
    setCatalogError(null);
    setCatalogMessage(null);
    setCatalogRefreshing(true);
    try {
      const response = await dispatchCommand("mission.catalog.list", { all: false });
      if (!response.accepted) {
        const message = commandResponseMessage(response);
        setCatalogEntries([]);
        setCatalogProfile(null);
        setPendingCatalogId("");
        setCatalogError(message);
        setToasts((current) => [...current, commandResponseToResult(response)]);
        return;
      }
      const catalog = readMissionCatalog(response.result, runtimeProfile);
      setCatalogEntries(catalog.entries);
      setCatalogProfile(catalog.profile);
      setPendingCatalogId((current) => current && catalog.entries.some((entry) => entry.id === current)
        ? current
        : catalog.entries.find((entry) => entry.id === spec?.catalog_id)?.id ?? catalog.entries[0]?.id ?? "");
      setCatalogMessage(response.message ?? "Installed compatible missions refreshed.");
      setToasts((current) => [...current, { ...commandResponseToResult(response), autoDismissMs: 2400 }]);
    } catch (error) {
      const result = errorToResult("mission.catalog.list", error);
      setCatalogEntries([]);
      setCatalogProfile(null);
      setPendingCatalogId("");
      setCatalogError(result.message);
      setToasts((current) => [...current, result]);
    } finally {
      setCatalogRefreshing(false);
    }
  }

  async function selectMissionCatalog(parameters: Record<string, unknown>) {
    setCatalogError(null);
    setCatalogMessage(null);
    setCatalogSelecting(true);
    try {
      const response = await dispatchCommand("mission.catalog.select", parameters);
      if (!response.accepted) {
        const message = commandResponseMessage(response);
        setCatalogError(message);
        setToasts((current) => [...current, commandResponseToResult(response)]);
        return;
      }
      setCatalogMessage(parameters.default === true
        ? "Reset accepted. The aircraft runs the profile default and keeps no selection; the header shows it once the runtime reports it."
        : "Selection accepted. The aircraft stores it and keeps it across restarts; the header shows it once the runtime reports it.");
      setToasts((current) => [...current, { ...commandResponseToResult(response), autoDismissMs: 2400 }]);
    } catch (error) {
      const result = errorToResult("mission.catalog.select", error);
      setCatalogError(result.message);
      setToasts((current) => [...current, result]);
    } finally {
      setCatalogSelecting(false);
    }
  }

  return (
    <div className="workflow-page mission-page">
      <section className="mission-command-band" aria-label="Mission command and current state">
        <div>
          <p className="eyebrow">Current aircraft</p>
          <strong>{vehicle?.flight_mode ?? vehicle?.nav_state ?? "Mode unknown"}</strong>
          <span>{vehicle?.armed ? "armed" : "disarmed"} / {vehicle?.in_air ? "airborne" : "landed"}</span>
        </div>
        <div>
          <p className="eyebrow">Mission phase</p>
          <strong>{activeMode?.display_name ?? mission?.mission_state ?? "unknown"}</strong>
          <span>owner: {state.domains.control?.owner ?? "unknown"}</span>
        </div>
        <div className="mission-command-band__actions">
          <PressAndHoldButton
            label="Start III System"
            disabledReason={system?.active ? "Aircraft system is already active." : state.connection.commands_disabled_reason ?? undefined}
            onConfirm={() => void run("runtime.system_start", { profile: systemProfile(state) })}
          />
          <PressAndHoldButton
            label={startLabel}
            disabledReason={startDisabledReason}
            onConfirm={() => void run("mission.activate", { mode_key: ownedModeKey })}
          />
        </div>
      </section>

      {overviewAgeWarning && !missionInProgress ? (
        <section className="workflow-section overview-age-warning" aria-label="Old overviews">
          <p className="control-reason" role="alert">{overviewAgeWarning}</p>
          <label className="check-field" htmlFor="overview-age-confirmation">
            <input
              id="overview-age-confirmation"
              type="checkbox"
              checked={overviewAgeConfirmed}
              onChange={(event) => setConfirmedOverviewKey(event.target.checked ? overviewKey : null)}
            />
            These overviews were captured in the current RTK base session; start with them
          </label>
        </section>
      ) : null}

      {systemStartStages.length ? (
        <section className="system-start-progress" aria-label="Aircraft system start progress">
          {systemStartStages.map((stage) => (
            <div key={stage.stage} className={`system-start-progress__stage system-start-progress__stage--${stage.status}`}>
              <strong>{stage.stage}</strong><span>{stage.status}</span><small>{stage.detail}</small>
            </div>
          ))}
        </section>
      ) : null}

      <section aria-label="Preparation" className={missionInProgress ? "workflow-section mission-preparation mission-preparation--frozen" : "workflow-section mission-preparation"} aria-disabled={missionInProgress}>
        <div className="workflow-section__heading">
          <h3>Preparation</h3>
          <span>{missionInProgress ? "locked at activation" : (overviewRestriction ? preparation.preflight?.ready : preparation.eligibility?.eligible && preparation.pylonValid && preparation.storedOverviewValid) ? "ready" : "attention required"}</span>
        </div>
        {overviewRestriction ? <p className="control-hint" role="note">{overviewRestriction} The onboard preflight checks positioning instead.</p> : null}
        <ol className="mission-checklist">
          <Check labels={["Aircraft system ready", "Aircraft system not ready", "Aircraft system state unknown"]} value={preparation.systemActive} detail={preparation.systemDegradedReason} />
          {overviewRestriction ? null : (
            <>
              <Check
                labels={["Perception review acknowledged", "Perception review not acknowledged", "Perception review not acknowledged"]}
                value={Boolean(preparation.approvedAt)}
                detail={preparation.approvedAt ? `Acknowledged ${formatTime(preparation.approvedAt)}` : undefined}
                action={<button type="button" onClick={onOpenPerception}>Review perception</button>}
              />
              <Check labels={["Powerline overview stored", "Powerline overview not stored", "Powerline overview state unknown"]} value={preparation.storedOverviewValid} detail={overviewDetail(preparation.storedOverviewSource, preparation.storedOverviewCapturedAt)} />
              <Check labels={["Endpoint 1 captured", "Endpoint 1 not captured", "Endpoint 1 state unknown"]} value={preparation.pylonKnown ? preparation.pylonIds.includes(1) : undefined} />
              <Check labels={["Endpoint 2 captured", "Endpoint 2 not captured", "Endpoint 2 state unknown"]} value={preparation.pylonKnown ? preparation.pylonIds.includes(2) : undefined} />
              <Check labels={["Corridor geometry valid", "Corridor geometry invalid", "Corridor geometry state unknown"]} value={preparation.eligibility?.evaluable} />
              <Check labels={["Eligible inspection start position", "Ineligible inspection start position", "Inspection start position unknown"]} value={preparation.eligibility?.eligible} detail={preparation.eligibility?.failure_reasons?.join("; ")} />
            </>
          )}
          <Check labels={["Mission ready", "Mission not ready", "Mission readiness unknown"]} value={preparation.preflight?.ready} detail={failedHardPreflightItems(preparation.preflight?.items)?.map((item) => item.label).join("; ")} />
        </ol>
        {preparation.eligibility && !overviewRestriction ? (
          <dl className="status-list mission-eligibility">
            <div><dt>Side</dt><dd>{preparation.eligibility.side}</dd></div>
            <div><dt>Clearance</dt><dd>{metric(preparation.eligibility.measured_lateral_clearance_m)} / {metric(preparation.eligibility.required_lateral_clearance_m)}</dd></div>
            <div><dt>Start margin</dt><dd>{metric(preparation.eligibility.distance_from_start_boundary_m)}</dd></div>
            <div><dt>End margin</dt><dd>{metric(preparation.eligibility.distance_to_end_boundary_m)}</dd></div>
            <div><dt>Ingress</dt><dd>{preparation.eligibility.ingress_point_valid ? `${metric(preparation.eligibility.ingress_x)}, ${metric(preparation.eligibility.ingress_y)}, ${metric(preparation.eligibility.ingress_z)}` : "unavailable"}</dd></div>
          </dl>
        ) : null}
        {(preparation.preflight?.items ?? []).some((item) => !item.passed) ? (
          <div className="preflight-grid" aria-label="Onboard preflight exceptions">
            {(preparation.preflight?.items ?? []).filter((item) => !item.passed).map((item) => <div key={item.key} className={item.hard_gate ? "preflight-item preflight-item--fail" : "preflight-item"}><strong>{item.label}</strong><span>{item.hard_gate ? "blocked" : "advisory"}</span><small>{item.source}{item.detail ? `: ${item.detail}` : ""}</small></div>)}
          </div>
        ) : null}
      </section>

      <section className="workflow-section">
        <div className="workflow-section__heading"><h3>{payloadRestriction ? "Battery" : "Battery And Charging"}</h3><span>{mission?.battery_policy?.level ?? "unknown"}</span></div>
        <dl className="status-list battery-status-list">
          <div><dt>Remaining</dt><dd>{percent(vehicle?.battery_remaining)}</dd></div>
          {payloadRestriction ? null : (
            <>
              <div><dt>Recharge trigger</dt><dd>{mission?.battery_policy?.recharge_imminent == null ? "unknown" : mission.battery_policy.recharge_imminent ? "imminent" : "not reached"}</dd></div>
              <div><dt>Onboard threshold</dt><dd>{unit(mission?.battery_policy?.recharge_threshold_value, mission?.battery_policy?.recharge_threshold_unit ?? "V")}</dd></div>
              <div><dt>Charger</dt><dd>{state.domains.payload?.charger_status ?? "unknown"}</dd></div>
              <div><dt>Gripper</dt><dd>{gripperStateLabel(state.domains.payload)}</dd></div>
            </>
          )}
        </dl>
      </section>

      <section className="workflow-section mission-specification" aria-label="Installed Mission">
        <div className="workflow-section__heading"><h3>Installed Mission</h3><span>{spec?.catalog_ready ? spec.temporary_override ? "temporary override" : spec.classification ?? "verified" : "not verified"}</span></div>
        <dl className="status-list">
          <div><dt>Active catalog</dt><dd>{spec?.catalog_id ?? mission?.active_spec_id ?? "unknown"}</dd></div>
          <div><dt>Profile default</dt><dd>{spec?.default_catalog_id ?? "unknown"}</dd></div>
          <div><dt>Runtime profile</dt><dd>{selectionProfile}</dd></div>
          <div><dt>Selection</dt><dd>{selectionSourceLabel(spec?.selection_source, spec?.selection_persisted)}</dd></div>
        </dl>
        {spec?.selection_note ? <p className={spec.selection_source === "fallback" || spec.selection_persisted === false ? "control-reason" : "control-hint"}>{spec.selection_note}</p> : null}
        {spec?.last_selection_refusal ? <p className="control-reason" role="alert">Last refused selection: {spec.last_selection_refusal}</p> : null}
        {spec?.load_error ? <p className="control-reason">{spec.load_error}</p> : null}
        {spec?.experimental || spec?.classification === "experimental" ? <p className="control-reason">{spec.experimental_warning ?? "EXPERIMENTAL mission selected for this runtime session."}</p> : null}
        <div className="inline-actions">
          <button type="button" onClick={() => void refreshMissionCatalog()} disabled={catalogRefreshing}>
            {catalogRefreshing ? "Refreshing missions…" : "Refresh missions"}
          </button>
        </div>
        <label className="compact-field" htmlFor="mission-catalog-selection">
          Pending mission selection
          <select
            id="mission-catalog-selection"
            aria-label="Pending mission selection"
            value={pendingCatalogId}
            disabled={catalogEntries.length === 0 || catalogSelecting}
            onChange={(event) => setPendingCatalogId(event.target.value)}
          >
            <option value="">Select an installed mission</option>
            {catalogEntries.map((entry) => <option key={entry.id} value={entry.id}>{entry.id} ({entry.classification})</option>)}
          </select>
        </label>
        {selectedCatalog ? <p className="control-hint">Pending classification: {selectedCatalog.classification}</p> : null}
        {selectedCatalog?.experimentalWarning ? <p className="control-reason">{selectedCatalog.experimentalWarning}</p> : null}
        {catalogMessage ? <p className="control-hint">{catalogMessage}</p> : null}
        {catalogError ? <p className="control-reason">{catalogError}</p> : null}
        <div className="command-grid">
          <PressAndHoldButton
            label="Apply selected mission"
            disabledReason={applyCatalogReason}
            onConfirm={() => void selectMissionCatalog({ catalog_id: pendingCatalogId })}
          />
          <PressAndHoldButton
            label="Reset to default"
            disabledReason={catalogMutationReason}
            onConfirm={() => void selectMissionCatalog({ default: true })}
          />
        </div>
      </section>

      <section className="workflow-section">
        <div className="workflow-section__heading"><h3>Mission Progress</h3><span>{phaseDetail.outcome}</span></div>
        <dl className="status-list">
          <div><dt>Phase</dt><dd>{activeMode?.display_name ?? mission?.mission_state ?? "inactive"}</dd></div>
          <div><dt>Tree state</dt><dd>{phaseDetail.treeState}</dd></div>
          <div><dt>Current target</dt><dd>{mapState?.target_state?.label ?? mapState?.target_state?.status ?? "unavailable"}</dd></div>
          <div><dt>Trajectory</dt><dd>{trajectory?.points?.length ? `${trajectory.points.length} points / ${trajectory.source_status}` : "unavailable"}</dd></div>
          <div><dt>Resume state</dt><dd>{resumeStatus(mission)}</dd></div>
          <div><dt>Position source</dt><dd>{mapState?.drone_pose ? mapState.freshness : "unavailable"}</dd></div>
        </dl>
      </section>

      <section className="workflow-section mission-safety">
        <div className="workflow-section__heading"><h3>Stop And Recovery</h3><span>{mission?.operational_safety?.status?.replaceAll("_", " ") ?? "unknown"}</span></div>
        <p><strong>{mission?.operational_safety?.summary ?? "Safety state unavailable"}</strong></p>
        <p>{mission?.operational_safety?.operator_action ?? "Use RC or QGroundControl if aircraft behavior is uncertain."}</p>
      </section>

      <section className="workflow-section">
        <div className="workflow-section__heading"><h3>Mission Intent</h3><span>{activeMode?.display_name ?? "inactive"}</span></div>
        {intentRestriction ? <p className="control-reason" role="note">{intentRestriction}</p> : null}
        <div className="mission-intents">
          {!intentRestriction && activeMode?.mode_key === "inspection_demo" ? <MissionIntent label="Recharge now" command="mission.recharge_now" state={mission?.intents?.find((item) => item.intent_key === "trigger_recharge_now")?.lifecycle} run={run} /> : null}
          {!intentRestriction && activeMode?.mode_key === "cable_charging" ? <MissionIntent label="Stay on cable" command="mission.stay_on_cable" state={mission?.intents?.find((item) => item.intent_key === "stay_on_cable")?.lifecycle} run={run} /> : null}
          {!intentRestriction && activeMode?.mode_key === "cable_charging" ? <MissionIntent label="Leave cable now" command="mission.leave_cable_now" state={mission?.intents?.find((item) => item.intent_key === "interrupt_recharging_now")?.lifecycle} run={run} /> : null}
          {/* The OptiTrack cycle hovers after takeoff until the operator proceeds. */}
          {activeMode?.mode_key === "ot_cycle_takeoff" ? <MissionIntent label="Proceed" command="mission.proceed" state={mission?.intents?.find((item) => item.intent_key === "opti_track.proceed")?.lifecycle} run={run} /> : null}
          {!activeMode ? <p>No mission intent is available while the inspection mission is inactive.</p> : null}
        </div>
        {activeIntents.length ? <ol className="intent-history" aria-label="Mission intent lifecycle">{activeIntents.map((intent) => <li key={intent.intent_key}><strong>{intent.label}</strong><span>{intentLifecycleLabel(intent.lifecycle ?? "cleared")}</span>{intent.detail ? <small>{intent.detail}</small> : null}</li>)}</ol> : null}
      </section>

      <section className="workflow-section mission-map-section">
        <div className="workflow-section__heading"><h3>Aircraft And Corridor</h3><span>{mapState?.freshness ?? "unknown"}</span></div>
        <MapView mapState={mapState} projection="powerline_orthogonal" compact />
      </section>

      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  );
}

function Check({ labels, value, detail, action }: { labels: [string, string, string]; value?: boolean | null; detail?: string | null; action?: ReactNode }) {
  const ok = value === true;
  const label = value == null ? labels[2] : ok ? labels[0] : labels[1];
  return <li className={ok ? "mission-check mission-check--ok" : "mission-check"}><span aria-hidden="true">{ok ? "OK" : "--"}</span><div><strong>{label}</strong>{detail ? <small>{detail}</small> : null}</div>{action}</li>;
}

function MissionIntent({ label, command, state, run }: { label: string; command: string; state?: string; run: (command: string, parameters?: Record<string, unknown>) => Promise<void> }) {
  return <div><PressAndHoldButton label={label} onConfirm={() => void run(command, { value: true })} /><span>{intentLifecycleLabel(state ?? "cleared")}</span></div>;
}

function missionPhaseDetail(mission: RuntimeStoreState["domains"]["mission"]): { treeState: string; outcome: string } {
  const active = mission?.modes?.find((mode) => mode.active || mode.tree_running);
  if (active) return { treeState: active.tree_running ? "running" : "active", outcome: "normal operation" };
  const failed = mission?.modes?.find((mode) => mode.tree_finished && mode.tree_success === false);
  if (failed) return { treeState: `${failed.display_name} failed`, outcome: "failure or recovery required" };
  const completed = mission?.modes?.find((mode) => mode.tree_finished && mode.tree_success === true);
  if (completed) return { treeState: `${completed.display_name} completed`, outcome: "normal transition" };
  return { treeState: mission?.mission_state ?? "unknown", outcome: "inactive" };
}

function resumeStatus(mission: RuntimeStoreState["domains"]["mission"]): string {
  const recharge = mission?.intents?.find((item) => item.intent_key === "trigger_recharge_now");
  if (recharge?.lifecycle === "completed") return "inspection resumed from interrupted position";
  if (recharge?.lifecycle === "effect_active") return "inspection interrupted for recharge";
  return "not resuming";
}

function intentLifecycleLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function missionStartDisabledReason(state: RuntimeStoreState, ownedModeKey: string | undefined): string | undefined {
  if (state.connection.commands_disabled_reason) return state.connection.commands_disabled_reason;
  const mission = state.domains.mission;
  if (mission?.mission_state === "active" || mission?.modes?.some((mode) => mode.active || mode.tree_running)) return "Mission is already active.";
  if (mission?.specification?.catalog_ready !== true) return mission?.specification?.load_error ?? "Installed mission catalog is not ready.";
  if (!ownedModeKey) return "The selected mission has no reported activation mode.";
  const ownedMode = mission?.modes?.find((mode) => mode.mode_key === ownedModeKey);
  if (mission.freshness !== "fresh" || !mission.required_modes_registered || !ownedMode?.registered || ownedMode.freshness !== "fresh" || ownedMode.mode_id == null) return "Required mission modes are not freshly registered.";
  const control = state.domains.control;
  const permissions = control?.latest?.command_permissions;
  const reasons = isRecord(permissions) ? permissions["mission.activate"] : undefined;
  if (control?.freshness !== "fresh" || !Array.isArray(reasons)) return "Mission activation permissions are unavailable.";
  const rejection = reasons.find((reason) => typeof reason === "string" && reason.length > 0);
  if (typeof rejection === "string") return rejection;
  // Inspection retains its operator preparation/geometry checks. Other catalog
  // roots, and every root of a profile without overviews, use their live
  // onboard activation and overview rejections.
  if (ownedModeKey !== "inspection_demo" || profileSurfaceUnavailableReason(state, "overviews")) {
    // Where a mission mode may arm the aircraft itself (opti_track), the
    // runtime's activation permissions and preflight decide the start.
    if (profileCapabilities(state)?.disarmed_mission_activation === true) {
      const failedPreflight = failedHardPreflight(mission);
      return failedPreflight.length ? failedPreflight.map((item) => `${item.label}: ${item.detail ?? "not ready"}`).join("; ") : undefined;
    }
    if (state.domains.vehicle?.armed !== true || state.domains.vehicle?.in_air !== true) return "Aircraft must be armed and airborne; position it with RC or QGroundControl.";
    return undefined;
  }
  if (!state.domains.powerline?.stored_overview_valid) return "A valid stored powerline overview is required.";
  if (!state.domains.powerline?.pylon_overview?.valid) return "Two valid pylon endpoints are required.";
  if (!mission.inspection_start_eligibility?.eligible) return mission.inspection_start_eligibility?.failure_reasons?.join("; ") || "Aircraft is not in an eligible inspection start region.";
  if (state.domains.vehicle?.armed !== true || state.domains.vehicle?.in_air !== true) return "Aircraft must be armed and airborne; position it with RC or QGroundControl.";
  const failedPreflight = failedHardPreflight(mission);
  if (failedPreflight.length) return failedPreflight.map((item) => `${item.label}: ${item.detail ?? "not ready"}`).join("; ");
  return undefined;
}

function overviewDetail(source: string | undefined, capturedAt: string | null | undefined): string | undefined {
  const age = overviewAgeSeconds(capturedAt);
  if (age == null) return source;
  return `${source ?? "unknown source"}; captured ${formatOverviewAge(age)} ago`;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function failedHardPreflight(mission: RuntimeStoreState["domains"]["mission"]) {
  return failedHardPreflightItems(mission?.preflight?.items);
}

function failedHardPreflightItems(items?: InspectionPreflightItem[]) {
  return (items ?? []).filter((item) => item.hard_gate && !item.passed);
}

function preparationEvidence(state: RuntimeStoreState, approvedAt: string | null) {
  const powerline = state.domains.powerline;
  return {
    systemActive: state.domains.system?.active,
    systemDegradedReason: state.domains.system?.degraded_reason,
    approvedAt,
    storedOverviewValid: powerline?.stored_overview_valid,
    storedOverviewSource: powerline?.stored_overview_source,
    storedOverviewCapturedAt: powerline?.stored_overview_capture?.captured_at ?? null,
    pylonKnown: Boolean(powerline?.pylon_overview),
    pylonValid: powerline?.pylon_overview?.valid,
    pylonIds: powerline?.pylon_overview?.pylon_ids ?? [],
    eligibility: state.domains.mission?.inspection_start_eligibility,
    preflight: state.domains.mission?.preflight,
  };
}

type PreparationEvidence = ReturnType<typeof preparationEvidence>;

function loadPreparationSnapshot(): PreparationEvidence | null {
  try { return JSON.parse(sessionStorage.getItem(PREPARATION_SNAPSHOT_KEY) ?? "null") as PreparationEvidence | null; } catch { return null; }
}

function metric(value?: number | null) { return typeof value === "number" ? `${value.toFixed(2)} m` : "unknown"; }
function unit(value: number | null | undefined, suffix: string) { return typeof value === "number" ? `${value.toFixed(1)} ${suffix}` : "unknown"; }
function percent(value: number | null | undefined) { return typeof value === "number" ? `${Math.round(value * 100)}%` : "unknown"; }
function formatTime(value: string) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? value : date.toLocaleString(); }
type SystemStartStage = { stage: string; status: string; detail: string };
function readSystemStartStages(response: CommandResponse): SystemStartStage[] {
  const daemon = response.result?.daemon;
  if (!daemon || typeof daemon !== "object") return [];
  const stages = (daemon as { stages?: unknown }).stages;
  if (!Array.isArray(stages)) return [];
  return stages.filter((stage): stage is SystemStartStage => Boolean(stage) && typeof stage === "object" && typeof (stage as SystemStartStage).stage === "string" && typeof (stage as SystemStartStage).status === "string" && typeof (stage as SystemStartStage).detail === "string");
}
function systemProfile(state: RuntimeStoreState): string {
  return runtimeProfile(state) ?? "real";
}
function missionCatalogProfile(activeProfile: string | null | undefined, fallbackProfile: string): string {
  return typeof activeProfile === "string" && activeProfile ? activeProfile : fallbackProfile;
}
function missionCatalogMutationDisabledReason(state: RuntimeStoreState, profile: string, catalogSelecting: boolean): string | undefined {
  if (state.connection.commands_disabled_reason) return state.connection.commands_disabled_reason;
  if (catalogSelecting) return "A mission catalog command is already in progress.";
  const mission = state.domains.mission;
  if (mission?.freshness !== "fresh") return "Mission status is stale or unavailable.";
  if (mission.latest?.mission_active === true || mission.mission_state === "active" || mission.modes?.some((mode) => mode.active || mode.tree_running)) return "A mission is active.";
  const operation = state.domains.operation;
  if (operation?.freshness !== "fresh") return "Custom-operation status is stale or unavailable.";
  if (operation.latest?.operation_active === true || Boolean(operation.active_operation_id)) return "A custom operation is active.";
  // The mission executor refuses a selection on every profile while PX4
  // reports the vehicle armed or in the air.
  const reported = state.domains.vehicle;
  if (reported?.freshness === "fresh" && reported.armed === true) return "Vehicle is armed: a mission is never selected under an armed aircraft.";
  if (reported?.freshness === "fresh" && reported.in_air === true) return "Vehicle is in the air: a mission is never selected under a flying aircraft.";
  if (profile.toLowerCase() === "sim") return undefined;
  const vehicle = state.domains.vehicle;
  if (vehicle?.freshness !== "fresh") return "PX4 vehicle state is stale or unavailable.";
  if (vehicle?.source_availability !== "available") return "PX4 vehicle state is degraded or unavailable.";
  if (vehicle.armed !== false) return "Vehicle is not confirmed disarmed.";
  if (vehicle.in_air !== false) return "Vehicle is not confirmed landed.";
  const navState = (vehicle.nav_state ?? "").toLowerCase();
  if (!new Set(["manual", "position", "hold"]).has(navState)) return `PX4 navigation state is not maintenance-safe: ${navState || "unknown"}.`;
  return undefined;
}
function selectionSourceLabel(source: string | undefined, persisted: boolean | null | undefined): string {
  const label = {
    default: "profile default (nothing stored on the aircraft)",
    selected: "operator selection, stored on the aircraft",
    restored: "restored on the aircraft after a restart",
    fallback: "profile default: the stored selection was not restored",
  }[source ?? ""] ?? "unknown";
  return persisted === false ? `${label}; NOT stored: lost at the next restart` : label;
}
function readMissionCatalog(result: Record<string, unknown> | null | undefined, fallbackProfile: string): { profile: string; entries: MissionCatalogEntry[] } {
  const catalog = result?.catalog;
  if (!isRecord(catalog) || catalog.schema !== MISSION_CATALOG_SCHEMA || !Array.isArray(catalog.entries)) {
    throw new Error("Runtime returned an unsupported mission catalog.");
  }
  const profile = typeof catalog.active_profile === "string" && catalog.active_profile ? catalog.active_profile : fallbackProfile;
  const seenIds = new Set<string>();
  const entries = catalog.entries.flatMap((value): MissionCatalogEntry[] => {
    if (!isRecord(value) || value.available !== true || typeof value.id !== "string" || !isLogicalCatalogId(value.id)) return [];
    const profiles = stringValues(value.profiles);
    if (!profiles.includes(profile) || seenIds.has(value.id)) return [];
    seenIds.add(value.id);
    return [{
      id: value.id,
      classification: typeof value.classification === "string" ? value.classification : "unknown",
      experimentalWarning: typeof value.experimental_warning === "string" && value.experimental_warning ? value.experimental_warning : null,
    }];
  });
  return { profile, entries };
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function stringValues(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
function isLogicalCatalogId(value: string): boolean {
  return Boolean(value) && !/[\\/~$]/.test(value);
}
function commandResponseMessage(response: CommandResponse): string {
  return response.message ?? response.rejection?.message ?? response.command_id;
}
function commandResponseToResult(response: CommandResponse): CommandResult { return { id: response.request_id, severity: response.accepted ? "success" : "danger", title: response.accepted ? "Command accepted" : "Command rejected", message: response.message ?? response.rejection?.message ?? response.command_id }; }
function errorToResult(commandId: string, error: unknown): CommandResult { return { id: `${commandId}-${Date.now()}`, severity: "danger", title: "Command failed", message: error instanceof Error ? error.message : String(error) }; }
