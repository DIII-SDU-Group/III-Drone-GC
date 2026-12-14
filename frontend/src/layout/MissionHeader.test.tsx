import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { MissionDomainState, OperatorStateSnapshot } from "../generated/contracts";
import { initialRuntimeStoreState, runtimeStoreReducer, type RuntimeStoreState } from "../state";
import { AppShell } from "./AppShell";
import { MissionHeader, missionHeadline } from "./MissionHeader";
import { pathForPage } from "./routes";

function mission(overrides: Partial<MissionDomainState> = {}): MissionDomainState {
  return {
    freshness: "fresh",
    mission_state: "ready",
    active_spec_id: "field-hover",
    modes: [{ mode_key: "field_hover", display_name: "Field Hover", registered: true, active: false, tree_running: false, tree_finished: false, freshness: "fresh" }],
    specification: {
      catalog_id: "field-hover",
      default_catalog_id: "inspection-production",
      catalog_ready: true,
      selection_source: "restored",
      selection_persisted: true,
    },
    latest: { activation_rejections: [] },
    ...overrides,
  };
}

// The state the drone reports, as the GUI receives it: a Runtime API snapshot.
function fromDrone(missionState: MissionDomainState): RuntimeStoreState {
  const snapshot = { generated_at: "2026-12-09T12:00:00Z", mission: missionState } as unknown as OperatorStateSnapshot;
  return runtimeStoreReducer(runtimeStoreReducer(initialRuntimeStoreState, { type: "connected" }), { type: "snapshot", snapshot });
}

describe("missionHeadline", () => {
  it("shows the selection the drone reports, restored after a restart", () => {
    const headline = missionHeadline(fromDrone(mission()));
    expect(headline.selected).toBe("field-hover");
    expect(headline.selectionDetail).toBe("restored on the aircraft after a restart");
    expect(headline.selectionTone).toBe("ok");
    expect(headline.status).toBe("idle");
    expect(headline.statusDetail).toBe("ready to start");
    expect(headline.refusal).toBeUndefined();
  });

  it("says why a stored selection fell back to the profile default", () => {
    const headline = missionHeadline(fromDrone(mission({
      active_spec_id: "inspection-production",
      specification: {
        catalog_id: "inspection-production",
        default_catalog_id: "inspection-production",
        catalog_ready: true,
        selection_source: "fallback",
        selection_note: "the stored mission selection field-hover changed since it was selected; the profile default runs",
        selection_persisted: true,
      },
    })));
    expect(headline.selected).toBe("inspection-production");
    expect(headline.selectionTone).toBe("warning");
    expect(headline.selectionDetail).toContain("field-hover changed since it was selected");
  });

  it("warns when the selection is not stored on the aircraft", () => {
    const headline = missionHeadline(fromDrone(mission({
      specification: { catalog_id: "field-hover", catalog_ready: true, selection_source: "selected", selection_persisted: false, selection_note: "the selection is applied but not stored" },
    })));
    expect(headline.selectionTone).toBe("warning");
    expect(headline.selectionDetail).toBe("the selection is applied but not stored");
  });

  it("shows a running mission with its mode", () => {
    const headline = missionHeadline(fromDrone(mission({
      mission_state: "active",
      modes: [{ mode_key: "field_hover", display_name: "Field Hover", registered: true, active: true, tree_running: true, tree_finished: false, freshness: "fresh" }],
    })));
    expect(headline.status).toBe("running");
    expect(headline.statusDetail).toBe("Field Hover");
    expect(headline.statusTone).toBe("info");
  });

  it("says how a mission ended: its tree's outcome, or PX4 taking over", () => {
    const failed = missionHeadline(fromDrone(mission({
      modes: [{ mode_key: "field_hover", display_name: "Field Hover", registered: true, active: false, tree_running: false, tree_finished: true, tree_success: false, freshness: "fresh" }],
    })));
    expect(failed.status).toBe("ended");
    expect(failed.statusDetail).toBe("Field Hover failed");
    expect(failed.statusTone).toBe("danger");

    const exited = missionHeadline(fromDrone(mission({ latest: { exit_reason: "operator mode change", activation_rejections: [] } })));
    expect(exited.status).toBe("ended");
    expect(exited.statusDetail).toBe("PX4 took over: operator mode change");
    expect(exited.statusTone).toBe("warning");
  });

  it("shows a cancelled mission start briefly", () => {
    const at = "2026-12-14T10:23:05Z";
    const state = fromDrone(mission({ latest: { start_cancelled_at: at, start_cancelled_elapsed_s: 0.6, activation_rejections: [] } }));
    const shown = missionHeadline(state, Date.parse(at) + 3_000);
    expect(shown.status).toBe("start cancelled");
    expect(shown.statusDetail).toMatch(/^PX4 left the mission mode after 0\.6 s of the hold at .+; no mission started$/);
    expect(shown.statusTone).toBe("warning");

    const later = missionHeadline(state, Date.parse(at) + 60_000);
    expect(later.status).toBe("idle");
  });

  it("shows the last refused selection with its reason, before any start refusal", () => {
    const headline = missionHeadline(fromDrone(mission({
      latest: { activation_rejections: ["system is not running"] },
      specification: {
        catalog_id: "field-hover",
        catalog_ready: true,
        selection_source: "restored",
        last_selection_refusal: "mission selection refused: PX4 reports the vehicle armed",
      },
    })));
    expect(headline.refusal).toEqual({ kind: "selection", text: "Selection refused: mission selection refused: PX4 reports the vehicle armed" });
  });

  it("shows why a start would be refused now", () => {
    const headline = missionHeadline(fromDrone(mission({ latest: { activation_rejections: ["system is not running", "required mission modes are not registered"] } })));
    expect(headline.refusal).toEqual({ kind: "start", text: "Start refused now: system is not running (+1 more)" });
  });

  it("claims nothing from stale mission status", () => {
    const headline = missionHeadline(fromDrone(mission({ freshness: "stale" })));
    expect(headline.status).toBe("unknown");
    expect(headline.selectionTone).toBe("unknown");
    expect(headline.refusal).toBeUndefined();
  });
});

