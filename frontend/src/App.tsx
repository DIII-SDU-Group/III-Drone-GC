import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";

import { type RuntimeIdentity } from "./api/contracts";
import {
  createPendingCommandTracker,
  createRuntimeCommandDispatcher,
  preventPendingCommandDuplicates,
  requireAuthoritativeRuntimeState,
  type RuntimeCommandDispatcher,
} from "./api/commands";
import { createFlightDataClient } from "./api/flightData";
import { createRuntimeLogsClient } from "./api/logs";
import { configuredProxyUrl, fetchProxyHealth } from "./api/runtimeProxy";
import type { WebSocketMessage } from "./generated/contracts";
import { AppShell } from "./layout";
import { LiveStreamStalledBanner } from "./layout/LiveStreamBanner";
import { SessionGate } from "./session/SessionGate";
import { initialRuntimeStoreState, runtimeStoreReducer } from "./state";

type ProxyStatus = "checking" | "online" | "offline";

const runtimeIdentityTypeCheck: RuntimeIdentity | null = null;
void runtimeIdentityTypeCheck;

export function App() {
  const proxyUrl = configuredProxyUrl();
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus>("checking");
  const [statusDetail, setStatusDetail] = useState("Checking GC proxy");
  const [authenticated, setAuthenticated] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [runtimeState, dispatchRuntimeState] = useReducer(runtimeStoreReducer, initialRuntimeStoreState);
  const [pendingCommandTracker] = useState(createPendingCommandTracker);
  const baseCommandDispatcher = useMemo(
    () => createRuntimeCommandDispatcher(proxyUrl, () => sessionToken),
    [proxyUrl, sessionToken],
  );
  // One dispatcher identity for the app's lifetime: it reads the latest runtime
  // state and session dispatcher when a command is sent, so pages that refresh
  // in an effect keyed on it (the Runtime page's inventory) are not torn down
  // and their in-flight refresh discarded on every runtime state update.
  const latestRef = useRef({ runtimeState, baseCommandDispatcher });
  useLayoutEffect(() => {
    latestRef.current = { runtimeState, baseCommandDispatcher };
  }, [runtimeState, baseCommandDispatcher]);
  const commandDispatcher = useCallback<RuntimeCommandDispatcher>(
    (commandId, parameters) => requireAuthoritativeRuntimeState(
      preventPendingCommandDuplicates(
        latestRef.current.baseCommandDispatcher,
        () => latestRef.current.runtimeState.command_results,
        pendingCommandTracker,
      ),
      () => ({
        allowed: latestRef.current.runtimeState.connection.connected
          && !latestRef.current.runtimeState.connection.commands_disabled_reason,
        reason: latestRef.current.runtimeState.connection.commands_disabled_reason,
      }),
    )(commandId, parameters),
    [pendingCommandTracker],
  );
  const logsClient = useMemo(
    () => createRuntimeLogsClient(proxyUrl, () => sessionToken),
    [proxyUrl, sessionToken],
  );
  const flightDataClient = useMemo(
    () => createFlightDataClient(proxyUrl, () => sessionToken),
    [proxyUrl, sessionToken],
  );
  const handleRuntimeConnected = useCallback(() => {
    dispatchRuntimeState({ type: "disconnected", reason: "Connected; awaiting authoritative runtime state snapshot." });
  }, []);
  const handleRuntimeDisconnected = useCallback((reason: string) => {
    dispatchRuntimeState({ type: "disconnected", reason });
  }, []);
  const handleRuntimeMessage = useCallback((message: WebSocketMessage) => {
    dispatchRuntimeState({ type: "websocket_message", message });
  }, []);
  const handleRuntimeStalled = useCallback((silenceMs: number) => {
    dispatchRuntimeState({ type: "stream_stalled", silence_ms: silenceMs });
  }, []);
  const handleGlobalHold = useCallback(
    () => commandDispatcher("px4.hold"),
    [commandDispatcher],
  );
  const handleGlobalOperationCancel = useCallback(
    () => commandDispatcher("custom_operation.cancel"),
    [commandDispatcher],
  );

  useEffect(() => {
    let active = true;
    fetchProxyHealth(proxyUrl)
      .then((health) => {
        if (!active) {
          return;
        }
        setProxyStatus(health.proxy === "up" ? "online" : "offline");
        setStatusDetail(`Proxy health: ${health.proxy}`);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setProxyStatus("offline");
        setStatusDetail(error instanceof Error ? error.message : "GC proxy health check failed");
      });
    return () => {
      active = false;
    };
  }, [proxyUrl]);

  return (
    <main className={authenticated ? "app-shell" : "app-shell app-shell--login"}>
      <section className="operator-frame" aria-labelledby="app-title">
        <div className={authenticated ? "masthead masthead--compact" : "masthead masthead--login"}>
          <div>
            <p className="eyebrow">Ground Control v2</p>
            <h1 id="app-title">III Drone Operator Console</h1>
          </div>
        </div>

        <SessionGate
          proxyUrl={proxyUrl}
          proxyStatus={proxyStatus}
          statusDetail={statusDetail}
          onAuthenticatedChange={setAuthenticated}
          onSessionTokenChange={setSessionToken}
          onRuntimeConnected={handleRuntimeConnected}
          onRuntimeDisconnected={handleRuntimeDisconnected}
          onRuntimeMessage={handleRuntimeMessage}
          onRuntimeStalled={handleRuntimeStalled}
        />
        {authenticated ? <LiveStreamStalledBanner connection={runtimeState.connection} /> : null}
        {authenticated ? (
          <AppShell
            state={runtimeState}
            mapState={runtimeState.domains.map}
            dispatchCommand={commandDispatcher}
            logsClient={logsClient}
            flightDataClient={flightDataClient}
            onHold={handleGlobalHold}
            onCancelOperation={handleGlobalOperationCancel}
          />
        ) : null}
      </section>
    </main>
  );
}
