import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GcProxyClient, RuntimeEndpointSummary } from "../api/gcProxy";
import { SessionGate } from "./SessionGate";

const runtime: RuntimeEndpointSummary = {
  endpoint_id: "runtime-1",
  source: "mdns",
  runtime_name: "Sim Runtime",
  base_url: "http://10.0.0.2:8765",
  address: "10.0.0.2",
  port: 8765,
  api_version: "v2alpha1",
  profile: "sim",
  runtime_id: "runtime-1",
  system_id: "aircraft-sim-1",
  reachable: true,
  last_seen_at: "2026-05-27T18:00:00Z",
};

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  close = vi.fn();
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  triggerClose() {
    this.onclose?.();
  }
}

function createClient(overrides: Partial<GcProxyClient> = {}): GcProxyClient {
  return {
    discovery: vi.fn().mockResolvedValue({ runtimes: [runtime] }),
    addManualEndpoint: vi.fn().mockResolvedValue(runtime),
    validateTarget: vi.fn().mockResolvedValue(runtime),
    selectTarget: vi.fn().mockResolvedValue({ selected: runtime, browser_connected: false }),
    login: vi.fn().mockResolvedValue({ session_token: "session-token" }),
    session: vi.fn().mockResolvedValue({
      acquired_at: "2026-05-27T18:00:00Z",
      last_heartbeat_at: "2026-05-27T18:00:02Z",
      heartbeat_interval_seconds: 2,
    }),
    heartbeat: vi.fn().mockResolvedValue({
      acquired_at: "2026-05-27T18:00:00Z",
      last_heartbeat_at: "2026-05-27T18:00:04Z",
      heartbeat_interval_seconds: 2,
    }),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderGate(client = createClient()) {
  render(
    <SessionGate
      proxyUrl="http://localhost:8780"
      client={client}
      createWebSocket={(url) => new FakeWebSocket(url) as unknown as WebSocket}
    />,
  );
  return client;
}

async function selectDiscoveredRuntime() {
  await screen.findByRole("option", {
    name: "Sim Runtime - 10.0.0.2:8765 - aircraft-sim-1 [sim]",
  });
  fireEvent.change(screen.getByLabelText("Runtime endpoint"), {
    target: { value: "runtime-1" },
  });
  await screen.findByText(
    "Selected runtime: Sim Runtime / aircraft-sim-1 / sim",
    {},
    { timeout: 3000 },
  );
}

describe("SessionGate", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    FakeWebSocket.instances = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows endpoint choices without exposing detailed runtime state before login", async () => {
    renderGate();

    expect(await screen.findByLabelText("Runtime endpoint")).toBeInTheDocument();
    // The select renders at once; its options arrive with the discovery
    // response, after a later render. Wait for the option itself (under suite
    // load the discovery's re-render came after a synchronous lookup).
    expect(
      await screen.findByRole("option", { name: "Sim Runtime - 10.0.0.2:8765 - aircraft-sim-1 [sim]" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Manual endpoint")).not.toBeInTheDocument();
    expect(screen.queryByText("v2alpha1")).not.toBeInTheDocument();
    expect(screen.queryByText("armed")).not.toBeInTheDocument();
    expect(screen.queryByText("mission")).not.toBeInTheDocument();
  });

  // The race behind the flaky failure under suite load: the select is in the
  // first render, the options only after the discovery answers. A discovery
  // that answers a moment later (as under load) must still be awaited.
  it("waits for a discovery that answers after the first render", async () => {
    renderGate(
      createClient({
        discovery: vi.fn(
          () => new Promise((resolve) => setTimeout(() => resolve({ runtimes: [runtime] }), 50)),
        ) as GcProxyClient["discovery"],
      }),
    );

    expect(await screen.findByLabelText("Runtime endpoint")).toBeInTheDocument();
    expect(
      await screen.findByRole("option", { name: "Sim Runtime - 10.0.0.2:8765 - aircraft-sim-1 [sim]" }),
    ).toBeInTheDocument();
  });

  it("names the stored host the GUI acts on and where it came from", async () => {
    renderGate(
      createClient({
        runtimeHost: vi.fn().mockResolvedValue({
          host: "10.42.0.15",
          source: "stored",
          file: "/home/op/.config/iii/host.json",
          description: "10.42.0.15 (stored host, /home/op/.config/iii/host.json)",
        }),
      }),
    );

    expect(await screen.findByLabelText("Runtime host")).toHaveTextContent(
      "Host: 10.42.0.15 (stored host, /home/op/.config/iii/host.json)",
    );
  });

  it("says clearly when no host is set", async () => {
    renderGate(
      createClient({
        runtimeHost: vi.fn().mockResolvedValue({
          host: null,
          source: "none",
          description:
            "No host is set (nothing stored in ~/.config/iii/host.json): the local runtime on this computer is offered. Run 'iii host set <host>' to act on an aircraft.",
        }),
      }),
    );

    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent("No host is set");
    expect(note).toHaveTextContent("iii host set <host>");
  });

  it("selects runtime endpoints only through the dropdown", async () => {
    const client = renderGate();

    await selectDiscoveredRuntime();

    await waitFor(() => expect(client.selectTarget).toHaveBeenCalledWith("runtime-1"));
    expect(screen.queryByPlaceholderText("http://drone-host:8765")).not.toBeInTheDocument();
  });

  it("selects a runtime, connects without a password, stores the session, and opens the proxied WebSocket", async () => {
    const client = renderGate();

    await selectDiscoveredRuntime();
    await screen.findByText("Selected runtime: Sim Runtime / aircraft-sim-1 / sim", {}, { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("I confirm this is the intended aircraft and profile"));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    await waitFor(() => expect(client.login).toHaveBeenCalledWith("iii-gc-v2-browser"));
    expect(screen.queryByLabelText("Operator password")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem("iii-gc-v2-session")).toContain("session-token");
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    expect(FakeWebSocket.instances[0].url).toBe("ws://localhost:8780/proxy/ws/ws?token=session-token");
  });

  it("restores a stored session after refresh and sends heartbeat every two seconds", async () => {
    vi.useFakeTimers();
    window.sessionStorage.setItem(
      "iii-gc-v2-session",
      JSON.stringify({ token: "stored-token", endpointId: "runtime-1", runtimeName: "Sim Runtime" }),
    );
    const client = renderGate();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByLabelText("Runtime session")).toHaveTextContent("Sim Runtime");
    expect(screen.getByLabelText("Runtime session")).toHaveTextContent("connected");
    expect(client.session).toHaveBeenCalledWith("stored-token");
    expect(FakeWebSocket.instances[0].url).toBe("ws://localhost:8780/proxy/ws/ws?token=stored-token");

    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });

    expect(client.heartbeat).toHaveBeenCalledWith("stored-token");
  });

  it("reopens the state WebSocket after a transient close while the session is valid", async () => {
    const client = renderGate();

    await selectDiscoveredRuntime();
    await screen.findByText("Selected runtime: Sim Runtime / aircraft-sim-1 / sim", {}, { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("I confirm this is the intended aircraft and profile"));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));

    vi.useFakeTimers();
    FakeWebSocket.instances[0].triggerClose();
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(FakeWebSocket.instances[1].url).toBe("ws://localhost:8780/proxy/ws/ws?token=session-token");
    expect(client.logout).not.toHaveBeenCalled();
  });

  it("logs out, releases the runtime session, clears storage, and closes the WebSocket", async () => {
    const client = renderGate();

    await selectDiscoveredRuntime();
    await screen.findByText("Selected runtime: Sim Runtime / aircraft-sim-1 / sim", {}, { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("I confirm this is the intended aircraft and profile"));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await screen.findByLabelText("Runtime session");

    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));

    await waitFor(() => {
      expect(client.logout).toHaveBeenCalledWith("session-token");
      expect(window.sessionStorage.getItem("iii-gc-v2-session")).toBeNull();
      expect(FakeWebSocket.instances[0].close).toHaveBeenCalledTimes(1);
    });
  });

  it("revalidates a remembered endpoint without exposing runtime state before login", async () => {
    window.localStorage.setItem("iii-gc-v2-last-endpoint", "runtime-1");
    const client = renderGate();

    await waitFor(() => expect(client.validateTarget).toHaveBeenCalledWith("runtime-1"));
    expect(client.selectTarget).toHaveBeenCalledWith("runtime-1");
    expect(client.session).not.toHaveBeenCalled();
    expect(await screen.findByText("Selected runtime: Sim Runtime / aircraft-sim-1 / sim", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("requires positive aircraft identity confirmation before connecting", async () => {
    renderGate();

    await selectDiscoveredRuntime();
    await screen.findByText("Selected runtime: Sim Runtime / aircraft-sim-1 / sim", {}, { timeout: 3000 });

    expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I confirm this is the intended aircraft and profile"));
    expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled();
    expect(screen.getByText("aircraft-sim-1")).toBeInTheDocument();
  });

  async function connectWith(handlers: {
    onRuntimeStalled?: (silenceMs: number) => void;
    onRuntimeDisconnected?: (reason: string) => void;
    onRuntimeMessage?: () => void;
  }) {
    render(
      <SessionGate
        proxyUrl="http://localhost:8780"
        client={createClient()}
        createWebSocket={(url) => new FakeWebSocket(url) as unknown as WebSocket}
        {...handlers}
      />,
    );
    await selectDiscoveredRuntime();
    fireEvent.click(screen.getByLabelText("I confirm this is the intended aircraft and profile"));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    vi.useFakeTimers();
    const socket = FakeWebSocket.instances[0];
    act(() => socket.onopen?.());
    return socket;
  }

  function patchEvent() {
    return {
      data: JSON.stringify({
        message_type: "patch",
        message_id: "vehicle-1",
        payload: { domain: "vehicle", state: { freshness: "fresh" } },
      }),
    } as MessageEvent;
  }

  it("reports a silent state stream as stalled and reopens it for a fresh snapshot", async () => {
    const onRuntimeStalled = vi.fn();
    const onRuntimeDisconnected = vi.fn();
    const onRuntimeMessage = vi.fn();
    const socket = await connectWith({ onRuntimeStalled, onRuntimeDisconnected, onRuntimeMessage });

    act(() => vi.advanceTimersByTime(4000));
    act(() => socket.onmessage?.(patchEvent()));
    expect(onRuntimeMessage).toHaveBeenCalledTimes(1);
    // An update restarts the silence count.
    act(() => vi.advanceTimersByTime(4000));
    expect(onRuntimeStalled).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2000));
    expect(onRuntimeStalled).toHaveBeenLastCalledWith(6000);
    expect(socket.close).not.toHaveBeenCalled();

    // Still silent: the socket is replaced, not left open and frozen.
    act(() => vi.advanceTimersByTime(9000));
    expect(onRuntimeDisconnected).toHaveBeenCalledWith("No runtime update for 15 s; reconnecting.");
    expect(socket.close).toHaveBeenCalledTimes(1);
    act(() => socket.triggerClose());
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(onRuntimeDisconnected).toHaveBeenCalledTimes(1);
  });

  it("reopens the state stream after an invalid message instead of staying disconnected", async () => {
    const onRuntimeDisconnected = vi.fn();
    const socket = await connectWith({ onRuntimeDisconnected });

    act(() => socket.onmessage?.({ data: "{not json" } as MessageEvent));

    expect(onRuntimeDisconnected).toHaveBeenCalledWith("Received invalid runtime WebSocket message; reconnecting.");
    expect(socket.close).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});
