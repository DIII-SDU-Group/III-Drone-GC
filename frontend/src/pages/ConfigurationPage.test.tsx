import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConfigurationManifest } from "../generated/contracts";
import type { RuntimeStoreState } from "../state";
import { ConfigurationPage } from "./ConfigurationPage";

function state(overrides: Partial<RuntimeStoreState> = {}): RuntimeStoreState {
  return {
    generated_at: "2026-05-27T18:00:00Z",
    domains: {
      system: { active: true, booted: true, freshness: "fresh" },
      mission: { mission_state: "idle", latest: {}, freshness: "fresh" },
      operation: { status: "idle", latest: {}, freshness: "fresh" },
      configuration: {
        active_snapshot_id: "tracked/default.yaml",
        pending_edits: false,
        unsaved: false,
        non_default: false,
        freshness: "fresh",
        latest: {
          permissions: { writes_allowed: true, write_rejections: [] },
          manifest: {
            status: {
              configuration_server_available: true,
              pending_edits: false,
              unsaved: false,
              non_default: false,
              loaded_snapshot_id: "tracked/default.yaml",
              default_snapshot_id: "tracked/default.yaml",
              badges: [],
              pending_restart: false,
              pending_constant_names: [],
            },
            available_snapshots: [
              { snapshot_id: "tracked/default.yaml", label: "default", is_default: true, is_loaded: true },
              { snapshot_id: "snapshots/tuned.yaml", label: "tuned", is_default: false, is_loaded: false },
            ],
            nodes: [
              {
                node_id: "controller",
                label: "Controller",
                groups: [
                  {
                    group_id: "gains",
                    label: "Control gains",
                    node_id: "controller",
                    parameters: [
                      {
                        node_id: "controller",
                        group_id: "gains",
                        name: "/control/gains/p",
                        value_type: "float",
                        current_value: 1.2,
                        loaded_value: 1.2,
                        default_value: 1.0,
                        description: "P gain",
                        constraints: { minimum: 0, maximum: 10, step: 0.1 },
                        restart_required: "none",
                      },
                      {
                        node_id: "controller",
                        group_id: "gains",
                        name: "/control/static_frame",
                        value_type: "string",
                        current_value: "map",
                        loaded_value: "map",
                        default_value: "map",
                        description: "Frame id",
                        restart_required: "node",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
    },
    events: [],
    command_results: [],
    connection: {
      connected: true,
      stale: false,
      reconnect_attempt: 0,
      next_reconnect_delay_ms: null,
      commands_disabled_reason: null,
    },
    ...overrides,
  };
}

function accepted(command_id = "configuration.apply") {
  return {
    request_id: `${command_id}-1`,
    command_id,
    accepted: true,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ConfigurationPage", () => {
  it("shows all filtered parameters in a scroll region without pagination", () => {
    render(<ConfigurationPage state={state()} dispatchCommand={vi.fn()} />);

    expect(screen.getByLabelText("Parameter table scroll region")).toBeInTheDocument();
    expect(screen.getByLabelText("Parameter result count")).toHaveTextContent("2 of 2 parameters");
    expect(screen.queryByLabelText("Parameter pages")).not.toBeInTheDocument();
    expect(screen.queryByText("Rows")).not.toBeInTheDocument();
  });

  it("renders a structured manifest browser with search filtering and no raw text editor", () => {
    render(<ConfigurationPage state={state()} dispatchCommand={vi.fn()} />);

    expect(screen.getAllByText("Controller").length).toBeGreaterThan(0);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByLabelText("/control/gains/p")).toHaveValue(1.2);
    expect(screen.getByLabelText("/control/static_frame")).toHaveValue("map");
    expect(document.querySelector("textarea")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "static" } });

    expect(screen.queryByLabelText("/control/gains/p")).not.toBeInTheDocument();
    expect(screen.getByLabelText("/control/static_frame")).toBeInTheDocument();
  });

  it("stages edits locally until per-parameter apply", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue(accepted());
    render(<ConfigurationPage state={state()} dispatchCommand={dispatchCommand} />);
    const row = screen.getByText("/control/gains/p").closest("tr");
    expect(row).not.toBeNull();

    fireEvent.change(within(row as HTMLElement).getByLabelText("/control/gains/p"), { target: { value: "2.5" } });

    expect(screen.getByText("1 frontend-only edit staged.")).toBeInTheDocument();
    expect(dispatchCommand).not.toHaveBeenCalled();

    fireEvent.click(within(row as HTMLElement).getByRole("button", { name: "Apply" }));

    expect(dispatchCommand).toHaveBeenCalledWith("configuration.apply", {
      edits: [{ node_id: "controller", name: "/control/gains/p", value: 2.5 }],
      expected_revision: 0,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("1 parameter edit applied");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("edits a float whose value is whole as a float (matching_line_max_dist to 3.0)", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue(accepted());
    const withWholeFloat = state();
    const manifest = withWholeFloat.domains.configuration!.latest!.manifest as ConfigurationManifest;
    manifest.nodes![0].groups![0].parameters!.push(
      {
        node_id: "controller",
        group_id: "gains",
        name: "/perception/pl_mapper/matching_line_max_dist",
        value_type: "float",
        current_value: 2,
        loaded_value: 2,
        default_value: 2,
        constraints: { minimum: 0.1 },
        restart_required: "none",
      },
      {
        node_id: "controller",
        group_id: "gains",
        name: "/control/weights",
        value_type: "float_array",
        current_value: [1, 2],
        loaded_value: [1, 2],
        default_value: [1, 2],
        restart_required: "none",
      },
    );
    render(<ConfigurationPage state={withWholeFloat} dispatchCommand={dispatchCommand} />);
    const input = screen.getByLabelText("/perception/pl_mapper/matching_line_max_dist") as HTMLInputElement;
    const row = input.closest("tr") as HTMLElement;

    expect(input.value).toBe("2.0");
    expect(input).toHaveAttribute("type", "number");
    // Not whole steps from the 0.1 minimum: 3.0 is a valid value.
    expect(input).toHaveAttribute("step", "any");
    expect((screen.getByLabelText("/control/weights") as HTMLInputElement).value).toBe("1.0, 2.0");

    fireEvent.change(input, { target: { value: "3.0" } });
    expect(input.validity.valid).toBe(true);
    expect(within(row).queryByText(/must be/)).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Apply" }));

    expect(dispatchCommand).toHaveBeenCalledWith("configuration.apply", {
      edits: [{ node_id: "controller", name: "/perception/pl_mapper/matching_line_max_dist", value: 3 }],
      expected_revision: 0,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("1 parameter edit applied");
  });

  it("edits a bool array as booleans", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue(accepted());
    const withFlags = state();
    const manifest = withFlags.domains.configuration!.latest!.manifest as ConfigurationManifest;
    manifest.nodes![0].groups![0].parameters!.push({
      node_id: "controller",
      group_id: "gains",
      name: "/control/axis_enabled",
      value_type: "bool_array",
      current_value: [true, false, true],
      loaded_value: [true, false, true],
      default_value: [true, false, true],
      restart_required: "none",
    });
    render(<ConfigurationPage state={withFlags} dispatchCommand={dispatchCommand} />);
    const input = screen.getByLabelText("/control/axis_enabled") as HTMLInputElement;
    const row = input.closest("tr") as HTMLElement;

    expect(input.value).toBe("true, false, true");
    expect(within(row).getByText("bool_array")).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "true, yes" } });
    expect(row.querySelector("p.control-reason")).toHaveTextContent("Array must contain only true or false.");
    expect(within(row).getByRole("button", { name: "Apply" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "false, False, TRUE" } });
    fireEvent.click(within(row).getByRole("button", { name: "Apply" }));

    expect(dispatchCommand).toHaveBeenCalledWith("configuration.apply", {
      edits: [{ node_id: "controller", name: "/control/axis_enabled", value: [false, false, true] }],
      expected_revision: 0,
    });
    expect(await screen.findByRole("status")).toHaveTextContent("1 parameter edit applied");
  });

  it("refuses a decimal for an integer parameter", () => {
    const withInteger = state();
    const manifest = withInteger.domains.configuration!.latest!.manifest as ConfigurationManifest;
    manifest.nodes![0].groups![0].parameters!.push({
      node_id: "controller",
      group_id: "gains",
      name: "/control/window",
      value_type: "integer",
      current_value: 4,
      loaded_value: 4,
      default_value: 4,
      restart_required: "none",
    });
    render(<ConfigurationPage state={withInteger} dispatchCommand={vi.fn()} />);
    const input = screen.getByLabelText("/control/window");
    const row = input.closest("tr") as HTMLElement;

    expect(input).toHaveAttribute("step", "1");
    fireEvent.change(input, { target: { value: "4.5" } });

    expect(row.querySelector("p.control-reason")).toHaveTextContent("Value must be an integer.");
    expect(within(row).getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("says which applied values wait for their node because the stack is stopped", async () => {
    const summary = "1 saved and taken when their node starts (no running node declares /control/gains/p)";
    const dispatchCommand = vi.fn().mockResolvedValue({ ...accepted(), message: summary });
    render(<ConfigurationPage state={state()} dispatchCommand={dispatchCommand} />);
    const row = screen.getByText("/control/gains/p").closest("tr") as HTMLElement;

    fireEvent.change(within(row).getByLabelText("/control/gains/p"), { target: { value: "2.5" } });
    fireEvent.click(within(row).getByRole("button", { name: "Apply" }));

    expect(await screen.findByRole("status")).toHaveTextContent(summary);
  });

  it("validates staged edits and supports batch reset", () => {
    render(<ConfigurationPage state={state()} dispatchCommand={vi.fn()} />);
    const row = screen.getByText("/control/gains/p").closest("tr");
    expect(row).not.toBeNull();

    fireEvent.change(within(row as HTMLElement).getByLabelText("/control/gains/p"), { target: { value: "-1" } });

    expect(screen.getAllByText("Value must be at least 0.").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Apply all" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Reset all" }));

    expect(screen.getByText("0 frontend-only edits staged.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply all" })).toBeDisabled();
  });

  it("uses Pending edits, Unsaved, and Non-default badge precedence", () => {
    const manifestState = state();
    const manifest = manifestState.domains.configuration?.latest?.manifest as {
      status: { unsaved: boolean; non_default: boolean };
    };
    manifest.status.unsaved = true;
    manifest.status.non_default = true;

    render(<ConfigurationPage state={manifestState} dispatchCommand={vi.fn()} />);

    expect(screen.getAllByText("Unsaved").length).toBeGreaterThan(0);
    expect(screen.getAllByText("yes").length).toBeGreaterThan(0);
  });

  it("saves new snapshots immediately and requires explicit overwrite confirmation", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue(accepted("configuration.snapshot.save"));
    render(<ConfigurationPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.change(screen.getByLabelText("Snapshot label"), { target: { value: "operator" } });
    fireEvent.click(screen.getByRole("button", { name: "Save snapshot" }));

    expect(dispatchCommand).toHaveBeenCalledWith("configuration.snapshot.save", { label: "operator" });
    expect(await screen.findByRole("status")).toHaveTextContent("Snapshot operator saved");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Snapshot label"), { target: { value: "default" } });
    fireEvent.click(screen.getByRole("button", { name: "Save snapshot" }));

    expect(await screen.findByText("Overwrite existing snapshot tracked/default.yaml?")).toBeInTheDocument();
    expect(dispatchCommand).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Confirm overwrite" }));

    expect(dispatchCommand).toHaveBeenCalledWith("configuration.snapshot.save", {
      label: "default",
      overwrite_snapshot_id: "tracked/default.yaml",
    });
  });

  it("downloads a snapshot's YAML from the runtime under its file name", async () => {
    const content = "/**:\n  ros__parameters:\n    /control/example: 1.0\n";
    const dispatchCommand = vi.fn().mockResolvedValue({
      ...accepted("configuration.snapshot.download"),
      result: { snapshot: { snapshot_id: "snapshots/tuned.yaml", content, content_sha256: "sha" } },
    });
    const blobs: Blob[] = [];
    const savedFileNames: string[] = [];
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return "blob:snapshot";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      savedFileNames.push(this.download);
    });
    try {
      render(<ConfigurationPage state={state()} dispatchCommand={dispatchCommand} />);

      expect(screen.queryByText("Capture on GC host")).not.toBeInTheDocument();
      fireEvent.click(screen.getAllByRole("button", { name: "Download" })[1]);

      await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      expect(dispatchCommand).toHaveBeenCalledWith("configuration.snapshot.download", { snapshot_id: "snapshots/tuned.yaml" });
      expect(savedFileNames).toEqual(["tuned.yaml"]);
      expect(blobs[0].type).toBe("application/x-yaml");
      expect(await blobs[0].text()).toBe(content);
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
    }
  });

  it("reports a snapshot download without YAML content instead of saving a file", async () => {
    const dispatchCommand = vi.fn().mockResolvedValue(accepted("configuration.snapshot.download"));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    try {
      render(<ConfigurationPage state={state()} dispatchCommand={dispatchCommand} />);

      fireEvent.click(screen.getAllByRole("button", { name: "Download" })[0]);

      expect(await screen.findByText(/returned no YAML content/)).toBeInTheDocument();
      expect(click).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
    }
  });

  it("keeps load and set-default press-and-hold", () => {
    vi.useFakeTimers();
    const dispatchCommand = vi.fn().mockResolvedValue(accepted("configuration.snapshot.load"));
    render(<ConfigurationPage state={state()} dispatchCommand={dispatchCommand} />);

    fireEvent.pointerDown(screen.getAllByRole("button", { name: "Load" })[1]);
    act(() => vi.advanceTimersByTime(1500));
    fireEvent.pointerUp(screen.getAllByRole("button", { name: "Load" })[1]);

    fireEvent.pointerDown(screen.getAllByRole("button", { name: "Set default" })[1]);
    act(() => vi.advanceTimersByTime(1500));
    fireEvent.pointerUp(screen.getAllByRole("button", { name: "Set default" })[1]);

    expect(dispatchCommand).toHaveBeenCalledWith("configuration.snapshot.load", { snapshot_id: "snapshots/tuned.yaml" });
    expect(dispatchCommand).toHaveBeenCalledWith("configuration.snapshot.set_default", { snapshot_id: "snapshots/tuned.yaml" });
    expect(screen.getByText("Setting a default while runtime is active affects the next load or restart.")).toBeInTheDocument();
  });

  it("disables snapshot writes in Mission mode while live values and snapshot downloads remain available", () => {
    const dispatchCommand = vi.fn();
    render(
      <ConfigurationPage
        state={state({ domains: { mission: { mission_state: "active", latest: {}, freshness: "fresh" }, configuration: state().domains.configuration } })}
        dispatchCommand={dispatchCommand}
      />,
    );

    expect(screen.getAllByText("configuration writes are disabled in Mission mode").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save snapshot" })).toBeDisabled();
    // Runtime-editable values stay editable (the server decides per parameter).
    expect(screen.getByText("Mission active: live tuning")).toBeInTheDocument();
    expect(screen.getByLabelText("/control/gains/p")).toBeEnabled();

    for (const download of screen.getAllByRole("button", { name: "Download" })) {
      expect(download).toBeEnabled();
    }
    expect(dispatchCommand).not.toHaveBeenCalled();
  });

  it("distinguishes active, local, and persisted constant values and links to Runtime", () => {
    const pending = state();
    const manifest = pending.domains.configuration?.latest?.manifest as ConfigurationManifest;
    manifest.status!.pending_restart = true;
    manifest.status!.pending_constant_names = ["/control/static_frame"];
    manifest.status!.pending_boot_values = { "/control/static_frame": "odom" };
    const parameter = manifest.nodes![0].groups![0].parameters![1];
    parameter.constant = true;
    parameter.active_value = "map";
    parameter.persisted_value = "odom";
    parameter.apply_allowed = true;
    const onOpenRuntime = vi.fn();

    render(
      <ConfigurationPage
        state={pending}
        dispatchCommand={vi.fn()}
        onOpenRuntime={onOpenRuntime}
      />,
    );

    expect(screen.getAllByText("Pending until III restarts").length).toBeGreaterThan(0);
    expect(screen.getByText(/read when III boots: Apply pending constants on the Runtime page restarts III cold/)).toBeInTheDocument();
    expect(screen.getByText(/active map → next odom/)).toBeInTheDocument();
    expect(screen.getAllByText("/control/static_frame").length).toBeGreaterThan(0);
    expect(screen.getByText("odom")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open Runtime" }));
    expect(onOpenRuntime).toHaveBeenCalledTimes(1);
  });

  it("surfaces a divergent configuration fault and does not add session controls", () => {
    const divergent = state();
    const manifest = divergent.domains.configuration?.latest?.manifest as ConfigurationManifest;
    manifest.status!.configuration_divergent = true;
    manifest.status!.divergent_observations = { "/control/gains/p": 1.7 };

    render(<ConfigurationPage state={divergent} dispatchCommand={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Configuration truth is divergent");
    expect(screen.queryByRole("button", { name: /session/i })).not.toBeInTheDocument();
  });

  it("shows mirror degradation without blocking target-durable tuning", () => {
    const degraded = state();
    const manifest = degraded.domains.configuration?.latest?.manifest as ConfigurationManifest;
    manifest.status!.mirror_state = "degraded";
    manifest.status!.tuning_revision = 7;

    render(<ConfigurationPage state={degraded} dispatchCommand={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent("GC revision mirror degraded");
    expect(screen.getByText("degraded; target at revision 7")).toBeInTheDocument();
    expect(screen.getByLabelText("/control/gains/p")).toBeEnabled();
    expect(screen.queryByRole("button", { name: /session/i })).not.toBeInTheDocument();
  });

  it("uses per-parameter server permission and exact rejection reason", () => {
    const blocked = state();
    const manifest = blocked.domains.configuration?.latest?.manifest as ConfigurationManifest;
    const parameter = manifest.nodes![0].groups![0].parameters![0];
    parameter.apply_allowed = false;
    parameter.apply_rejection_reasons = ["live parameters require PX4 Hold or a disarmed and landed aircraft"];

    render(<ConfigurationPage state={blocked} dispatchCommand={vi.fn()} />);

    expect(screen.getByLabelText("/control/gains/p")).toBeDisabled();
    expect(screen.getByText("live parameters require PX4 Hold or a disarmed and landed aircraft")).toBeInTheDocument();
  });
});
