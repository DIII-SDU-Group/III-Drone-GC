import type { FlightDataDomainState, FlightDataPx4Reboot } from "../generated/contracts";
import { formatSeconds } from "./flightData";

// A flight controller reboot (`iii px4 reboot`) drops PX4's link on purpose.
// The system daemon follows it: requested, link dropped, heartbeat back,
// parameters readable, then done or failed. While it runs and is not overdue
// (the Runtime API's timeout), the lost link is the reboot's, not a fault.

export type Px4RebootStageStatus = "done" | "current" | "pending" | "failed";

export type Px4RebootStage = {
  key: "requested" | "link_dropped" | "heartbeat" | "parameters" | "finished";
  label: string;
  status: Px4RebootStageStatus;
  // Seconds since the request, when the stage was reached.
  afterSeconds: number | null;
};

const ACTIVE_STATES = ["sending", "rebooting", "returning", "parameters"];

export function px4Reboot(flightData: FlightDataDomainState | undefined): FlightDataPx4Reboot | null {
  const reboot = flightData?.px4_reboot;
  if (!reboot || reboot.id == null) return null;
  return reboot;
}

export function px4RebootActive(flightData: FlightDataDomainState | undefined): boolean {
  return px4Reboot(flightData)?.active === true;
}

// The vehicle's lost link and stale state are the planned reboot's.
export function px4RebootPlanned(flightData: FlightDataDomainState | undefined): boolean {
  const reboot = px4Reboot(flightData);
  return reboot?.active === true && reboot.overdue !== true;
}

export function px4RebootStageLabel(reboot: FlightDataPx4Reboot | null | undefined): string {
  switch (reboot?.state) {
    case "sending":
      return "requested";
    case "rebooting":
      return "waiting for the link to drop";
    case "returning":
      return "waiting for PX4's heartbeat";
    case "parameters":
      return "waiting for PX4's parameters";
    case "done":
      return "done";
    case "failed":
      return "failed";
    default:
      return (reboot?.state ?? "unknown").replaceAll("_", " ");
  }
}

// The reboot's elapsed time: running (as of the daemon's last read) or total.
export function px4RebootElapsed(reboot: FlightDataPx4Reboot | null | undefined): number | null {
  if (!reboot) return null;
  return reboot.active ? reboot.elapsed_seconds ?? null : reboot.seconds ?? null;
}

export function px4RebootStages(reboot: FlightDataPx4Reboot): Px4RebootStage[] {
  const state = reboot.state ?? "idle";
  const failed = state === "failed";
  const reached = [
    true,
    reboot.link_dropped_after_seconds != null || ["returning", "parameters", "done"].includes(state),
    reboot.heartbeat_after_seconds != null || ["parameters", "done"].includes(state),
    reboot.parameters_after_seconds != null || state === "done",
    state === "done" || failed,
  ];
  const firstOpen = reached.indexOf(false);
  const stages: Array<Omit<Px4RebootStage, "status">> = [
    { key: "requested", label: "Requested", afterSeconds: 0 },
    { key: "link_dropped", label: "Link dropped", afterSeconds: reboot.link_dropped_after_seconds ?? null },
    { key: "heartbeat", label: "Heartbeat back", afterSeconds: reboot.heartbeat_after_seconds ?? null },
    { key: "parameters", label: "Parameters readable", afterSeconds: reboot.parameters_after_seconds ?? null },
    { key: "finished", label: failed ? "Failed" : "Done", afterSeconds: state === "done" || failed ? reboot.seconds ?? null : null },
  ];
  return stages.map((stage, index) => {
    let status: Px4RebootStageStatus;
    if (index === stages.length - 1 && failed) status = "failed";
    else if (reached[index]) status = "done";
    else if (failed) status = "pending";
    else status = index === firstOpen && ACTIVE_STATES.includes(state) ? "current" : "pending";
    return { ...stage, status };
  });
}

// "rebooting: waiting for PX4's heartbeat / 14 s"
export function px4RebootSummary(reboot: FlightDataPx4Reboot | null | undefined): string {
  if (!reboot) return "no reboot";
  const elapsed = formatSeconds(px4RebootElapsed(reboot), "time unknown");
  if (reboot.active) {
    return `${reboot.overdue ? "reboot overdue" : "rebooting"}: ${px4RebootStageLabel(reboot)} / ${elapsed}`;
  }
  if (reboot.state === "done") return `reboot done after ${elapsed}`;
  if (reboot.state === "failed") return `reboot failed after ${elapsed}`;
  return px4RebootStageLabel(reboot);
}
