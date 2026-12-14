import { describe, expect, it } from "vitest";

import type {
  CommandResultMessage,
  OperatorEvent,
  OperatorStatePatch,
  OperatorStateSnapshot,
  WebSocketMessage,
} from "../generated/contracts";
import { canQueueCommand, initialRuntimeStoreState, runtimeStoreReducer } from "./runtimeStore";

function snapshot(): OperatorStateSnapshot {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    system: { api_state: "running", daemon_state: "active", freshness: "fresh" },
    vehicle: { armed: false, in_air: false, nav_state: "hold", freshness: "fresh" },
    control: { owner: "browser", freshness: "fresh" },
    mission: { mission_state: "idle", freshness: "fresh" },
    operation: { status: "idle", freshness: "fresh" },
    perception: { pl_mapper_state: "ready", freshness: "fresh" },
    powerline: { stored_overview_status: "available", freshness: "fresh" },
    map: {
      freshness: "fresh",
      value: {
        frame: { status: "available", reference_source: "stored_overview" },
        stored_overview_conductors: [],
        live_conductors: [],
      },
    },
    payload: { gripper_status: "open", charger_status: "idle", freshness: "fresh" },
    configuration: { active_snapshot_id: "default", pending_edits: false, freshness: "fresh" },
    simulation: { profile: "sim", px4_gazebo_status: "running", freshness: "fresh" },
    flight_data: { recording: { active: false }, freshness: "fresh" },
    events: {
      freshness: "fresh",
      recent_events: [
        {
          event_id: "runtime-event-1",
          source: "runtime",
          category: "session",
          severity: "info",
          message: "snapshot ready",
          timestamp: "2026-05-27T18:00:00Z",
        },
      ],
    },
  };
}

