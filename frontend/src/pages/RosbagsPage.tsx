import { formatBytes } from "../format/bytes";
import type { Px4LogStaging, RosbagRecording } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";

// Flight data on the runtime host, under flight-data/<profile>/. The flight
// recorder records every flight by itself, one recording per segment (manual,
// custom-operation or the mission catalog id), and the runtime stages PX4's
// log after every disarm. Nothing is started or stopped from here;
// `iii rosbag pull` and `iii px4 log pull` copy the data off the aircraft.
export function RosbagsPage({ state }: { state: RuntimeStoreState }) {
  const rosbag = state.domains.rosbag;
  const recording = rosbag?.recording === true;
  const groups = groupRecordings(rosbag?.recordings ?? []);
  const px4Logs = rosbag?.px4_logs ?? null;

  return (
    <div className="workflow-page rosbags-page">
      <section className="workflow-section">
        <h3>Flight Recorder</h3>
        <p className="control-hint">Every flight is recorded automatically; a new recording starts at every segment change.</p>
        <dl className="status-list">
          <div>
            <dt>Recorder</dt>
            <dd>{recording ? "Recording" : "Idle"}</dd>
          </div>
          <div>
            <dt>Segment</dt>
            <dd>{rosbag?.segment ?? "none"}</dd>
          </div>
          <div>
            <dt>Recording ID</dt>
            <dd>{rosbag?.recording_id ?? "none"}</dd>
          </div>
          <div>
            <dt>Started at</dt>
            <dd>{rosbag?.started_at ?? "not recording"}</dd>
          </div>
          <div>
            <dt>Duration</dt>
            <dd>{recording ? formatDuration(rosbag?.duration_seconds) : "not recording"}</dd>
          </div>
          <div>
            <dt>Reason</dt>
            <dd>{rosbag?.start_reason ? reasonLabel(rosbag.start_reason) : "none"}</dd>
          </div>
          <div>
            <dt>Flight ID</dt>
            <dd>{rosbag?.flight_id ?? "none"}</dd>
          </div>
          <div>
            <dt>Airborne</dt>
            <dd>{yesNo(rosbag?.airborne)}</dd>
          </div>
          <div>
            <dt>Mission</dt>
            <dd>{rosbag?.mission_active ? `active${rosbag.mission_id ? ` (${rosbag.mission_id})` : ""}` : yesNo(rosbag?.mission_active)}</dd>
          </div>
          <div>
            <dt>Custom operation</dt>
            <dd>{rosbag?.custom_operation_active ? "active" : yesNo(rosbag?.custom_operation_active)}</dd>
          </div>
          <div>
            <dt>Topics</dt>
            <dd>{rosbag?.topic_count ?? "unknown"}</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd>{formatBytes(rosbag?.size_bytes)}</dd>
          </div>
          <div>
            <dt>Free space</dt>
            <dd>{formatBytes(rosbag?.free_space_bytes)}</dd>
          </div>
        </dl>
        {rosbag?.recording_error ? <p className="control-reason" role="alert">{rosbag.recording_error}</p> : null}
        <p className="control-hint">Source: {rosbag?.source_label ?? "unknown"} / {rosbag?.freshness ?? "unknown"}</p>
      </section>

      <section className="workflow-section">
        <h3>PX4 Logs</h3>
        <p className="control-hint">
          While the aircraft is disarmed and III is stopped (on the aircraft profiles III stops by itself after a flight), the runtime stages PX4&apos;s logs on the aircraft, newest first, every closed log not staged yet. Arming or starting III cancels a download. Each goes to its profile&apos;s folder by evidence (this runtime&apos;s session, else its flight recordings, else <code>unknown</code>). Copy logs to this computer with <code>iii px4 log pull</code>.
        </p>
        {px4Logs ? (
          <dl className="status-list">
            <div>
              <dt>Staging</dt>
              <dd>{stagingLabel(px4Logs)}</dd>
            </div>
            <div>
              <dt>Backlog</dt>
              <dd>{backlogLabel(px4Logs)}</dd>
            </div>
            <div>
              <dt>Detail</dt>
              <dd>{px4Logs.detail ?? "none"}</dd>
            </div>
            <div>
              <dt>Last staged</dt>
              <dd>{px4Logs.last_staged_file ? `${fileName(px4Logs.last_staged_file)} (${formatBytes(px4Logs.last_staged_size_bytes)})` : "none yet"}</dd>
            </div>
            <div>
              <dt>Staged at</dt>
              <dd>{px4Logs.last_staged_at ?? "never"}</dd>
            </div>
            <div>
              <dt>Log folder</dt>
              <dd>{px4Logs.directory ? <code>{px4Logs.directory}</code> : "none"}</dd>
            </div>
          </dl>
        ) : (
          <p className="control-hint">This runtime does not stage PX4 logs.</p>
        )}
        {px4Logs?.last_error ? (
          <p className="control-reason" role="alert">
            {px4Logs.last_error}
            {px4Logs.last_error_at ? ` (${px4Logs.last_error_at})` : ""}
          </p>
        ) : null}
      </section>

      <section className="workflow-section">
        <h3>Recordings</h3>
        <p className="control-hint">
          Stored under <code>{rosbag?.storage_root ?? "unknown"}</code>. Copy them off the aircraft with <code>iii rosbag pull</code>.
        </p>
        {groups.length === 0 ? <p className="control-hint">No recordings yet.</p> : null}
        {groups.map((day) => (
          <section className="recording-day" key={day.date} aria-label={`Recordings ${day.date}`}>
            <h4>{day.date}</h4>
            {day.segments.map((segment) => (
              <div className="recording-segment" key={segment.segment}>
                <h5>{segment.segment}</h5>
                <div className="recording-list">
                  {segment.recordings.map((row) => (
                    <article className="recording-row" key={row.recording_id}>
                      <div>
                        <strong>{timeSpan(row)}</strong>
                        <p>{row.recording_id}</p>
                        <p>{reasonSpan(row)}</p>
                      </div>
                      <span className={`recording-state recording-state--${row.state ?? "incomplete"}`}>{stateLabel(row.state)}</span>
                      <span>{formatBytes(row.size_bytes)}</span>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
      </section>
    </div>
  );
}

type SegmentGroup = { segment: string; latest: string; recordings: RosbagRecording[] };
type DayGroup = { date: string; segments: SegmentGroup[] };

// Grouped by date, then segment; newest first throughout.
function groupRecordings(recordings: RosbagRecording[]): DayGroup[] {
  const days = new Map<string, Map<string, RosbagRecording[]>>();
  for (const row of recordings) {
    const segments = days.get(row.date) ?? new Map<string, RosbagRecording[]>();
    segments.set(row.segment, [...(segments.get(row.segment) ?? []), row]);
    days.set(row.date, segments);
  }
  return [...days.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([date, segments]) => ({
      date,
      segments: [...segments.entries()]
        .map(([segment, rows]) => {
          const sorted = [...rows].sort((left, right) => newestFirst(left, right));
          return { segment, latest: startKey(sorted[0]), recordings: sorted };
        })
        .sort((left, right) => right.latest.localeCompare(left.latest)),
    }));
}

function startKey(row: RosbagRecording | undefined): string {
  if (!row) return "";
  return row.started_at ?? row.recording_id.split("/").at(-1) ?? "";
}

function newestFirst(left: RosbagRecording, right: RosbagRecording): number {
  return startKey(right).localeCompare(startKey(left));
}

function timeOf(value?: string | null): string | null {
  if (!value) return null;
  const match = /T(\d{2}:\d{2}:\d{2})/.exec(value);
  return match ? `${match[1]}Z` : value;
}

function timeSpan(row: RosbagRecording): string {
  const start = timeOf(row.started_at) ?? "unknown start";
  if (row.state === "recording") return `${start} – now`;
  const end = timeOf(row.ended_at);
  return end ? `${start} – ${end}` : start;
}

function reasonSpan(row: RosbagRecording): string {
  const start = row.start_reason ? reasonLabel(row.start_reason) : "unknown";
  if (row.state === "recording") return `started: ${start}`;
  return `started: ${start}; ended: ${row.end_reason ? reasonLabel(row.end_reason) : "unknown"}`;
}

function stagingLabel(staging: Px4LogStaging): string {
  switch (staging.state) {
    case "disabled":
      return "Off for this profile";
    case "waiting_for_disarm":
      return "Waiting for the aircraft to disarm";
    case "waiting_for_iii_stop":
      return "Waiting for III to stop";
    case "waiting_for_log_close":
      return "Waiting before the next download";
    case "draining":
      return "Waiting for PX4 to finish sending a cancelled log";
    case "downloading": {
      const percent = Math.round((staging.progress ?? 0) * 100);
      const profile = staging.current_profile ? ` into ${staging.current_profile}` : "";
      return `Downloading ${staging.current_file ?? "log"}${profile}: ${percent}% of ${formatBytes(staging.current_size_bytes)}`;
    }
    default:
      return "Idle";
  }
}

function backlogLabel(staging: Px4LogStaging): string {
  const staged = `${staging.staged_count ?? 0} staged since the runtime started`;
  if (staging.pending_count === undefined || staging.pending_count === null) return `not listed yet; ${staged}`;
  return `${staging.pending_count} waiting; ${staged}`;
}

function fileName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

function stateLabel(state?: RosbagRecording["state"]): string {
  if (state === "recording") return "Recording";
  if (state === "finished") return "Finished";
  return "Incomplete";
}

function reasonLabel(reason: string): string {
  return reason.replace(/_/g, " ");
}

function yesNo(value?: boolean | null): string {
  if (value === true) return "yes";
  if (value === false) return "no";
  return "unknown";
}

function formatDuration(seconds?: number | null): string {
  if (seconds === undefined || seconds === null) return "unknown";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}