describe("MissionHeader in the shell", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    globalThis.history.replaceState(null, "", pathForPage("dashboard"));
  });
  afterEach(() => {
    globalThis.history.replaceState(null, "", "/");
  });

  it("is on every page and opens the Mission page", () => {
    const state = fromDrone(mission());
    render(<AppShell state={state} onHold={async () => ({ request_id: "h", command_id: "px4.hold", accepted: true })} onCancelOperation={async () => ({ request_id: "c", command_id: "custom_operation.cancel", accepted: true })} />);
    const nav = screen.getByRole("complementary", { name: "Operator pages" });
    for (const label of ["Dashboard", "Payload", "Configuration", "Flight data", "Logs", "Runtime", "Mission"]) {
      fireEvent.click(within(nav).getByRole("button", { name: label }));
      const header = screen.getByRole("region", { name: "Selected mission and mission status" });
      expect(within(header).getByTestId("mission-header-selected")).toHaveTextContent("field-hover");
    }
    fireEvent.click(within(nav).getByRole("button", { name: "Logs" }));
    fireEvent.click(screen.getByRole("button", { name: "Open the Mission page" }));
    expect(screen.getByRole("heading", { level: 2, name: "Mission" })).toBeInTheDocument();
  });

  it("reads the selection from the drone after a reload and stores none in the browser", () => {
    // A reload: a fresh shell with no local state; only the drone's report counts.
    const first = render(<MissionHeader state={fromDrone(mission())} onOpenMission={() => undefined} />);
    first.unmount();
    render(<MissionHeader state={fromDrone(mission({
      active_spec_id: "field-cycle",
      specification: { catalog_id: "field-cycle", catalog_ready: true, selection_source: "selected", selection_persisted: true },
    }))} onOpenMission={() => undefined} />);
    expect(screen.getByTestId("mission-header-selected")).toHaveTextContent("field-cycle");
    expect(screen.getByText("selected by an operator, stored on the aircraft")).toBeInTheDocument();
    const stored = [...Object.keys(window.localStorage), ...Object.keys(window.sessionStorage)];
    expect(stored.filter((key) => /catalog|selection|selected/i.test(key))).toEqual([]);
  });

  it("raises a refused selection as an alert", () => {
    render(<MissionHeader state={fromDrone(mission({
      specification: { catalog_id: "field-hover", catalog_ready: true, selection_source: "restored", last_selection_refusal: "mission selection refused: PX4 reports the vehicle in the air" },
    }))} onOpenMission={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent("PX4 reports the vehicle in the air");
  });
});
