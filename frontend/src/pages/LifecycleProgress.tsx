import { useEffect, useState } from "react";

import {
  formatElapsed,
  lifecycleOperation,
  liveSeconds,
  operationActive,
  operationStateLabel,
  operationSummary,
  stepCounts,
  stepsByPhase,
  stepStateLabel,
} from "../format/lifecycle";
import type { LifecycleOperation, SystemDomainState } from "../generated/contracts";

// The live clock of an operation: when its latest snapshot arrived (its
// elapsed times are as of then) and now, ticking once a second while it runs.
function useLiveTiming(operation: LifecycleOperation | null): { now: number; receivedAt: number } {
  const key = operation ? `${operation.id}:${operation.seq ?? 0}:${operation.state}` : "";
  const active = operationActive(operation);
  const [timing, setTiming] = useState({ key: "", now: 0, receivedAt: 0 });
  useEffect(() => {
    const at = Date.now();
    const update = () =>
      setTiming((current) =>
        current.key === key ? { ...current, now: Date.now() } : { key, now: Date.now(), receivedAt: at },
      );
    const first = setTimeout(update, 0);
    const timer = active ? setInterval(update, 1000) : undefined;
    return () => {
      clearTimeout(first);
      if (timer !== undefined) clearInterval(timer);
    };
  }, [key, active]);
  // A snapshot not timed yet counts from its own elapsed time.
  return timing.key === key ? { now: timing.now, receivedAt: timing.receivedAt } : { now: 0, receivedAt: 0 };
}

// The daemon's running lifecycle operation, else its latest, step by step:
// what the CLI prints for the same operation. A reload finds it again (it is
// part of the system state the GUI receives first).
export function LifecycleProgressPanel({ system }: { system: SystemDomainState | undefined }) {
  const operation = lifecycleOperation(system);
  const active = operationActive(operation);
  const { now, receivedAt } = useLiveTiming(operation);
  if (!operation) {
    return (
      <section className="workflow-section lifecycle-progress" aria-label="Lifecycle operation">
        <div className="workflow-section__heading">
          <h3>Lifecycle Operation</h3>
          <span>none since the system daemon started</span>
        </div>
      </section>
    );
  }
  const counts = stepCounts(operation);
  const total = (operation.steps ?? []).length;
  const elapsed = liveSeconds(operation.elapsed_s, operation.state === "running", receivedAt, now);
  return (
    <section
      className={`workflow-section lifecycle-progress lifecycle-progress--${operation.state}`}
      aria-label="Lifecycle operation"
      data-operation-id={operation.id}
    >
      <div className="workflow-section__heading">
        <h3>{operation.title}</h3>
        <span role="status" aria-live="polite" className={`lifecycle-state lifecycle-state--${operation.state}`}>
          {operationStateLabel(operation)}
          {elapsed != null ? `, ${formatElapsed(elapsed)}` : ""}
          {total > 0 ? ` - ${counts.done + counts.failed + counts.skipped + counts.waiting} of ${total} steps` : ""}
        </span>
      </div>
      {operation.source ? <p className="control-hint">Requested from {operation.source}.</p> : null}
      {operation.state === "failed" ? (
        <p className="control-reason" role="alert">
          Failed: {operation.error ?? "see the failed steps"}
        </p>
      ) : null}
      {operation.state === "succeeded" ? (
        <p className="lifecycle-result">Succeeded{operation.result ? `: ${operation.result}` : "."}</p>
      ) : null}
      {(operation.warnings ?? []).map((warning) => (
        <p key={warning} className="lifecycle-warning">{warning}</p>
      ))}
      {stepsByPhase(operation).map(({ phase, steps }) => (
        <div key={phase} className="lifecycle-phase">
          {phase ? <h4>{phase}</h4> : null}
          <ol className="lifecycle-steps" aria-label={phase ? `${phase} steps` : "Steps"}>
            {steps.map((step) => {
              const stepElapsed = liveSeconds(step.elapsed_s, step.state === "running" && active, receivedAt, now);
              return (
                <li key={step.id} className={`lifecycle-step lifecycle-step--${step.state ?? "pending"}`} data-state={step.state ?? "pending"}>
                  <span className="lifecycle-step__state">{stepStateLabel(step)}</span>
                  <span className="lifecycle-step__label">{step.label}</span>
                  <span className="lifecycle-step__detail">{step.detail ?? ""}</span>
                  <small className="lifecycle-step__elapsed">{step.state === "pending" || step.state === "skipped" ? "" : formatElapsed(stepElapsed)}</small>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </section>
  );
}

// On every other page while an operation runs: what it is doing, and a way to its steps.
export function LifecycleProgressBanner({ system, onOpen }: { system: SystemDomainState | undefined; onOpen?: () => void }) {
  const operation = lifecycleOperation(system);
  const active = operationActive(operation);
  const { now, receivedAt } = useLiveTiming(operation);
  if (!operation || !active) return null;
  const elapsed = liveSeconds(operation.elapsed_s, operation.state === "running", receivedAt, now);
  return (
    <section className="lifecycle-banner" role="status" aria-label="Lifecycle operation running">
      <strong>{operation.title}</strong>
      <span>{operationSummary(operation)}{elapsed != null ? ` (${formatElapsed(elapsed)})` : ""}</span>
      {onOpen ? (
        <button type="button" onClick={onOpen}>
          Show steps
        </button>
      ) : null}
    </section>
  );
}
