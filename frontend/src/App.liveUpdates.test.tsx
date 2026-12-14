import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PayloadDomainState, WebSocketMessage } from "./generated/contracts";

// The real store and shell behind a stand-in session gate that hands the
// test its runtime stream callbacks.
const stream: {
  message?: (message: WebSocketMessage) => void;
  stalled?: (silenceMs: number) => void;
} = {};

vi.mock("./session/SessionGate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./session/SessionGate")>();
  return {
    ...actual,
    SessionGate: ({ onAuthenticatedChange, onSessionTokenChange, onRuntimeMessage, onRuntimeStalled }: {
      onAuthenticatedChange: (authenticated: boolean) => void;
      onSessionTokenChange: (token: string | null) => void;
      onRuntimeMessage: (message: WebSocketMessage) => void;
      onRuntimeStalled: (silenceMs: number) => void;
    }) => {
      stream.message = onRuntimeMessage;
      stream.stalled = onRuntimeStalled;
      return (
        <button
          type="button"
          onClick={() => {
            onSessionTokenChange("session-token");
            onAuthenticatedChange(true);
          }}
        >
          Authenticate test session
        </button>
      );
    },
  };
});

import { App } from "./App";

function payload(gripper: string, charger: string, power: number): PayloadDomainState {
  return {
    gripper_status: gripper,
    charger_status: charger,
    charging_power: power,
    battery_voltage: 23.9,
    latest: {},
    freshness: "fresh",
    source_availability: "available",
  };
}

function send(message: WebSocketMessage) {
  act(() => stream.message?.(message));
}

async function openPayloadPage() {
  render(<App />);
  // Let the proxy health check settle inside act.
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: "Authenticate test session" }));
  send({
    message_type: "snapshot",
    message_id: "initial-snapshot",
    payload: { generated_at: "2026-12-04T09:39:00Z", payload: payload("open", "disabled", 0) },
  });
  fireEvent.click(screen.getByRole("button", { name: "Payload" }));
}

function statusValue(label: string) {
  return screen.getByText(label, { selector: "dt" }).nextElementSibling;
}

describe("App live runtime updates", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ proxy: "up" }) }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows a streamed gripper and charger change on the Payload page without a reload", async () => {
    await openPayloadPage();
    expect(statusValue("Gripper")).toHaveTextContent(/open/i);
    expect(statusValue("Charging power")).toHaveTextContent("0 W");

    // 2026-12-04: the cable latched and the charger drew 20 W; the page kept
    // the connect-time values until a reload.
    send({
      message_type: "patch",
      message_id: "payload-patch-1",
      payload: { domain: "payload", state: payload("closed", "charging", 20) },
    });

    expect(statusValue("Gripper")).toHaveTextContent(/closed/i);
    expect(statusValue("Charger")).toHaveTextContent("charging");
    expect(statusValue("Charging power")).toHaveTextContent("20 W");
  });

  it("flags a silent stream on every page and clears the flag on the next update", async () => {
    await openPayloadPage();
    expect(screen.queryByRole("alert", { name: "Live updates stalled" })).not.toBeInTheDocument();

    act(() => stream.stalled?.(7000));

    expect(screen.getByRole("alert", { name: "Live updates stalled" })).toHaveTextContent("No runtime update for 7 s");
    expect(statusValue("Gripper")).toHaveTextContent(/open/i);

    send({
      message_type: "patch",
      message_id: "payload-patch-2",
      payload: { domain: "payload", state: payload("closed", "charging", 20) },
    });

    expect(screen.queryByRole("alert", { name: "Live updates stalled" })).not.toBeInTheDocument();
    expect(statusValue("Gripper")).toHaveTextContent(/closed/i);
  });
});
