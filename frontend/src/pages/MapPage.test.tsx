import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { MapState } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";
import { Dashboard } from "./Dashboard";
import { MapPage } from "./MapPage";

function combinedMap(): MapState {
  return {
    source_label: "runtime_ros_map_sources",
    source_availability: "available",
    freshness: "fresh",
    active_projection: "powerline_orthogonal",
    frame: {
      status: "available",
      reference_source: "stored_overview",
      projection: "powerline_orthogonal",
    },
    stored_overview_conductors: [
      {
        conductor_id: "stored-a",
        source: "stored_overview",
        source_status: "available",
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
      },
    ],
    live_conductors: [
      {
        conductor_id: "live-a",
        source: "live_perception",
        source_status: "available",
        points: [
          { x: 1, y: 1 },
          { x: 9, y: 1 },
        ],
      },
    ],
    drone_pose: { projection: "powerline_orthogonal", position: { x: 5, y: 3 }, yaw_degrees: 90, altitude_m: 2 },
    target_state: { target_id: "target-1", label: "Target", position: { x: 8, y: 2 }, status: "available" },
    target_history: [
      { x: 6, y: 2 },
      { x: 8, y: 2 },
    ],
    trajectory: { label: "trajectory", source_status: "available", points: [{ x: 0, y: -1 }, { x: 5, y: 3 }] },
    drone_trail: { label: "drone_trail", source_status: "available", points: [{ x: 3, y: 2 }, { x: 5, y: 3 }] },
    auto_fit_bounds: { min_x: -1, min_y: -2, max_x: 11, max_y: 4 },
    top_down_stored_overview_conductors: [{ conductor_id: "stored-a", source: "stored_overview", source_status: "available", points: [{ x: 20, y: 40 }] }],
    top_down_live_conductors: [{ conductor_id: "live-a", source: "live_perception", source_status: "available", points: [{ x: 21, y: 41 }] }],
    top_down_drone_pose: { projection: "top_down", position: { x: 24, y: 43 }, altitude_m: 3 },
    top_down_target_state: { target_id: "target-1", label: "Target", position: { x: 28, y: 42 }, status: "available" },
    top_down_target_history: [{ x: 26, y: 42 }, { x: 28, y: 42 }],
    top_down_trajectory: { label: "trajectory", source_status: "available", points: [{ x: 20, y: 39 }, { x: 24, y: 43 }] },
    top_down_drone_trail: { label: "drone_trail", source_status: "available", points: [{ x: 23, y: 42 }, { x: 24, y: 43 }] },
    top_down_auto_fit_bounds: { min_x: 19, min_y: 38, max_x: 31, max_y: 45 },
    pylon_endpoints: [
      { pylon_id: 1, label: "pylon 1", position: { x: 20, y: 40 }, source_status: "available" },
      { pylon_id: 2, label: "pylon 2", position: { x: 30, y: 40 }, source_status: "available" },
    ],
    inferred_corridor: { label: "inferred corridor direction", source_status: "available", points: [{ x: 20, y: 40 }, { x: 30, y: 40 }] },
    capture_preview: { target_id: "pylon-capture-preview", label: "pylon capture preview", position: { x: 24, y: 43 }, status: "available" },
    transport: {
      serialized_bytes: 4096,
      geometry_point_count: 24,
      publish_rate_limit_hz: 10,
      estimated_max_kbps: 327.7,
      live_source_age_ms: 120,
      drone_pose_age_ms: 80,
      stale_after_ms: 2000,
    },
  };
}

function singlePointStoredMap(): MapState {
  const map = combinedMap();
  return {
    ...map,
    stored_overview_conductors: [
      {
        conductor_id: "stored-single-point",
        source: "stored_overview",
        source_status: "available",
        points: [{ x: 0, y: 0 }],
      },
    ],
  };
}

