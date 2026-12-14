// III's lifecycle operations (boot, start, stop, restart, shutdown, a service
// command, auto-boot, "Apply pending constants") as the system daemon reports
// them step by step: SystemDomainState.lifecycle_operation, published by the
// Runtime API over the WebSocket. The CLI prints the same operation
// (iii_drone_contracts.lifecycle_text), so both show the same steps.
//
// Step states: pending (not reached), running (in progress within its
// deadline: starting, configuring, waiting for a topic; never an error),
// waiting (still coming up when the operation ended, nothing failed), done,
// skipped, failed (a real failure).
import type { LifecycleOperation, LifecycleStep, SystemDomainState } from "../generated/contracts";

export type StepState = NonNullable<LifecycleStep["state"]>;

export function lifecycleOperation(system: SystemDomainState | undefined): LifecycleOperation | null {
  return system?.lifecycle_operation ?? null;
}

export function operationActive(operation: LifecycleOperation | null | undefined): boolean {
  return operation?.state === "running" || operation?.state === "queued";
}

export function operationFinished(operation: LifecycleOperation | null | undefined): boolean {
  return operation?.state === "succeeded" || operation?.state === "failed";
}

const STEP_STATE_LABELS: Record<StepState, string> = {
  pending: "pending",
  running: "running",
  waiting: "waiting",
  done: "done",
  failed: "failed",
  skipped: "skipped",
};

export function stepStateLabel(step: LifecycleStep): string {
  return STEP_STATE_LABELS[step.state ?? "pending"] ?? String(step.state);
}

export function operationStateLabel(operation: LifecycleOperation): string {
  switch (operation.state) {
    case "queued":
      return operation.queued_behind ? `queued behind ${operation.queued_behind}` : "queued";
    case "running":
      return "running";
    case "succeeded":
      return "succeeded";
    case "failed":
      return "failed";
    default:
      return String(operation.state);
  }
}

export type PhaseSteps = { phase: string; steps: LifecycleStep[] };

// Steps grouped by phase, in the order the daemon reported the phases.
export function stepsByPhase(operation: LifecycleOperation): PhaseSteps[] {
  const groups = new Map<string, LifecycleStep[]>();
  for (const phase of operation.phases ?? []) groups.set(phase, []);
  for (const step of operation.steps ?? []) {
    const phase = step.phase ?? "";
    if (!groups.has(phase)) groups.set(phase, []);
    groups.get(phase)!.push(step);
  }
  return [...groups.entries()].filter(([, steps]) => steps.length > 0).map(([phase, steps]) => ({ phase, steps }));
}

export function stepCounts(operation: LifecycleOperation): Record<StepState, number> {
  const counts: Record<StepState, number> = { pending: 0, running: 0, waiting: 0, done: 0, failed: 0, skipped: 0 };
  for (const step of operation.steps ?? []) counts[step.state ?? "pending"] += 1;
  return counts;
}

// Seconds, live: the snapshot's elapsed time plus the time since it arrived
// (running items only; the Pi's clock is never compared with this one).
export function liveSeconds(elapsed: number | null | undefined, running: boolean, receivedAtMs: number, nowMs: number): number | null {
  if (elapsed == null) return null;
  return running ? elapsed + Math.max(0, nowMs - receivedAtMs) / 1000 : elapsed;
}

export function formatElapsed(seconds: number | null): string {
  if (seconds == null) return "";
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.round(seconds - minutes * 60)} s`;
}

// One line: "Restart (cold): running - Start: tf (activating), 12 of 40 steps".
export function operationSummary(operation: LifecycleOperation): string {
  const counts = stepCounts(operation);
  const total = (operation.steps ?? []).length;
  const finished = counts.done + counts.failed + counts.skipped + counts.waiting;
  const running = (operation.steps ?? []).filter((step) => step.state === "running");
  let text = `${operation.title}: ${operationStateLabel(operation)}`;
  if (operation.state === "running" && running.length > 0) {
    const current = running[running.length - 1];
    text += ` - ${current.phase ? `${current.phase}: ` : ""}${current.label}${current.detail ? ` (${current.detail})` : ""}`;
  }
  if (total > 0) text += `; ${finished} of ${total} steps`;
  if (counts.failed > 0) text += `, ${counts.failed} failed`;
  if (operation.state === "failed" && operation.error) text += `: ${operation.error}`;
  return text;
}
