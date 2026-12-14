import { useEffect, useState } from "react";

import type { RuntimeCommandDispatcher } from "../api/commands";
import type { FlightDataClient } from "../api/flightData";
import { DisabledControl, ToastRegion, type CommandResult, type ToastMessage } from "../components";
import { formatBytes } from "../format/bytes";
import {
  cutFlightDisabledReason,
  cutHoldLabel,
  FLIGHT_CUT_COMMAND,
  flightLength,
  flightPx4LogsLabel,
  formatSeconds,
  percent,
  px4LogDownloadDetail,
  px4LogStateLabel,
  utcTime,
} from "../format/flightData";
import type { CommandResponse, FlightDataDomainState, FlightSegment, FlightSummary, FlightTimeline } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";

// Flight data belongs to the system daemon on the runtime host: it opens and
// closes flights, records each one and, at each cut, lists PX4's logs. This
// page shows its status and the flights; nothing is started, stopped or
// downloaded from here, except "Cut flight" (`flight_data.cut`, as
// `iii flight-data cut`): the open flight is closed cleanly before a battery
// swap or switching the aircraft off, refused while armed. `iii flight-data
// pull` downloads the flights' PX4 logs and copies the flights off the aircraft.

export function FlightDataPage({
  state,
  flightDataClient,
  dispatchCommand,
}: {
  state: RuntimeStoreState;
  flightDataClient?: FlightDataClient;
  dispatchCommand?: RuntimeCommandDispatcher;
}) {
  const flightData = state.domains.flight_data;
  const flights = [...(flightData?.flights ?? [])].sort((left, right) => right.id.localeCompare(left.id));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = flights.find((flight) => flight.id === selectedId) ?? null;
  // "Now" for the open flight is the runtime's last state time, so a render
  // stays a pure function of the state.
  const now = Date.parse(state.generated_at ?? "");

  return (
    <div className="workflow-page flight-data-page">
      <Px4LogDownloadBanner flightData={flightData} />
      <StorageWarningBanner flightData={flightData} />
      {flightData?.source_availability === "unavailable" ? (
        <p className="control-reason" role="alert">
          Flight data status unavailable: {flightData.error_reason ?? flightData.degraded_reason ?? "the system daemon does not answer"}
        </p>
      ) : null}

      <section className="workflow-section">
        <h3>PX4 Logs</h3>
        <p className="control-hint">
          At each cut the system daemon lists PX4&apos;s logs and notes each flight&apos;s logs as on PX4; they stay on PX4&apos;s SD card until pulled. Download them with <code>iii flight-data pull --latest</code> (the newest flown flight) or <code>iii flight-data pull --all</code> (every flight); the GUI does not start downloads. While a download runs, III&apos;s arming authority has PX4 deny arming (RC and QGroundControl too).
        </p>
        <Px4LogStatus flightData={flightData} />
      </section>

      <section className="workflow-section">
        <h3>Open Flight</h3>
        <OpenFlight flightData={flightData} />
        <CutFlight flightData={flightData} dispatchCommand={dispatchCommand} />
      </section>

      <section className="workflow-section">
        <h3>Recording</h3>
        <Recording flightData={flightData} />
      </section>

      <section className="workflow-section">
        <h3>Storage</h3>
        <dl className="status-list">
          <div>
            <dt>Used</dt>
            <dd>
              {formatBytes(flightData?.storage?.used_bytes)} of {formatBytes(flightData?.storage?.budget_bytes)}
            </dd>
          </div>
          <div>
            <dt>Free</dt>
            <dd>{formatBytes(flightData?.storage?.free_bytes)}</dd>
          </div>
          <div>
            <dt>Kept free</dt>
            <dd>{flightData?.storage?.keeps_unpulled === false ? "not enforced (nothing to pull here)" : formatBytes(flightData?.storage?.min_free_bytes)}</dd>
          </div>
          <div>
            <dt>Recording stops below</dt>
            <dd>{formatBytes(flightData?.storage?.hard_floor_bytes)} free</dd>
          </div>
          {flightData?.storage?.unpulled_kept_count ? (
            <div>
              <dt>Kept, not pulled</dt>
              <dd>
                {flightData.storage.unpulled_kept_count} flight{flightData.storage.unpulled_kept_count === 1 ? "" : "s"} ({formatBytes(flightData.storage.unpulled_kept_bytes)})
              </dd>
            </div>
          ) : null}
        </dl>
        <p className="control-hint">
          {flightData?.storage?.keeps_unpulled === false
            ? "The oldest whole flights are deleted beyond the budget; never for free space, never the open flight."
            : "The oldest pulled flights are deleted beyond the budget or below the free space kept; never a flight that was not pulled, never the open flight. Below the hard floor no bag records."}
        </p>
      </section>

      <section className="workflow-section">
        <h3>Flights</h3>
        <p className="control-hint">
          Stored under <code>{flightData?.root && flightData.profile ? `${flightData.root}/${flightData.profile}` : "flight-data/<profile>"}</code>. A flight without a takeoff is kept but not flown. Copy flights and their PX4 logs off the aircraft with <code>iii flight-data pull --latest</code> or <code>--all</code>.
        </p>
        <FlightsTable flights={flights} now={now} selectedId={selectedId} onSelect={setSelectedId} />
      </section>

      {selected ? (
        <FlightDetail key={selected.id} flight={selected} now={now} client={flightDataClient} onClose={() => setSelectedId(null)} />
      ) : null}
    </div>
  );
}