function stoppedPerceptionMap(): MapState {
  const map = combinedMap();
  return {
    ...map,
    live_conductors: [
      {
        conductor_id: "live-stale",
        source: "live_perception",
        source_status: "stale",
        points: [{ x: 1, y: 1 }],
      },
    ],
    trajectory: { label: "trajectory", source_status: "missing", points: [{ x: 0, y: -1 }] },
    drone_trail: { label: "drone_trail", source_status: "stale", points: [{ x: 3, y: 2 }] },
    target_state: { target_id: "target-1", label: "Target", position: { x: 8, y: 2 }, status: "stale" },
  };
}

function emptyMap(): MapState {
  return {
    source_availability: "unknown",
    freshness: "unknown",
    degraded_reason: "no runtime map sources have been received",
    frame: {
      status: "missing",
      reason: "no powerline reference",
    },
    live_conductors: [],
    stored_overview_conductors: [],
    target_history: [],
  };
}

function state(): RuntimeStoreState {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    domains: {},
    events: [],
    command_results: [],
    connection: {
      connected: true,
      stale: false,
      reconnect_attempt: 0,
      next_reconnect_delay_ms: null,
      commands_disabled_reason: null,
    },
  };
}

describe("MapPage", () => {
  it("shows a degraded no-reference state when map sources are missing", () => {
    render(<MapPage mapState={emptyMap()} />);

    expect(screen.getByText(/No-reference degraded state/)).toHaveTextContent("no runtime map sources have been received");
    expect(screen.getByText(/No powerline reference/)).toBeInTheDocument();
  });

  it("draws the top-down world x/y view instead of power-line offsets when there is no power line", () => {
    const noPowerline: MapState = {
      ...emptyMap(),
      source_availability: "degraded",
      freshness: "fresh",
      active_projection: "powerline_orthogonal",
      drone_pose: { projection: "top_down", position: { x: 3, y: 4 }, altitude_m: 2 },
      top_down_drone_pose: { projection: "top_down", position: { x: 3, y: 4 }, altitude_m: 2 },
      top_down_auto_fit_bounds: { min_x: 2, min_y: 3, max_x: 4, max_y: 5 },
    };
    render(<MapPage mapState={noPowerline} />);

    const map = screen.getByRole("img", { name: "top_down map" });
    expect(map.closest("figure")).toHaveAttribute("data-projection", "top_down");
    expect(map).toHaveTextContent("World x (m)");
    expect(map).toHaveTextContent("World y (m)");
    expect(map).not.toHaveTextContent("Lateral offset");
    expect(map).not.toHaveTextContent("Vertical offset");
    expect(map.querySelector("desc")).toHaveTextContent("x and y in the world frame, in metres");
    expect(screen.getByTestId("map-marker-drone")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "powerline_orthogonal map" })).not.toBeInTheDocument();
  });

  it("keeps the power-line view with lateral and vertical offsets when a power line exists", () => {
    render(<MapPage mapState={combinedMap()} />);

    const map = screen.getByRole("img", { name: "powerline_orthogonal map" });
    expect(map).toHaveTextContent("Lateral offset (m)");
    expect(map).toHaveTextContent("Vertical offset (m)");
    expect(map).not.toHaveTextContent("World x");
    expect(map.querySelector("desc")).toHaveTextContent("Lateral offset and vertical offset in metres.");

    fireEvent.click(screen.getByRole("button", { name: "Top-down" }));
    const topDown = screen.getByRole("img", { name: "top_down map" });
    expect(topDown).toHaveTextContent("World x (m)");
    expect(topDown).toHaveTextContent("World y (m)");
  });

  it("renders stored overview, live perception, drone trail, target history, trajectory, and labels by default", () => {
    render(<MapPage mapState={combinedMap()} />);

    expect(screen.getByTestId("map-layer-stored")).toBeInTheDocument();
    expect(screen.getByTestId("map-layer-stored").tagName.toLowerCase()).toBe("circle");
    expect(screen.getByTestId("map-layer-live")).toBeInTheDocument();
    expect(screen.getByTestId("map-layer-live").tagName.toLowerCase()).toBe("circle");
    expect(screen.getByTestId("map-layer-drone-trail")).toBeInTheDocument();
    expect(screen.getByTestId("map-layer-target-history")).toBeInTheDocument();
    expect(screen.getByTestId("map-layer-trajectory")).toBeInTheDocument();
    expect(screen.getByTestId("map-labels")).toBeInTheDocument();
    expect(screen.getByTestId("map-legend")).toHaveTextContent("stored");
    expect(screen.getByTestId("map-legend")).toHaveTextContent("live");
    expect(screen.getByTestId("map-legend")).toHaveTextContent("target");
  });

  it("renders single-point stored overview conductors as visible point markers", () => {
    render(<MapPage mapState={singlePointStoredMap()} />);

    const stored = screen.getByTestId("map-layer-stored");
    expect(stored.tagName.toLowerCase()).toBe("circle");
    expect(stored).toHaveAttribute("r", "6");
  });

  it("shows stale map data with stale styling instead of presenting frozen data as current", () => {
    render(<MapPage mapState={stoppedPerceptionMap()} />);

    expect(screen.getByTestId("map-layer-stored")).toBeInTheDocument();
    expect(screen.getByTestId("map-layer-live")).toHaveClass("map-source--stale");
    expect(screen.queryByTestId("map-layer-trajectory")).not.toBeInTheDocument();
    expect(screen.getByTestId("map-layer-drone-trail")).toHaveClass("map-source--stale");
    expect(screen.getByTestId("map-marker-target")).toHaveClass("map-source--stale");
    expect(screen.getByText(/STALE: live geometry/)).toBeInTheDocument();
    expect(screen.getByTestId("map-legend")).toHaveTextContent("stored");
    expect(screen.getByTestId("map-legend")).toHaveTextContent("live");
    expect(screen.getByTestId("map-legend")).toHaveTextContent("target");
  });

  it("supports layer toggles and hides labels to avoid clutter", () => {
    render(<MapPage mapState={combinedMap()} />);

    fireEvent.click(screen.getByLabelText("Stored overview"));
    fireEvent.click(screen.getByLabelText("Labels"));

    expect(screen.queryByTestId("map-layer-stored")).not.toBeInTheDocument();
    expect(screen.queryByTestId("map-labels")).not.toBeInTheDocument();
    expect(screen.getByTestId("map-layer-live")).toBeInTheDocument();
  });

  it("supports projection and side-by-side views", () => {
    render(<MapPage mapState={combinedMap()} />);

    fireEvent.click(screen.getByRole("button", { name: "Top-down" }));
    expect(screen.getByRole("img", { name: "top_down map" })).toBeInTheDocument();
    expect(screen.getByTestId("map-marker-pylon-1")).toBeInTheDocument();
    expect(screen.getByTestId("map-marker-pylon-2")).toBeInTheDocument();
    expect(screen.getByTestId("map-layer-corridor")).toBeInTheDocument();
    expect(screen.getByTestId("map-marker-capture-preview")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Side-by-side" }));
    expect(screen.getByRole("img", { name: "powerline_orthogonal map" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "top_down map" })).toBeInTheDocument();
  });

  it("manual pan and zoom disable auto-fit until recenter", () => {
    render(<MapPage mapState={combinedMap()} />);

    expect(screen.getByText("auto-fit on")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pan" }));
    expect(screen.getByText("manual pan/zoom")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recenter/auto-fit" }));
    expect(screen.getByText("auto-fit on")).toBeInTheDocument();
  });

  it("adds a compact diagnostic map to the dashboard", () => {
    render(<Dashboard state={state()} mapState={combinedMap()} />);

    expect(screen.getByRole("heading", { name: "Map" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "powerline_orthogonal map" })).toBeInTheDocument();
  });

  it("shows compact typed geometry transport age, size, rate, and link budget", () => {
    render(<MapPage mapState={combinedMap()} />);

    const diagnostics = screen.getByLabelText("Geometry transport diagnostics");
    expect(diagnostics).toHaveTextContent("120 ms");
    expect(diagnostics).toHaveTextContent("4.0 KiB");
    expect(diagnostics).toHaveTextContent("24");
    expect(diagnostics).toHaveTextContent("10.0 Hz");
    expect(diagnostics).toHaveTextContent("327.7 kbps");
    expect(screen.queryByText(/Camera\/Video/)).not.toBeInTheDocument();
  });
});
