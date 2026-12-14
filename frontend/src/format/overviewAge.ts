import type { OverviewCapture, PowerlineDomainState } from "../generated/contracts";

// The runtime sends its threshold; this is the contract default (12 h).
export const DEFAULT_OVERVIEW_CAPTURE_MAX_AGE_S = 12 * 3600;

export const RECAPTURE_HINT =
  "Captured in an earlier base session? Recapture the power-line overview and both pylons after any RTK base move or re-survey, and at the start of every session.";

export function overviewAgeSeconds(capturedAt: string | null | undefined, nowMs = Date.now()): number | null {
  if (!capturedAt) return null;
  const captured = Date.parse(capturedAt);
  if (!Number.isFinite(captured)) return null;
  return Math.max(0, (nowMs - captured) / 1000);
}

export function formatOverviewAge(seconds: number | null): string {
  if (seconds == null) return "unknown age";
  if (seconds < 90) return `${Math.round(seconds)} s`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`;
  if (seconds < 48 * 3600) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} d`;
}

function metres(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(2)} m` : "?";
}

/** "2026-12-04 10:00:00 UTC (2.5 h ago); real; RTK fixed, eph 0.01 m; flight <id>" */
export function describeOverviewCapture(capture: OverviewCapture | null | undefined, nowMs = Date.now()): string {
  if (!capture?.captured_at) return "no capture record";
  const when = new Date(capture.captured_at).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
  const parts = [`${when} (${formatOverviewAge(overviewAgeSeconds(capture.captured_at, nowMs))} ago)`];
  if (capture.profile) parts.push(capture.profile);
  parts.push(`${capture.gnss_fix ?? "unknown fix"}, eph ${metres(capture.gnss_eph_m)}, epv ${metres(capture.gnss_epv_m)}`);
  if (capture.flight_id) parts.push(`flight ${capture.flight_id}`);
  return parts.join("; ");
}

export type StaleOverview = { label: string; ageS: number };

/** Stored overviews older than the runtime's threshold (powerline, then each pylon endpoint). */
export function staleOverviews(powerline: PowerlineDomainState | null | undefined, nowMs = Date.now()): StaleOverview[] {
  if (!powerline) return [];
  const limit = powerline.overview_capture_max_age_s ?? DEFAULT_OVERVIEW_CAPTURE_MAX_AGE_S;
  const stale: StaleOverview[] = [];
  const powerlineAge = overviewAgeSeconds(powerline.stored_overview_capture?.captured_at, nowMs);
  if (powerlineAge != null && powerlineAge > limit) stale.push({ label: "Power-line overview", ageS: powerlineAge });
  const pylons = powerline.pylon_overview;
  (pylons?.captures ?? []).forEach((capture, index) => {
    const age = overviewAgeSeconds(capture.captured_at, nowMs);
    const id = pylons?.pylon_ids?.[index] ?? index + 1;
    if (age != null && age > limit) stale.push({ label: `Pylon endpoint ${id}`, ageS: age });
  });
  return stale;
}

export function staleOverviewWarning(stale: StaleOverview[], limitS = DEFAULT_OVERVIEW_CAPTURE_MAX_AGE_S): string | undefined {
  if (!stale.length) return undefined;
  const list = stale.map((item) => `${item.label} captured ${formatOverviewAge(item.ageS)} ago`).join(", ");
  return `${list} (older than ${formatOverviewAge(limitS)}). ${RECAPTURE_HINT}`;
}

/** Identity of the stored captures: a confirmation applies to these captures only. */
export function overviewCaptureKey(powerline: PowerlineDomainState | null | undefined): string {
  return JSON.stringify([
    powerline?.stored_overview_capture?.captured_at ?? null,
    (powerline?.pylon_overview?.captures ?? []).map((capture) => capture.captured_at ?? null),
  ]);
}
