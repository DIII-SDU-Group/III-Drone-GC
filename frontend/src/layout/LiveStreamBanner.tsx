import { LIVE_STREAM_RECONNECT_MS } from "../session/SessionGate";
import type { RuntimeConnectionState } from "../state";
import "./liveStreamBanner.css";

// Shown over every page while the runtime WebSocket is open but silent
// (SessionGate's watchdog): the last values stay visible but are no longer
// live, and commands are paused until an update arrives.
export function LiveStreamStalledBanner({ connection }: { connection: RuntimeConnectionState }) {
  if (!connection.connected || connection.stalled_for_ms == null) {
    return null;
  }
  const silentSeconds = Math.round(connection.stalled_for_ms / 1000);
  return (
    <section className="live-stream-stalled" role="alert" aria-label="Live updates stalled">
      <strong>Live updates stalled</strong>
      <span>
        {`No runtime update for ${silentSeconds} s: the values shown may be out of date and commands are paused. `}
        {`The connection is reopened after ${Math.round(LIVE_STREAM_RECONNECT_MS / 1000)} s without an update.`}
      </span>
    </section>
  );
}
