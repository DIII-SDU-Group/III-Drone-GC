import { formatSeconds, utcTime } from "../format/flightData";
import {
  px4Reboot,
  px4RebootElapsed,
  px4RebootStageLabel,
  px4RebootStages,
  px4RebootSummary,
} from "../format/px4Reboot";
import type { FlightDataDomainState, FlightDataPx4Reboot } from "../generated/contracts";

// A planned flight controller reboot (`iii px4 reboot`, started from the CLI;
// the GUI only shows it). Shown on every page while it runs.
export function Px4RebootBanner({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const reboot = px4Reboot(flightData);
  if (!reboot?.active) return null;
  const overdue = reboot.overdue === true;
  return (
    <section
      className={overdue ? "px4-reboot-banner px4-reboot-banner--overdue" : "px4-reboot-banner"}
      role={overdue ? "alert" : "status"}
      aria-label="Flight controller reboot"
    >
      <strong>{overdue ? "Flight controller reboot overdue" : "Flight controller rebooting (planned)"}</strong>
      <p>
        {overdue
          ? `PX4 is not back after ${formatSeconds(px4RebootElapsed(reboot))} (timeout ${formatSeconds(reboot.timeout_seconds)}): check the flight controller (power, link) or power-cycle it.`
          : `PX4's link drops and returns as part of the reboot; the vehicle state is unknown until PX4 is back. Boot, start and restart are refused meanwhile.`}
      </p>
      <Px4RebootStageList reboot={reboot} />
    </section>
  );
}

// The running or last reboot, where the PX4 state is shown (Flight page).
export function Px4RebootSection({ flightData }: { flightData: FlightDataDomainState | undefined }) {
  const reboot = px4Reboot(flightData);
  return (
    <section className="workflow-section px4-reboot-section" aria-label="Flight controller reboot status">
      <div className="workflow-section__heading">
        <h3>Flight Controller Reboot</h3>
        <span>{reboot ? px4RebootSummary(reboot) : "none since the system daemon started"}</span>
      </div>
      {reboot ? (
        <>
          <Px4RebootStageList reboot={reboot} />
          <dl className="status-list">
            <div>
              <dt>Stage</dt>
              <dd>{px4RebootStageLabel(reboot)}</dd>
            </div>
            <div>
              <dt>Requested</dt>
              <dd>{`${utcTime(reboot.requested_at, true)}${reboot.forced ? " (--force)" : ""}`}</dd>
            </div>
            <div>
              <dt>{reboot.active ? "Elapsed" : "Took"}</dt>
              <dd>{formatSeconds(px4RebootElapsed(reboot))}</dd>
            </div>
            <div>
              <dt>Clock check</dt>
              <dd>{clockLabel(reboot.clock)}</dd>
            </div>
          </dl>
          {reboot.state === "failed" && reboot.error ? (
            <p className="control-reason" role="alert">Reboot failed: {reboot.error}</p>
          ) : null}
        </>
      ) : null}
      <p className="control-hint">
        Reboot the flight controller with <code>iii px4 reboot --host &lt;pi&gt;</code> (with <code>--restart-iii</code> while III runs); the GUI only follows it.
      </p>
    </section>
  );
}

export function Px4RebootStageList({ reboot }: { reboot: FlightDataPx4Reboot }) {
  return (
    <ol className="px4-reboot-stages" aria-label="Flight controller reboot stages">
      {px4RebootStages(reboot).map((stage) => (
        <li key={stage.key} className={`px4-reboot-stage px4-reboot-stage--${stage.status}`} data-status={stage.status}>
          <span>{stage.label}</span>
          <small>{stageTime(stage.status, stage.afterSeconds, reboot)}</small>
        </li>
      ))}
    </ol>
  );
}

function stageTime(status: string, afterSeconds: number | null, reboot: FlightDataPx4Reboot): string {
  if (status === "current") return `waiting, ${formatSeconds(px4RebootElapsed(reboot))}`;
  if (status === "pending") return "";
  if (afterSeconds == null) return "";
  return afterSeconds === 0 ? "0 s" : `+${formatSeconds(afterSeconds)}`;
}

function clockLabel(clock: Record<string, unknown> | null | undefined): string {
  if (!clock) return "not yet";
  if (typeof clock.error === "string") return `failed: ${clock.error}`;
  const detail = clock.detail ?? clock.source;
  return typeof detail === "string" ? detail : "checked";
}