// Storage short: unpulled flights kept over the limits, or the recording
// stopped at the hard floor. Shown on every page.
export function StorageWarningBanner({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const storage = flightData?.storage;
  if (!storage?.warning) return null;
  const blocked = storage.recording_blocked === true;
  return (
    <section className="critical-warning storage-warning-banner" role="alert" aria-label="Flight data storage warning">
      <div>
        <strong>{blocked ? "Recording stopped: flight data storage full" : "Flight data storage is short"}</strong>
        <p>{storage.warning}.</p>
      </div>
    </section>
  );
}

export function Px4LogDownloadBanner({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const log = flightData?.px4_log;
  if (!log?.blocking) return null;
  const detail = px4LogDownloadDetail(log);
  const request = log.request;
  return (
    <section className="critical-warning px4-log-banner" role="alert" aria-label="PX4 log download in progress">
      <div>
        <strong>PX4 log download in progress: arming is refused</strong>
        <p>
          {detail || "a PX4 log"}
          {request?.state === "running" && request.total ? ` (log ${Math.min(request.done ?? 0, request.total) + 1} of ${request.total})` : ""}. III&apos;s arming authority has PX4 deny arming until it ends (QGroundControl may only show a generic arming check failure). Restart, shutdown, deploys, a mission start and a PX4 parameter baseline are refused meanwhile.
        </p>
        {log.progress != null ? <progress max={1} value={log.progress} aria-label="PX4 log download progress" /> : null}
      </div>
    </section>
  );
}

function Px4LogStatus({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const log = flightData?.px4_log;
  const link = flightData?.px4_link;
  if (!log) return <p className="control-hint">No PX4 log status yet.</p>;
  const downloading = log.state === "downloading" || log.state === "draining" || log.file != null;
  const request = log.request;
  const sdCard = log.sd_card;
  return (
    <>
      {log.warning ? (
        <div className="px4-log-warning" role="alert" aria-label="PX4 log rotation warning">
          <strong>PX4 logs at risk</strong>
          <p>{log.warning}</p>
          {log.at_risk?.length ? (
            <ul>
              {log.at_risk.map((item, index) => (
                <li key={`${String(item.file ?? index)}`}>{atRiskLabel(item)}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <dl className="status-list">
        <div>
          <dt>State</dt>
          <dd>{`${(log.state ?? "unknown").replaceAll("_", " ")}${log.blocking ? " (arming refused)" : ""}`}</dd>
        </div>
        <div>
          <dt>On PX4</dt>
          <dd>{log.pending_count != null ? `${log.pending_count} log${log.pending_count === 1 ? "" : "s"} (${formatBytes(log.pending_bytes)})` : "unknown"}</dd>
        </div>
        <div>
          <dt>Missing</dt>
          <dd>{log.missing_count ?? "unknown"}</dd>
        </div>
        <div>
          <dt>Outside every flight</dt>
          <dd>{log.unattributed_count ?? "unknown"}</dd>
        </div>
        <div>
          <dt>Downloading</dt>
          <dd>{downloading && log.file ? `${log.file}${log.flight_id ? ` into ${log.flight_id}` : ""}` : "none"}</dd>
        </div>
        <div>
          <dt>Progress</dt>
          <dd>{downloading ? `${percent(log.progress)} of ${formatBytes(log.size_bytes)}` : "not downloading"}</dd>
        </div>
        <div>
          <dt>Time left</dt>
          <dd>{downloading ? formatSeconds(log.eta_seconds) : "none"}</dd>
        </div>
        <div>
          <dt>Pull request</dt>
          <dd>{request ? `${request.state ?? "unknown"}: ${request.done ?? 0}/${request.total ?? "?"} logs` : "none"}</dd>
        </div>
        <div>
          <dt>PX4 SD card</dt>
          <dd>{sdCardLabel(sdCard)}</dd>
        </div>
        <div>
          <dt>Arming check</dt>
          <dd>{armingLockLabel(log.arming_lock)}</dd>
        </div>
        <div>
          <dt>Last listed</dt>
          <dd>{log.last_listed_at ? utcTime(log.last_listed_at, true) : "not yet"}</dd>
        </div>
        <div>
          <dt>Last pulled</dt>
          <dd>{lastPulledLabel(log.last_pulled)}</dd>
        </div>
        <div>
          <dt>PX4 link</dt>
          <dd>{link ? `${link.connected ? "connected" : "not connected"}${link.landed_state ? ` / ${link.landed_state}` : ""}` : "unknown"}</dd>
        </div>
      </dl>
      {log.detail ? <p className="control-hint">{log.detail}</p> : null}
      {request?.detail ? <p className="control-hint">Pull request: {request.detail}</p> : null}
      {request?.error ? <p className="control-reason" role="alert">Pull request failed: {request.error}</p> : null}
      {log.last_error ? <p className="control-reason" role="alert">Last PX4 log error: {log.last_error}</p> : null}
      {sdCard?.error ? <p className="control-reason">PX4 SD card: {sdCard.error}</p> : null}
      {link?.error ? <p className="control-reason">PX4 link: {link.error}</p> : null}
    </>
  );
}

type Px4Log = NonNullable<FlightDataDomainState["px4_log"]>;

function sdCardLabel(sdCard: Px4Log["sd_card"]): string {
  if (!sdCard || sdCard.free_bytes == null) return "unknown";
  const parts = [`${formatBytes(sdCard.free_bytes)} free${sdCard.total_bytes != null ? ` of ${formatBytes(sdCard.total_bytes)}` : ""}`];
  if (sdCard.log_count != null) parts.push(`${sdCard.log_count} logs listed`);
  return parts.join(", ");
}

function armingLockLabel(lock: Record<string, unknown> | null | undefined): string {
  if (!lock || typeof lock.engaged !== "boolean") return "unknown";
  if (!lock.engaged) return "allows arming";
  return lock.acknowledged === false ? "refusing arming (PX4 has not acknowledged it yet)" : "refusing arming";
}

function atRiskLabel(item: Record<string, unknown>): string {
  const file = typeof item.file === "string" ? item.file : "PX4 log";
  const flight = typeof item.flight_id === "string" ? ` of ${item.flight_id}` : "";
  const size = typeof item.size === "number" ? ` (${formatBytes(item.size)})` : "";
  return `${file}${flight}${size}`;
}

function lastPulledLabel(pulled: Record<string, unknown> | null | undefined): string {
  if (!pulled) return "none yet";
  const file = typeof pulled.file === "string" ? pulled.file : "PX4 log";
  const flight = typeof pulled.flight_id === "string" ? ` into ${pulled.flight_id}` : "";
  const size = typeof pulled.size_bytes === "number" ? pulled.size_bytes : typeof pulled.size === "number" ? pulled.size : null;
  const at = typeof pulled.at === "string" ? ` at ${utcTime(pulled.at, true)}` : "";
  return `${file}${flight}${size != null ? ` (${formatBytes(size)})` : ""}${at}`;
}

function CutFlight({
  flightData,
  dispatchCommand,
}: {
  flightData: FlightDataDomainState | undefined;
  dispatchCommand?: RuntimeCommandDispatcher;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const reason = (busy ? "Cutting the flight..." : cutFlightDisabledReason(flightData, Boolean(dispatchCommand))) ?? undefined;

  async function cut() {
    if (!dispatchCommand) return;
    setBusy(true);
    try {
      const response = await dispatchCommand(FLIGHT_CUT_COMMAND, note.trim() ? { note: note.trim() } : {});
      setToasts((current) => [...current, { ...cutResult(response), autoDismissMs: response.accepted ? 4000 : undefined }]);
      if (response.accepted) setNote("");
    } catch (error) {
      setToasts((current) => [
        ...current,
        { id: `${FLIGHT_CUT_COMMAND}-error`, severity: "danger", title: "Cut failed", message: error instanceof Error ? error.message : String(error) },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flight-cut">
      <p className="control-hint">
        Before a battery swap or switching the aircraft off: close the open flight cleanly (its bag finalized, PX4&apos;s logs listed, the operator&apos;s commands copied) and open the next. Refused while armed, in the air or during a mission.
      </p>
      <label>
        Note{" "}
        <input type="text" aria-label="Cut note" value={note} maxLength={200} placeholder="battery swap" onChange={(event) => setNote(event.target.value)} />
      </label>{" "}
      <DisabledControl reason={reason}>
        <button type="button" aria-label="Cut flight" disabled={Boolean(reason)} onClick={() => void cut()}>
          Cut flight
        </button>
      </DisabledControl>
      <ToastRegion toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  );
}

function cutResult(response: CommandResponse): CommandResult {
  const result = response.result as { closed?: string; opened?: string } | null | undefined;
  return {
    id: response.request_id,
    severity: response.accepted ? "success" : "danger",
    title: response.accepted ? "Flight cut" : "Cut refused",
    message: response.accepted
      ? `Flight ${result?.closed ?? ""} closed${result?.opened ? `; flight ${result.opened} is open` : ""}.`
      : (response.rejection?.message ?? response.message ?? response.command_id),
    timestamp: response.timestamp,
  };
}

function OpenFlight({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const flight = flightData?.flight;
  if (!flight) return <p className="control-hint">No open flight.</p>;
  return (
    <dl className="status-list">
      <div>
        <dt>Flight</dt>
        <dd><code>{flight.id}</code></dd>
      </div>
      <div>
        <dt>Since</dt>
        <dd>{utcTime(flight.started_at, true)}{flight.start_reason ? ` (${reasonLabel(flight.start_reason)})` : ""}</dd>
      </div>
      <div>
        <dt>Aircraft</dt>
        <dd>{`${yesNo(flight.armed, "armed", "disarmed")} / ${yesNo(flight.in_air, "in air", "on the ground")}`}</dd>
      </div>
      <div>
        <dt>Takeoffs</dt>
        <dd>{flight.takeoffs ?? 0} ({formatSeconds(flight.airborne_seconds ?? 0)} airborne)</dd>
      </div>
      <div>
        <dt>Mission</dt>
        <dd>{flight.mission_active ? `active${flight.mission_id ? ` (${flight.mission_id})` : ""}` : "none active"}</dd>
      </div>
      <div>
        <dt>Missions run</dt>
        <dd>{flight.missions?.length ? flight.missions.join(", ") : "none"}</dd>
      </div>
      <div>
        <dt>Custom operation</dt>
        <dd>{flight.custom_operation_active ? "active" : "none active"}</dd>
      </div>
      <div>
        <dt>Hold</dt>
        <dd>{cutHoldLabel(flight.cut_hold)}</dd>
      </div>
    </dl>
  );
}

function Recording({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const recording = flightData?.recording;
  if (!recording) return <p className="control-hint">No recording status yet.</p>;
  return (
    <>
      <dl className="status-list">
        <div>
          <dt>Recorder</dt>
          <dd>{recording.active ? "Recording" : "Not recording"}</dd>
        </div>
        <div>
          <dt>Recording since</dt>
          <dd>{recording.started_at ? utcTime(recording.started_at, true) : "not recording"}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{formatBytes(recording.size_bytes)}</dd>
        </div>
        <div>
          <dt>Topics</dt>
          <dd>{recording.topic_count ?? "unknown"}</dd>
        </div>
        <div>
          <dt>Bag</dt>
          <dd>{recording.bag_dir ? <code>{recording.bag_dir}</code> : "none"}</dd>
        </div>
      </dl>
      {recording.error ? <p className="control-reason" role="alert">Recording error: {recording.error}</p> : null}
    </>
  );
}

function FlightsTable({ flights, now, selectedId, onSelect }: { flights: FlightSummary[]; now: number; selectedId: string | null; onSelect: (id: string) => void }) {
  if (flights.length === 0) return <p className="control-hint">No flights yet.</p>;
  return (
    <div className="table-scroll">
      <table className="data-table flights-table">
        <thead>
          <tr>
            <th scope="col">Start</th>
            <th scope="col">Length</th>
            <th scope="col">Airborne</th>
            <th scope="col">Missions</th>
            <th scope="col">PX4 logs</th>
            <th scope="col">Size</th>
            <th scope="col"><span className="visually-hidden">Details</span></th>
          </tr>
        </thead>
        <tbody>
          {flights.map((flight) => (
            <tr
              key={flight.id}
              className={[
                "flight-row",
                flight.flown === false ? "flight-row--not-flown" : "",
                flight.id === selectedId ? "flight-row--selected" : "",
              ].join(" ").trim()}
              aria-label={`Flight ${flight.id}`}
            >
              <td>
                <strong>{utcTime(flight.started_at, true)}</strong>
                <FlightBadges flight={flight} />
              </td>
              <td>{flight.open ? `${formatSeconds(flightLength(flight, now))} so far` : formatSeconds(flightLength(flight, now))}</td>
              <td>{flight.takeoffs ? `${formatSeconds(flight.airborne_seconds ?? 0)} (${flight.takeoffs} takeoff${flight.takeoffs === 1 ? "" : "s"})` : "none"}</td>
              <td>{flight.missions?.length ? flight.missions.join(", ") : "none"}</td>
              <td>{flightPx4LogsLabel(flight)}</td>
              <td>{formatBytes(flight.size_bytes)}</td>
              <td>
                <button type="button" onClick={() => onSelect(flight.id)} aria-pressed={flight.id === selectedId}>
                  Details
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FlightBadges({ flight }: { flight: FlightSummary }) {
  const badges: Array<[string, string]> = [];
  if (flight.open) badges.push(["open", "open"]);
  if (flight.flown === false) badges.push(["not-flown", "not flown"]);
  if (flight.cut_off) badges.push(["cut-off", "cut off"]);
  if (badges.length === 0) return null;
  return (
    <span className="flight-badges">
      {badges.map(([kind, label]) => (
        <span key={kind} className={`flight-badge flight-badge--${kind}`}>{label}</span>
      ))}
    </span>
  );
}

function FlightDetail({ flight, now, client, onClose }: { flight: FlightSummary; now: number; client?: FlightDataClient; onClose: () => void }) {
  const [timeline, setTimeline] = useState<FlightTimeline | null>(null);
  const [error, setError] = useState<string | null>(client ? null : "The flight data client is unavailable.");

  useEffect(() => {
    if (!client) return;
    let active = true;
    client
      .timeline(flight.id)
      .then((value) => {
        if (active) setTimeline(value);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      active = false;
    };
  }, [client, flight.id]);

  const segments = timeline?.segments ?? [];
  return (
    <section className="workflow-section flight-detail" aria-label={`Flight ${flight.id} details`}>
      <div className="workflow-section__heading">
        <h3>Flight {flight.id}</h3>
        <button type="button" onClick={onClose}>Close</button>
      </div>
      <dl className="status-list">
        <div>
          <dt>Start</dt>
          <dd>{utcTime(flight.started_at, true)}{flight.start_reason ? ` (${reasonLabel(flight.start_reason)})` : ""}</dd>
        </div>
        <div>
          <dt>End</dt>
          <dd>{flight.ended_at ? `${utcTime(flight.ended_at, true)}${flight.end_reason ? ` (${reasonLabel(flight.end_reason)})` : ""}` : flight.open ? "open" : "cut off (no end recorded)"}</dd>
        </div>
        <div>
          <dt>Flown</dt>
          <dd>{flight.flown === false ? "no (no takeoff)" : flight.flown ? "yes" : "not decided yet"}</dd>
        </div>
        <div>
          <dt>Bag</dt>
          <dd>{formatBytes(flight.rosbag_size_bytes)}</dd>
        </div>
        <div>
          <dt>PX4 logs</dt>
          <dd>{flight.px4_logs?.length ? flight.px4_logs.map((log) => `${log.file} (${px4LogStateLabel(log.state)}, ${formatBytes(log.size)})`).join("; ") : "none"}</dd>
        </div>
      </dl>
      {error ? <p className="control-reason" role="alert">Timeline unavailable: {error}</p> : null}
      {!error && !timeline ? <p role="status">Loading the timeline...</p> : null}
      {timeline ? (
        <>
          <SegmentTimeline flight={flight} segments={segments} now={now} />
          {timeline.unreadable_lines ? <p className="control-hint">{timeline.unreadable_lines} timeline line(s) could not be read.</p> : null}
          <div className="table-scroll">
            <table className="data-table segment-table">
              <thead>
                <tr>
                  <th scope="col">Segment</th>
                  <th scope="col">Start</th>
                  <th scope="col">End</th>
                  <th scope="col">Length</th>
                </tr>
              </thead>
              <tbody>
                {segments.map((segment, index) => (
                  <tr key={`${segment.kind}-${segment.start ?? index}-${index}`} className={`segment-row segment-row--${segment.kind}`}>
                    <td>{segment.label}{segmentNote(segment)}</td>
                    <td>{utcTime(segment.start)}</td>
                    <td>{segment.end ? utcTime(segment.end) : "running"}</td>
                    <td>{formatSeconds(segment.duration_seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="flight-events">
            <summary>{timeline.events?.length ?? 0} timeline events</summary>
            <ol>
              {(timeline.events ?? []).map((event, index) => (
                <li key={`${event.t ?? ""}-${index}`}>
                  <code>{utcTime(event.t)}</code> {event.event.replaceAll("_", " ")}
                  {event.fields && Object.keys(event.fields).length ? ` ${JSON.stringify(event.fields)}` : ""}
                </li>
              ))}
            </ol>
          </details>
        </>
      ) : null}
    </section>
  );
}

function segmentNote(segment: FlightSegment): string {
  const details = segment.details ?? {};
  const notes: string[] = [];
  if (typeof details.result === "string") notes.push(details.result);
  if (details.running === true) notes.push("running");
  if (typeof details.ended_by === "string") notes.push(`ended by ${details.ended_by}`);
  return notes.length ? ` (${notes.join(", ")})` : "";
}

// The flight's segments on one time axis, from the flight's start to its end
// (or now while open); one lane per segment kind.
function SegmentTimeline({ flight, segments, now }: { flight: FlightSummary; segments: FlightSegment[]; now: number }) {
  const start = Date.parse(flight.started_at ?? segments[0]?.start ?? "");
  const endText = flight.ended_at ?? segments.reduce<string | null>((latest, segment) => {
    const end = segment.end ?? null;
    return end && (!latest || end > latest) ? end : latest;
  }, null);
  const end = flight.open || !endText ? now : Date.parse(endText);
  const span = end - start;
  if (!Number.isFinite(start) || !Number.isFinite(span) || span <= 0 || segments.length === 0) {
    return <p className="control-hint">No segments to draw.</p>;
  }
  const lanes: Array<FlightSegment["kind"]> = ["ground", "airborne", "mission", "custom_operation"];
  const laneLabels: Record<FlightSegment["kind"], string> = {
    ground: "Ground",
    airborne: "Airborne",
    mission: "Missions",
    custom_operation: "Custom operations",
  };
  return (
    <div className="segment-timeline" role="img" aria-label={`Segments of flight ${flight.id}`}>
      {lanes
        .filter((lane) => segments.some((segment) => segment.kind === lane))
        .map((lane) => (
          <div className="segment-lane" key={lane}>
            <span className="segment-lane__label">{laneLabels[lane]}</span>
            <div className="segment-lane__track">
              {segments
                .filter((segment) => segment.kind === lane)
                .map((segment, index) => {
                  const from = Math.max(0, (Date.parse(segment.start ?? "") - start) / span);
                  const to = Math.min(1, ((segment.end ? Date.parse(segment.end) : end) - start) / span);
                  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
                  return (
                    <span
                      key={`${lane}-${index}`}
                      className={`segment-bar segment-bar--${lane}${segment.end ? "" : " segment-bar--running"}`}
                      style={{ left: `${from * 100}%`, width: `${Math.max(0.5, (to - from) * 100)}%` }}
                      title={`${segment.label}: ${utcTime(segment.start)} – ${segment.end ? utcTime(segment.end) : "running"}`}
                    />
                  );
                })}
            </div>
          </div>
        ))}
      <div className="segment-axis">
        <span>{utcTime(new Date(start).toISOString())}</span>
        <span>{flight.open ? "now" : utcTime(new Date(end).toISOString())}</span>
      </div>
    </div>
  );
}

function reasonLabel(reason: string): string {
  return reason.replaceAll("_", " ");
}

function yesNo(value: boolean | null | undefined, yes: string, no: string): string {
  if (value === true) return yes;
  if (value === false) return no;
  return "unknown";
}
