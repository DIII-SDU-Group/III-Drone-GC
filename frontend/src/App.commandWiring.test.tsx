import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WebSocketMessage } from "./generated/contracts";

vi.mock("./session/SessionGate", () => ({
  SessionGate: ({ onAuthenticatedChange, onSessionTokenChange, onRuntimeMessage }: {
    onAuthenticatedChange: (authenticated: boolean) => void;
    onSessionTokenChange: (token: string | null) => void;
    onRuntimeMessage: (message: WebSocketMessage) => void;
  }) => (
    <>
      <button
        type="button"
        onClick={() => {
          onSessionTokenChange("session-token");
          onAuthenticatedChange(true);
          onRuntimeMessage({
            message_type: "snapshot",
            message_id: "test-snapshot",
            payload: { generated_at: "2026-08-13T00:00:00Z" },
          });
        }}
      >
        Authenticate test session
      </button>
      <button
        type="button"
        onClick={() => {
          for (let update = 1; update <= 3; update += 1) {
            onRuntimeMessage({
              message_type: "snapshot",
              message_id: `test-update-${update}`,
              payload: { generated_at: `2026-08-13T00:00:0${update}Z` },
            });
          }
        }}
      >
        Send runtime updates
      </button>
    </>
  ),
}));

const shellDispatchers: unknown[] = [];

vi.mock("./layout", () => ({
  AppShell: ({ onHold, onCancelOperation, dispatchCommand, state }: {
    onHold: () => Promise<unknown>;
    onCancelOperation: () => Promise<unknown>;
    dispatchCommand: unknown;
    state: { generated_at?: string };
  }) => {
    shellDispatchers.push(dispatchCommand);
    return (
      <div>
        <span data-testid="generated-at">{state.generated_at ?? ""}</span>
        <button type="button" onClick={() => void onHold()}>Test global Hold</button>
        <button type="button" onClick={() => void onCancelOperation()}>Test global Cancel</button>
      </div>
    );
  },
}));

import { App } from "./App";

describe("App global command wiring", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url.endsWith("/health")) {
          return Promise.resolve({ ok: true, json: async () => ({ proxy: "up" }) });
        }
        const body = JSON.parse(String(init?.body)) as { request_id: string; command_id: string };
        return Promise.resolve({
          ok: true,
          json: async () => ({ ...body, accepted: true, message: "transitioning" }),
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("supplies concrete Hold and Cancel handlers to the production shell", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Authenticate test session" }));

    fireEvent.click(await screen.findByRole("button", { name: "Test global Hold" }));
    fireEvent.click(screen.getByRole("button", { name: "Test global Cancel" }));

    await waitFor(() => {
      const commandCalls = vi.mocked(fetch).mock.calls.filter(([url]) =>
        String(url).endsWith("/proxy/commands/actions/start"),
      );
      expect(commandCalls).toHaveLength(2);
      expect(commandCalls.map(([, init]) => JSON.parse(String(init?.body)).command_id)).toEqual([
        "px4.hold",
        "custom_operation.cancel",
      ]);
    });
  });

  it("keeps one command dispatcher across runtime state updates", async () => {
    // Pages refresh in effects keyed on the dispatcher (the Runtime page's
    // inventory); a new identity per state update tore them down mid-refresh.
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Authenticate test session" }));
    await screen.findByRole("button", { name: "Test global Hold" });
    const before = shellDispatchers.length;
    const dispatcher = shellDispatchers[before - 1];

    fireEvent.click(screen.getByRole("button", { name: "Send runtime updates" }));

    await waitFor(() => expect(screen.getByTestId("generated-at")).toHaveTextContent("2026-08-13T00:00:03Z"));
    const after = shellDispatchers.slice(before);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((value) => value === dispatcher)).toBe(true);
  });
});