describe("runtimeStoreReducer", () => {
  it("initializes all runtime domains from a full snapshot", () => {
    const state = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: snapshot() });

    expect(state.generated_at).toBe("2026-05-27T18:00:00Z");
    expect(state.domains.system?.api_state).toBe("running");
    expect(state.domains.vehicle?.nav_state).toBe("hold");
    expect(state.domains.configuration?.active_snapshot_id).toBe("default");
    expect(state.domains.map?.frame?.reference_source).toBe("stored_overview");
    expect(state.domains.flight_data?.recording?.active).toBe(false);
    expect(state.connection.connected).toBe(true);
    expect(canQueueCommand(state)).toBe(true);
  });

  it("applies domain patches only to the patched domain", () => {
    const initialized = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: snapshot() });
    const patch: OperatorStatePatch = {
      domain: "vehicle",
      state: { armed: true, in_air: true, nav_state: "mission", freshness: "fresh" },
      patch_id: "patch-1",
      generated_at: "2026-05-27T18:00:05Z",
    };

    const state = runtimeStoreReducer(initialized, { type: "patch", patch });

    expect(state.domains.vehicle?.armed).toBe(true);
    expect(state.domains.vehicle?.nav_state).toBe("mission");
    expect(state.domains.system?.api_state).toBe("running");
    expect(state.generated_at).toBe("2026-05-27T18:00:05Z");
  });

  it("ignores stale configuration patches and rehydrates a detected revision gap from a full patch", () => {
    const base = snapshot();
    base.configuration = {
      active_snapshot_id: "snapshot-3",
      latest: { manifest: { status: { tuning_session_id: "a".repeat(64), tuning_revision: 3 }, available_snapshots: [] } },
    };
    const initialized = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: base });
    const rehydrated = runtimeStoreReducer(initialized, {
      type: "patch",
      patch: {
        domain: "configuration",
        patch_id: "configuration-revision-5",
        generated_at: "2026-05-27T18:00:05Z",
        state: {
          active_snapshot_id: "snapshot-5",
          latest: { manifest: { status: { tuning_session_id: "a".repeat(64), tuning_revision: 5 }, available_snapshots: [{ snapshot_id: "snapshot-5", label: "five" }] } },
        },
      },
    });
    const stale = runtimeStoreReducer(rehydrated, {
      type: "patch",
      patch: {
        domain: "configuration",
        patch_id: "configuration-stale-4",
        state: {
          active_snapshot_id: "snapshot-4",
          latest: { manifest: { status: { tuning_session_id: "a".repeat(64), tuning_revision: 4 } } },
        },
      },
    });

    expect(rehydrated.domains.configuration?.active_snapshot_id).toBe("snapshot-5");
    expect(rehydrated.events.at(-1)).toEqual(expect.objectContaining({ category: "configuration_state_rehydrated" }));
    expect(stale.domains.configuration?.active_snapshot_id).toBe("snapshot-5");
  });

  it("labels runtime and local events by transport source", () => {
    const runtimeEvent: OperatorEvent = {
      event_id: "runtime-event-2",
      source: "runtime",
      category: "health",
      severity: "warning",
      message: "stale telemetry",
      timestamp: "2026-05-27T18:00:10Z",
    };
    const withRuntimeEvent = runtimeStoreReducer(initialRuntimeStoreState, {
      type: "runtime_event",
      event: runtimeEvent,
    });
    const withLocalEvent = runtimeStoreReducer(withRuntimeEvent, {
      type: "local_event",
      event: {
        event_id: "local-event-1",
        category: "proxy",
        severity: "info",
        message: "manual endpoint selected",
        timestamp: "2026-05-27T18:00:11Z",
      },
    });

    expect(withLocalEvent.events).toEqual([
      expect.objectContaining({ event_id: "runtime-event-2", source: "runtime", transport_source: "runtime" }),
      expect.objectContaining({ event_id: "local-event-1", source: "frontend", transport_source: "local" }),
    ]);
  });

  it("records command results from websocket messages", () => {
    const result: CommandResultMessage = {
      request_id: "request-1",
      command_id: "vehicle.hold",
      status: "succeeded",
      timestamp: "2026-05-27T18:00:12Z",
    };
    const message: WebSocketMessage = {
      message_type: "command_result",
      message_id: "message-1",
      payload: result,
    };

    const state = runtimeStoreReducer(initialRuntimeStoreState, { type: "websocket_message", message });

    expect(state.command_results).toEqual([result]);
  });

  it("marks domain data stale and disables commands when disconnected", () => {
    const initialized = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: snapshot() });
    const disconnected = runtimeStoreReducer(initialized, {
      type: "disconnected",
      reason: "WebSocket closed",
    });
    const reconnecting = runtimeStoreReducer(disconnected, { type: "reconnect_scheduled" });

    expect(disconnected.connection.stale).toBe(true);
    expect(disconnected.domains.vehicle?.freshness).toBe("stale");
    expect(disconnected.domains.vehicle?.error_reason).toBe("WebSocket closed");
    expect(canQueueCommand(disconnected)).toBe(false);
    expect(reconnecting.connection.next_reconnect_delay_ms).toBe(1000);
  });

  it("replaces the payload domain from a streamed patch (gripper latched, charger on)", () => {
    // 2026-12-04: the page kept gripper open / 0 W until a reload.
    const initialized = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: snapshot() });
    const message: WebSocketMessage = {
      message_type: "patch",
      message_id: "payload-patch-1",
      payload: {
        domain: "payload",
        state: { gripper_status: "closed", charger_status: "charging", charging_power: 20.1, freshness: "fresh" },
        generated_at: "2026-12-04T09:40:00Z",
      },
    };

    const state = runtimeStoreReducer(initialized, { type: "websocket_message", message });

    expect(state.domains.payload?.gripper_status).toBe("closed");
    expect(state.domains.payload?.charger_status).toBe("charging");
    expect(state.domains.payload?.charging_power).toBe(20.1);
    expect(state.domains.vehicle).toBe(initialized.domains.vehicle);
  });

  it("marks a silent stream stalled, keeps the last values, and resumes on the next message", () => {
    const initialized = runtimeStoreReducer(initialRuntimeStoreState, { type: "snapshot", snapshot: snapshot() });

    const stalled = runtimeStoreReducer(initialized, { type: "stream_stalled", silence_ms: 6200 });

    expect(stalled.connection.connected).toBe(true);
    expect(stalled.connection.stale).toBe(true);
    expect(stalled.connection.stalled_for_ms).toBe(6200);
    expect(stalled.connection.commands_disabled_reason).toBe(
      "No runtime update for 6 s; live state may be out of date.",
    );
    expect(canQueueCommand(stalled)).toBe(false);
    expect(stalled.domains.payload).toBe(initialized.domains.payload);

    const resumed = runtimeStoreReducer(stalled, {
      type: "websocket_message",
      message: {
        message_type: "patch",
        message_id: "vehicle-patch-1",
        payload: { domain: "vehicle", state: { armed: false, freshness: "fresh" } },
      },
    });

    expect(resumed.connection.stale).toBe(false);
    expect(resumed.connection.stalled_for_ms).toBeNull();
    expect(resumed.connection.commands_disabled_reason).toBeNull();
    expect(canQueueCommand(resumed)).toBe(true);
    expect(resumed.domains.vehicle?.armed).toBe(false);
  });

  it("ignores a stall report while disconnected", () => {
    const disconnected = runtimeStoreReducer(initialRuntimeStoreState, { type: "disconnected", reason: "WebSocket closed" });

    expect(runtimeStoreReducer(disconnected, { type: "stream_stalled", silence_ms: 6000 })).toBe(disconnected);
  });
});
