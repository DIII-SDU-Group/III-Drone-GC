import type { FlightDataDomainState, FlightDataPx4Log, FlightSummary } from "../generated/contracts";
import { formatBytes } from "./bytes";

export function formatSeconds(seconds: number | null | undefined, unavailable = "unknown"): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return unavailable;
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours} h ${String(minutes).padStart(2, "0")} min` : `${minutes} min ${remainder} s`;
}

export function secondsBetween(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const from = Date.parse(start);
  const to = Date.parse(end);
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return Math.max(0, (to - from) / 1000);
}

// "14:02:10Z" of an ISO UTC time; the date too when asked.
export function utcTime(value?: string | null, withDate = false): string {
  if (!value) return "unknown";
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(value);
  if (!match) return value;
  return withDate ? `${match[1]} ${match[2]}Z` : `${match[2]}Z`;
}

export function percent(progress?: number | null): string {
  if (progress == null || !Number.isFinite(progress)) return "unknown";
  return `${Math.round(progress * 100)} %`;
}

// "2026-12-02_14-03-01Z.ulg, 40 % of 15.3 MiB, about 42 s left"
export function px4LogDownloadDetail(log: FlightDataPx4Log | null | undefined): string {
  if (!log) return "";
  const parts: string[] = [];
  if (log.file) parts.push(log.file);
  if (log.progress != null) {
    parts.push(log.size_bytes != null ? `${percent(log.progress)} of ${formatBytes(log.size_bytes)}` : percent(log.progress));
  }
  if (log.eta_seconds != null) parts.push(`about ${formatSeconds(log.eta_seconds)} left`);
  return parts.join(", ");
}

// While a PX4 log downloads (`iii flight-data pull`), III's arming authority
// has PX4 deny arming and restart, shutdown, deploys, a mission start and a
// PX4 parameter baseline are refused.
export function px4LogBlocking(flightData: FlightDataDomainState | undefined): boolean {
  return flightData?.px4_log?.blocking === true;
}

// A flight's PX4 log state: on_px4 | downloading | pulled | missing; older
// daemons wrote pending (on PX4) and staged (pulled).
export function px4LogStateLabel(state?: string | null): string {
  switch (state ?? "on_px4") {
    case "on_px4":
    case "pending":
      return "on PX4";
    case "pulled":
    case "staged":
      return "pulled";
    case "downloading":
      return "downloading";
    case "missing":
      return "missing";
    default:
      return (state ?? "").replaceAll("_", " ");
  }
}

export function flightLength(flight: FlightSummary, now: number): number | null {
  if (flight.ended_at) return secondsBetween(flight.started_at, flight.ended_at);
  if (flight.open && flight.started_at) {
    const started = Date.parse(flight.started_at);
    return Number.isNaN(started) || Number.isNaN(now) ? null : Math.max(0, (now - started) / 1000);
  }
  return null;
}

export function flightPx4LogsLabel(flight: FlightSummary): string {
  const logs = flight.px4_logs ?? [];
  if (logs.length === 0) return "none";
  const count = (label: string) => logs.filter((log) => px4LogStateLabel(log.state) === label).length;
  const pulled = count("pulled");
  const downloading = count("downloading");
  const onPx4 = count("on PX4");
  const missing = count("missing");
  const parts = [`${pulled}/${logs.length} pulled`];
  if (downloading) parts.push("downloading");
  if (onPx4) parts.push(`${onPx4} on PX4`);
  if (missing) parts.push(`${missing} missing`);
  return parts.join(", ");
}

// The operator's cut of the open flight (`iii flight-data cut`).
export const FLIGHT_CUT_COMMAND = "flight_data.cut";

// Why the open flight cannot be cut now (null: it can).
export function cutFlightDisabledReason(
  flightData: FlightDataDomainState | undefined,
  canDispatch: boolean,
): string | null {
  const flight = flightData?.flight;
  if (!canDispatch) return "Commands are unavailable.";
  if (!flight) return "No open flight.";
  if (flight.armed) return "The aircraft is armed: disarm first.";
  if (flight.in_air) return "The aircraft is in the air.";
  if (flight.mission_active) return "A mission is active.";
  if (flight.custom_operation_active) return "A custom operation is active.";
  return null;
}

export function cutHoldLabel(value?: string | null): string {
  if (value === "mission") return "held open by the active mission";
  if (value === "gripper_on_cable") return "held open: gripper closed on the cable";
  return "none";
}

export function flightDataStatusSummary(flightData: FlightDataDomainState | undefined): string {
  if (!flightData) return "unknown";
  if (flightData.source_availability === "unavailable") return "status unavailable";
  const log = flightData.px4_log;
  if (log?.blocking) {
    const parts = ["PX4 log downloading", percent(log.progress)];
    if (log.eta_seconds != null) parts.push(`${formatSeconds(log.eta_seconds)} left`);
    return parts.join(" / ");
  }
  const free = `${formatBytes(flightData.storage?.free_bytes, "space unknown")} free`;
  if (flightData.storage?.recording_blocked) return `not recording / storage full / ${free}`;
  const short = flightData.storage?.warning ? " / storage short" : "";
  const recording = flightData.recording;
  if (recording?.error) return `error: ${recording.error}`;
  if (!recording?.active) return `not recording / ${free}${short}`;
  return ["REC", formatBytes(recording.size_bytes, "size unknown"), free].join(" / ") + short;
}

export function storageWarning(flightData: FlightDataDomainState | undefined): boolean {
  return Boolean(flightData?.storage?.warning);
}
