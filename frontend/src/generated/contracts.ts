// GENERATED FILE - DO NOT EDIT MANUALLY.
// Source: III-Drone-Contracts Pydantic models.
/* eslint-disable */


export interface ApiCompatibility {
  api_version?: string;
  min_client_version?: string | null;
  schema_revision?: string;
}

export interface ApiError {
  code: ErrorCode;
  message: string;
  request_id?: string | null;
  command_id?: string | null;
  details?: Record<string, unknown>;
  timestamp?: string;
}

export interface BatteryPolicyState {
  level?: "normal" | "low" | "critical" | "unknown";
  recharge_imminent?: boolean | null;
  recharge_threshold_value?: number | null;
  recharge_threshold_unit?: string;
  recharge_threshold_source?: string;
  debounce_seconds?: number | null;
  endurance_seconds?: number | null;
  endurance_detail?: string;
  automatic_policy_onboard?: boolean;
}

export interface Bounds2D {
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
}

export interface CommandRejection {
  code: ErrorCode;
  message: string;
  request_id?: string | null;
  command_id?: string | null;
  details?: Record<string, unknown>;
  timestamp?: string;
  retryable?: boolean;
  degraded_reason?: string | null;
  stale_reason?: string | null;
}

export interface CommandResultMessage {
  request_id: string;
  command_id: string;
  status: "accepted" | "running" | "succeeded" | "failed" | "rejected" | "cancelled";
  action_id?: string | null;
  result?: Record<string, unknown> | null;
  rejection?: CommandRejection | null;
  timestamp?: string;
}

export interface ConductorGeometry {
  conductor_id: string;
  points: Array<Point2D>;
  source: string;
  source_status?: MapSourceStatus;
  updated_at?: string | null;
}

export interface ConfigurationDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  active_snapshot_id?: string | null;
  pending_edits?: boolean;
  unsaved?: boolean;
  non_default?: boolean;
}

export interface ConfigurationStatus {
  configuration_server_available?: boolean;
  pending_edits?: boolean;
  unsaved?: boolean;
  non_default?: boolean;
  loaded_snapshot_id?: string | null;
  default_snapshot_id?: string | null;
  pending_restart?: boolean;
  pending_constant_names?: Array<string>;
  pending_boot_values?: Record<string, unknown>;
  tuning_session_id?: string | null;
  tuning_baseline_id?: string | null;
  tuning_target_id?: string | null;
  tuning_runtime_profile?: string | null;
  tuning_release_id?: string | null;
  tuning_workspace_id?: string | null;
  tuning_manifest_id?: string | null;
  tuning_revision?: number;
  tuning_journal_sequence?: number;
  tuning_journal_checksum?: string | null;
  tuning_created_at?: string | null;
  tuning_updated_at?: string | null;
  configuration_divergent?: boolean;
  divergent_observations?: Record<string, unknown>;
  mirror_state?: "not-required" | "degraded" | "current";
  mirror_ack_revision?: number | null;
  mirror_ack_sequence?: number | null;
  mirror_ack_checksum?: string | null;
  mirror_error?: string | null;
  badges?: Array<"Pending edits" | "Unsaved" | "Non-default" | "Restart required">;
}

export interface ControlDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  owner?: string;
  active_setpoint_owner?: string | null;
  transition_target?: string | null;
}

export type DomainName = "system" | "vehicle" | "control" | "mission" | "operation" | "perception" | "powerline" | "map" | "payload" | "configuration" | "simulation" | "flight_data" | "events";

export type ErrorCode = "authentication_required" | "forbidden" | "conflict" | "invalid_request" | "unsupported" | "profile_restricted" | "stale_state" | "degraded_state" | "handler_unavailable" | "internal_error";

export type EventSource = "runtime" | "gc_proxy" | "frontend" | "cli" | "ros";

export interface EventsDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  recent_events?: Array<OperatorEvent>;
}

export interface ExternalVisionState {
  ready?: boolean;
  freshness?: Freshness;
  degraded_reason?: string | null;
  relay_level?: "ok" | "warn" | "error" | "stale" | "unknown";
  relay_message?: string | null;
  relay_freshness?: Freshness;
  relay_timestamp?: string | null;
  relay_stale?: boolean | null;
  input_rate_hz?: number | null;
  output_rate_hz?: number | null;
  last_input_age_ms?: number | null;
  max_input_gap_ms?: number | null;
  lab_stamp_age_ms?: number | null;
  origin_sent?: boolean | null;
  rigid_body_id?: string | null;
  relay_calibrated?: boolean | null;
  relay_forwarding?: boolean | null;
  relay_calibration_message?: string | null;
  ev_pos_fused?: boolean | null;
  ev_hgt_fused?: boolean | null;
  ev_yaw_fused?: boolean | null;
  fusion_freshness?: Freshness;
  fusion_timestamp?: string | null;
  origin_valid?: boolean | null;
  origin_freshness?: Freshness;
  calibration?: OptiTrackCalibrationState | null;
}

export interface FlightDataDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  root?: string | null;
  profile?: string | null;
  flight?: FlightDataOpenFlight | null;
  recording?: FlightDataRecording | null;
  px4_link?: FlightDataPx4Link | null;
  px4_log?: FlightDataPx4Log | null;
  storage?: FlightDataStorage | null;
  px4_reboot?: FlightDataPx4Reboot | null;
  flights?: Array<FlightSummary>;
}

export interface FlightDataOpenFlight {
  id: string;
  dir?: string | null;
  started_at?: string | null;
  start_reason?: string | null;
  armed?: boolean | null;
  in_air?: boolean | null;
  takeoffs?: number;
  airborne_seconds?: number;
  missions?: Array<string>;
  mission_active?: boolean | null;
  mission_id?: string | null;
  custom_operation_active?: boolean | null;
  gripper_closed?: boolean | null;
  cut_hold?: "mission" | "gripper_on_cable" | null;
  flown?: boolean | null;
}

export interface FlightDataPx4Link {
  connected?: boolean | null;
  armed?: boolean | null;
  in_air?: boolean | null;
  landed_state?: string | null;
  error?: string | null;
}

export interface FlightDataPx4Log {
  state?: string;
  blocking?: boolean;
  file?: string | null;
  flight_id?: string | null;
  size_bytes?: number | null;
  progress?: number | null;
  eta_seconds?: number | null;
  pending_count?: number | null;
  pending_bytes?: number | null;
  missing_count?: number | null;
  unattributed_count?: number | null;
  request?: FlightDataPx4LogRequest | null;
  sd_card?: FlightDataPx4SdCard | null;
  at_risk?: Array<Record<string, unknown>>;
  warning?: string | null;
  last_listed_at?: string | null;
  last_pulled?: Record<string, unknown> | null;
  arming_lock?: Record<string, unknown> | null;
  last_error?: string | null;
  detail?: string | null;
}

export interface FlightDataPx4LogRequest {
  id?: string | null;
  flights?: Array<string>;
  state?: string | null;
  detail?: string | null;
  files?: Array<Record<string, unknown>>;
  done?: number;
  total?: number | null;
  error?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface FlightDataPx4Reboot {
  active?: boolean;
  state?: string;
  id?: number | null;
  requested_at?: string | null;
  forced?: boolean | null;
  overridden?: Array<string>;
  elapsed_seconds?: number | null;
  seconds?: number | null;
  link_dropped_after_seconds?: number | null;
  heartbeat_after_seconds?: number | null;
  parameters_after_seconds?: number | null;
  clock?: Record<string, unknown> | null;
  error?: string | null;
  detail?: string | null;
  timeout_seconds?: number | null;
  overdue?: boolean;
}

export interface FlightDataPx4SdCard {
  dirs_max?: number | null;
  free_bytes?: number | null;
  total_bytes?: number | null;
  log_count?: number | null;
  listed_bytes?: number | null;
  error?: string | null;
}

export interface FlightDataRecording {
  active?: boolean;
  pid?: number | null;
  bag_dir?: string | null;
  size_bytes?: number | null;
  topic_count?: number | null;
  started_at?: string | null;
  error?: string | null;
  blocked?: boolean;
}

export interface FlightDataStorage {
  used_bytes?: number | null;
  budget_bytes?: number | null;
  min_free_bytes?: number | null;
  free_bytes?: number | null;
  hard_floor_bytes?: number | null;
  keeps_unpulled?: boolean | null;
  unpulled_kept_count?: number;
  unpulled_kept_bytes?: number;
  recording_blocked?: boolean;
  warning_kind?: string | null;
  warning?: string | null;
}

export interface FlightPx4Log {
  file: string;
  size?: number | null;
  state?: string;
  listed?: string | null;
}

export interface FlightSegment {
  kind: "ground" | "airborne" | "mission" | "custom_operation";
  label: string;
  start?: string | null;
  end?: string | null;
  duration_seconds?: number | null;
  details?: Record<string, unknown>;
}

export interface FlightSummary {
  id: string;
  profile?: string | null;
  date?: string | null;
  path?: string | null;
  started_at?: string | null;
  start_reason?: string | null;
  ended_at?: string | null;
  end_reason?: string | null;
  open?: boolean;
  cut_off?: boolean;
  flown?: boolean | null;
  takeoffs?: number;
  airborne_seconds?: number;
  missions?: Array<string>;
  custom_operations?: number;
  px4_logs?: Array<FlightPx4Log>;
  rosbag_size_bytes?: number | null;
  size_bytes?: number | null;
}

export interface FlightTimelineEvent {
  t?: string | null;
  event: string;
  fields?: Record<string, unknown>;
}

export type Freshness = "fresh" | "stale" | "unknown";

export interface GenericDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  value?: Record<string, unknown>;
}

export interface InspectionPreflight {
  ready?: boolean;
  items?: Array<InspectionPreflightItem>;
  advisory_acknowledgement_policy?: "informational" | "explicit";
  generated_at?: string;
}

export interface InspectionPreflightItem {
  key: string;
  label: string;
  passed?: boolean;
  hard_gate?: boolean;
  source?: string;
  detail?: string | null;
  acknowledgement_required?: boolean;
}

export interface InspectionStartEligibility {
  source_timestamp?: string | null;
  evaluable?: boolean;
  eligible?: boolean;
  side?: "positive" | "negative" | "unknown";
  measured_lateral_clearance_m?: number | null;
  required_lateral_clearance_m?: number | null;
  between_pylons?: boolean;
  distance_from_start_boundary_m?: number | null;
  distance_to_end_boundary_m?: number | null;
  pylon_span_margin_m?: number | null;
  ingress_point_valid?: boolean;
  ingress_x?: number | null;
  ingress_y?: number | null;
  ingress_z?: number | null;
  failure_reasons?: Array<string>;
  freshness?: Freshness;
}

export interface LifecycleOperation {
  id: string;
  command: string;
  title: string;
  state: "queued" | "running" | "succeeded" | "failed";
  source?: string | null;
  parameters?: Record<string, unknown>;
  queued_behind?: string | null;
  queued_at?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  elapsed_s?: number | null;
  phases?: Array<string>;
  steps?: Array<LifecycleStep>;
  result?: string | null;
  error?: string | null;
  warnings?: Array<string>;
  seq?: number;
}

export interface LifecycleStep {
  id: string;
  label: string;
  phase?: string | null;
  entity?: string | null;
  state?: "pending" | "running" | "waiting" | "done" | "failed" | "skipped";
  detail?: string | null;
  started_at?: string | null;
  elapsed_s?: number | null;
}

export type MapProjection = "powerline_orthogonal" | "top_down";

export interface MapPylonEndpoint {
  pylon_id: number;
  position: Point2D;
  label: string;
  source_status?: MapSourceStatus;
  updated_at?: string | null;
}

export type MapSourceStatus = "available" | "stale" | "missing" | "degraded";

export interface MapTransportDiagnostics {
  serialized_bytes?: number;
  geometry_point_count?: number;
  publish_rate_limit_hz?: number;
  estimated_max_kbps?: number;
  live_source_age_ms?: number | null;
  drone_pose_age_ms?: number | null;
  stale_after_ms?: number;
}

export interface MissionDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  active_spec_id?: string | null;
  mission_state?: string;
  required_modes_registered?: boolean | null;
  modes?: Array<MissionModeRegistryEntry>;
  inspection_start_eligibility?: InspectionStartEligibility | null;
  specification?: MissionSpecificationIdentity;
  intents?: Array<MissionIntentStatus>;
  battery_policy?: BatteryPolicyState;
  operational_safety?: OperationalSafetyState;
  preflight?: InspectionPreflight;
}

export interface MissionIntentStatus {
  intent_key: string;
  label: string;
  service_name: string;
  flag_name: string;
  value?: boolean;
  sequence_id?: number;
  lifecycle?: "requested" | "acknowledged_onboard" | "effect_active" | "cleared" | "completed" | "rejected" | "timed_out";
  detail?: string | null;
  updated_at?: string | null;
}

export interface MissionModeRegistryEntry {
  mode_key: string;
  display_name: string;
  mode_id?: number | null;
  registered?: boolean;
  active?: boolean;
  tree_running?: boolean;
  tree_finished?: boolean;
  tree_success?: boolean | null;
  source_timestamp?: string | null;
  freshness?: Freshness;
  degraded_reason?: string | null;
}

export interface MissionSpecificationIdentity {
  catalog_id?: string | null;
  catalog_hash?: string | null;
  entry_hash?: string | null;
  specification_asset_id?: string | null;
  behavior_tree_asset_ids?: Array<string>;
  default_catalog_id?: string | null;
  classification?: "production" | "experimental" | "test" | "legacy" | "unknown";
  compatible_profiles?: Array<string>;
  active_profile?: string;
  temporary_override?: boolean;
  experimental?: boolean;
  experimental_warning?: string | null;
  catalog_ready?: boolean;
  load_error?: string | null;
  selection_source?: "default" | "selected" | "restored" | "fallback" | "unknown";
  selection_note?: string | null;
  selection_persisted?: boolean | null;
  last_selection_refusal?: string | null;
  last_selection_refusal_at?: string | null;
}

export interface OperationDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  active_operation_id?: string | null;
  active_operation_type?: string | null;
  status?: string;
}

export interface OperationalSafetyState {
  status?: "normal" | "safe_recovery" | "failsafe" | "mission_error" | "perception_loss" | "charging_failure" | "transition_timeout";
  summary?: string;
  operator_action?: string;
  stop_required?: boolean;
  source?: string;
  recent_context?: Array<Record<string, unknown>>;
}

export interface OperatorEvent {
  event_id: string;
  source: EventSource;
  category: string;
  severity?: "debug" | "info" | "warning" | "error" | "critical";
  message: string;
  request_id?: string | null;
  command_id?: string | null;
  domain?: DomainName | null;
  details?: Record<string, unknown>;
  timestamp?: string;
}

export interface OperatorStatePatch {
  domain: DomainName;
  state: SystemDomainState | VehicleDomainState | ControlDomainState | MissionDomainState | OperationDomainState | PerceptionDomainState | PowerlineDomainState | PayloadDomainState | ConfigurationDomainState | SimulationDomainState | FlightDataDomainState | EventsDomainState | GenericDomainState;
  patch_id?: string | null;
  generated_at?: string;
}

export interface OperatorStateSnapshot {
  compatibility?: ApiCompatibility;
  generated_at?: string;
  system?: SystemDomainState;
  vehicle?: VehicleDomainState;
  control?: ControlDomainState;
  mission?: MissionDomainState;
  operation?: OperationDomainState;
  perception?: PerceptionDomainState;
  powerline?: PowerlineDomainState;
  map?: GenericDomainState;
  payload?: PayloadDomainState;
  configuration?: ConfigurationDomainState;
  simulation?: SimulationDomainState;
  flight_data?: FlightDataDomainState;
  events?: EventsDomainState;
  command_results?: Array<CommandResultMessage>;
}

export interface OptiTrackCalibrationState {
  state?: "idle" | "collecting" | "succeeded" | "failed" | "cancelled" | "unknown";
  session_id?: string | null;
  message?: string | null;
  hint?: string | null;
  progress?: number | null;
  elapsed_s?: number | null;
  timeout_s?: number | null;
  rotation_deg?: number | null;
  axis_spread?: number | null;
  residual_deg?: number | null;
  uncertainty_deg?: number | null;
  lag_ms?: number | null;
  windows?: number | null;
  estimate_roll_deg?: number | null;
  estimate_pitch_deg?: number | null;
  estimate_yaw_deg?: number | null;
  result_roll_deg?: number | null;
  result_pitch_deg?: number | null;
  result_yaw_deg?: number | null;
  applied_roll_deg?: number | null;
  applied_pitch_deg?: number | null;
  applied_yaw_deg?: number | null;
  rigid_body_id?: number | null;
  calibration_file?: string | null;
  calibrated?: boolean | null;
  calibration_message?: string | null;
  calibrated_at?: string | null;
  calibration_source?: string | null;
  freshness?: Freshness;
  timestamp?: string | null;
  persisted?: boolean | null;
  persist_message?: string | null;
}

export interface OverviewCapture {
  format_version?: number;
  profile?: string;
  captured_at?: string | null;
  flight_id?: string;
  source?: string;
  capture_origin?: OverviewOrigin;
  gnss_fix_type?: number;
  gnss_fix?: string;
  gnss_eph_m?: number | null;
  gnss_epv_m?: number | null;
  position_eph_m?: number | null;
  position_epv_m?: number | null;
  dead_reckoning?: boolean;
  item_count?: number;
}

export interface OverviewOrigin {
  valid?: boolean;
  ref_timestamp_us?: number;
  ref_lat_deg?: number | null;
  ref_lon_deg?: number | null;
  ref_alt_m?: number | null;
}

export interface ParameterApplyResult {
  node_id: string;
  name: string;
  success: boolean;
  message?: string | null;
  applied_value?: unknown | null;
  persisted_value?: unknown | null;
  restart_required?: RestartRequired;
}

export interface ParameterConstraint {
  minimum?: number | number | null;
  maximum?: number | number | null;
  step?: number | number | null;
  minimum_expression?: string | null;
  maximum_expression?: string | null;
  step_expression?: string | null;
  choices?: Array<unknown> | null;
  regex?: string | null;
  unit?: string | null;
}

export interface ParameterDefinition {
  node_id: string;
  group_id: string;
  name: string;
  value_type: ParameterValueType;
  current_value: unknown;
  active_value?: unknown | null;
  persisted_value?: unknown | null;
  loaded_value?: unknown | null;
  default_value?: unknown | null;
  description?: string | null;
  constraints?: ParameterConstraint | null;
  restart_required?: RestartRequired;
  readonly?: boolean;
  constant?: boolean;
  apply_allowed?: boolean;
  apply_rejection_reasons?: Array<string>;
  reference?: string | null;
}

export interface ParameterEdit {
  node_id: string;
  name: string;
  value: unknown;
}

export interface ParameterGroup {
  group_id: string;
  label: string;
  node_id: string;
  description?: string | null;
  parameters?: Array<ParameterDefinition>;
}

export interface ParameterNode {
  node_id: string;
  label: string;
  groups?: Array<ParameterGroup>;
}

export type ParameterValueType = "bool" | "integer" | "float" | "string" | "string_array" | "integer_array" | "float_array" | "bool_array";

export interface PayloadDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  gripper_status?: string;
  charger_status?: string;
  battery_voltage?: number | null;
  charging_power?: number | null;
}

export interface PerceptionDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  pl_mapper_state?: string;
  pl_direction_status?: string;
  hough_status?: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3 {
  x?: number;
  y?: number;
  z?: number;
}

export interface PolylineLayer {
  label: string;
  points?: Array<Point2D>;
  source_status?: MapSourceStatus;
  updated_at?: string | null;
}

export interface PoseProjection {
  projection: MapProjection;
  position: Point2D;
  yaw_degrees?: number | null;
  altitude_m?: number | null;
}

export interface PowerlineDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  stored_overview_status?: string;
  live_perception_status?: string;
  pylon_overview?: PylonOverviewStatus;
  live_geometry?: PowerlineGeometry;
  stored_geometry?: PowerlineGeometry;
  stored_overview_source?: string;
  stored_overview_valid?: boolean;
  stored_overview_gnss_only?: boolean;
  stored_overview_profile?: string;
  stored_overview_world_origin?: OverviewOrigin;
  stored_overview_capture?: OverviewCapture | null;
  stored_overview_degraded_reason?: string | null;
  overview_capture_max_age_s?: number;
}

export interface PowerlineFrameStatus {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  projection?: MapProjection;
  status?: MapSourceStatus;
  reference_source?: string | null;
  reason?: string | null;
}

export interface PowerlineGeometry {
  lines?: Array<PowerlineLineGeometry>;
  projection_plane?: ProjectionPlane;
  source_timestamp?: string | null;
}

export interface PowerlineLineGeometry {
  id: number;
  position?: Point3;
  projected_position?: Point3;
  in_field_of_view?: boolean;
}

export interface ProfileCapabilities {
  profile?: string | null;
  payload_available?: boolean;
  perception_available?: boolean;
  overviews_available?: boolean;
  cable_intents_available?: boolean;
  simulation_available?: boolean;
  custom_operations?: Array<string> | null;
  disarmed_mission_activation?: boolean;
}

export interface ProjectionPlane {
  point?: Point3;
  normal?: Point3;
}

export interface PylonEndpoint {
  id: number;
  x: number;
  y: number;
}

export interface PylonOverviewStatus {
  valid?: boolean;
  pylon_count?: number;
  pylon_ids?: Array<number>;
  frame_id?: string;
  pylons?: Array<PylonEndpoint>;
  overview_in_frame?: boolean;
  overview_gnss_only?: boolean;
  overview_source?: string;
  persistence_file_present?: boolean;
  source_timestamp?: string | null;
  freshness?: Freshness;
  degraded_reason?: string | null;
  profile?: string;
  world_origin?: OverviewOrigin;
  captures?: Array<OverviewCapture>;
}

export type RestartRequired = "none" | "node" | "runtime";

export interface SimulationDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  profile?: string;
  px4_gazebo_status?: string;
}

export interface SnapshotSummary {
  snapshot_id: string;
  label: string;
  created_at?: string | null;
  is_default?: boolean;
  is_loaded?: boolean;
}

export type SourceAvailability = "available" | "unavailable" | "degraded" | "unknown";

export interface SystemDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  api_state?: string;
  daemon_state?: string;
  booted?: boolean | null;
  active?: boolean | null;
  capabilities?: ProfileCapabilities | null;
  iii_state?: "running" | "stopped" | "transition" | "unknown";
  log_session_id?: string | null;
  log_session_dir?: string | null;
  lifecycle_operation?: LifecycleOperation | null;
}

export interface TargetState {
  target_id?: string | null;
  position?: Point2D | null;
  label?: string | null;
  status?: MapSourceStatus;
  updated_at?: string | null;
}

export interface TelemetryFieldState {
  value?: unknown | null;
  source: string;
  source_timestamp?: string | null;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  disagreement?: boolean;
  detail?: string | null;
}

export interface VehicleDomainState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  latest?: Record<string, unknown>;
  telemetry_fields?: Record<string, TelemetryFieldState>;
  armed?: boolean | null;
  in_air?: boolean | null;
  nav_state?: string | null;
  flight_mode?: string | null;
  failsafe?: boolean | null;
  gps_fix_type?: number | null;
  satellites_used?: number | null;
  horizontal_accuracy_m?: number | null;
  vertical_accuracy_m?: number | null;
  local_position_valid?: boolean | null;
  global_position_valid?: boolean | null;
  home_position_valid?: boolean | null;
  estimator_healthy?: boolean | null;
  arming_checks_passed?: boolean | null;
  rc_link_available?: boolean | null;
  battery_remaining?: number | null;
  battery_voltage_v?: number | null;
  battery_current_a?: number | null;
  battery_power_w?: number | null;
  battery_warning?: number | null;
  external_vision?: ExternalVisionState | null;
}

export interface ActionStartResponse {
  request_id: string;
  command_id: string;
  accepted: boolean;
  message?: string | null;
  rejection?: CommandRejection | null;
  result?: Record<string, unknown> | null;
  timestamp?: string;
  action_id?: string | null;
  started?: boolean;
}

export interface ApiCompatibility {
  api_version?: string;
  min_client_version?: string | null;
  schema_revision?: string;
}

export interface ApiError {
  code: ErrorCode;
  message: string;
  request_id?: string | null;
  command_id?: string | null;
  details?: Record<string, unknown>;
  timestamp?: string;
}

export interface ApiIdentity {
  runtime_id: string;
  runtime_name: string;
  profile?: string | null;
  host_label?: string | null;
  capabilities?: ProfileCapabilities | null;
  compatibility?: ApiCompatibility;
  server_time?: string;
}

export interface CommandRejection {
  code: ErrorCode;
  message: string;
  request_id?: string | null;
  command_id?: string | null;
  details?: Record<string, unknown>;
  timestamp?: string;
  retryable?: boolean;
  degraded_reason?: string | null;
  stale_reason?: string | null;
}

export interface CommandRequest {
  request_id: string;
  issued_at?: string;
  client_label?: string | null;
  client_version?: string | null;
  command_id: string;
  parameters?: Record<string, unknown>;
}

export interface CommandResponse {
  request_id: string;
  command_id: string;
  accepted: boolean;
  message?: string | null;
  rejection?: CommandRejection | null;
  result?: Record<string, unknown> | null;
  timestamp?: string;
}

export interface CommandResultMessage {
  request_id: string;
  command_id: string;
  status: "accepted" | "running" | "succeeded" | "failed" | "rejected" | "cancelled";
  action_id?: string | null;
  result?: Record<string, unknown> | null;
  rejection?: CommandRejection | null;
  timestamp?: string;
}

export interface ConfigurationApplyRequest {
  edits: Array<ParameterEdit>;
  request_id?: string | null;
  expected_revision?: number | null;
  operator_id?: string | null;
}

export interface ConfigurationApplyResponse {
  ok: boolean;
  results: Array<ParameterApplyResult>;
  status?: ConfigurationStatus;
  session_id?: string | null;
  transaction_id?: string | null;
  revision?: number | null;
  transaction_status?: string | null;
  idempotent_replay?: boolean;
}

export interface ConfigurationManifest {
  nodes?: Array<ParameterNode>;
  loaded_snapshot?: SnapshotSummary | null;
  default_snapshot?: SnapshotSummary | null;
  available_snapshots?: Array<SnapshotSummary>;
  status?: ConfigurationStatus;
  generated_at?: string;
}

export interface FlightTimeline {
  flight: FlightSummary;
  events?: Array<FlightTimelineEvent>;
  segments?: Array<FlightSegment>;
  unreadable_lines?: number;
}

export interface GripperCommandParameters {
  operator_override?: boolean;
}

export interface MapState {
  source_label?: string | null;
  source_timestamp?: string | null;
  runtime_timestamp?: string;
  freshness?: Freshness;
  source_availability?: SourceAvailability;
  degraded_reason?: string | null;
  error_reason?: string | null;
  projection_options?: Array<MapProjection>;
  active_projection?: MapProjection;
  frame?: PowerlineFrameStatus;
  live_conductors?: Array<ConductorGeometry>;
  recent_live_conductors?: Array<ConductorGeometry>;
  stored_overview_conductors?: Array<ConductorGeometry>;
  drone_pose?: PoseProjection | null;
  target_state?: TargetState;
  target_history?: Array<Point2D>;
  trajectory?: PolylineLayer | null;
  drone_trail?: PolylineLayer | null;
  pylon_endpoints?: Array<MapPylonEndpoint>;
  inferred_corridor?: PolylineLayer | null;
  capture_preview?: TargetState | null;
  top_down_live_conductors?: Array<ConductorGeometry>;
  top_down_recent_live_conductors?: Array<ConductorGeometry>;
  top_down_stored_overview_conductors?: Array<ConductorGeometry>;
  top_down_drone_pose?: PoseProjection | null;
  top_down_target_state?: TargetState;
  top_down_target_history?: Array<Point2D>;
  top_down_trajectory?: PolylineLayer | null;
  top_down_drone_trail?: PolylineLayer | null;
  top_down_auto_fit_bounds?: Bounds2D | null;
  auto_fit_bounds?: Bounds2D | null;
  generated_at?: string;
  transport?: MapTransportDiagnostics;
}

export interface OperatorEvent {
  event_id: string;
  source: EventSource;
  category: string;
  severity?: "debug" | "info" | "warning" | "error" | "critical";
  message: string;
  request_id?: string | null;
  command_id?: string | null;
  domain?: DomainName | null;
  details?: Record<string, unknown>;
  timestamp?: string;
}

export interface OperatorStatePatch {
  domain: DomainName;
  state: SystemDomainState | VehicleDomainState | ControlDomainState | MissionDomainState | OperationDomainState | PerceptionDomainState | PowerlineDomainState | PayloadDomainState | ConfigurationDomainState | SimulationDomainState | FlightDataDomainState | EventsDomainState | GenericDomainState;
  patch_id?: string | null;
  generated_at?: string;
}

export interface OperatorStateSnapshot {
  compatibility?: ApiCompatibility;
  generated_at?: string;
  system?: SystemDomainState;
  vehicle?: VehicleDomainState;
  control?: ControlDomainState;
  mission?: MissionDomainState;
  operation?: OperationDomainState;
  perception?: PerceptionDomainState;
  powerline?: PowerlineDomainState;
  map?: GenericDomainState;
  payload?: PayloadDomainState;
  configuration?: ConfigurationDomainState;
  simulation?: SimulationDomainState;
  flight_data?: FlightDataDomainState;
  events?: EventsDomainState;
  command_results?: Array<CommandResultMessage>;
}

export interface ServiceCallRequest {
  request_id: string;
  issued_at?: string;
  client_label?: string | null;
  client_version?: string | null;
  service_type: string;
  service_name: string;
  parameters?: Record<string, unknown>;
}

export interface ServiceCallResponse {
  request_id: string;
  service_type: string;
  service_name: string;
  ok: boolean;
  result?: Record<string, unknown> | null;
  error?: ApiError | null;
  timestamp?: string;
}

export interface WebSocketMessage {
  message_type: "snapshot" | "patch" | "event" | "command_result";
  message_id: string;
  payload: OperatorStateSnapshot | OperatorStatePatch | OperatorEvent | CommandResultMessage;
  sent_at?: string;
}

export const CONTRACT_MODEL_NAMES = [
  "ActionStartResponse",
  "ApiCompatibility",
  "ApiError",
  "ApiIdentity",
  "CommandRejection",
  "CommandRequest",
  "CommandResponse",
  "CommandResultMessage",
  "ConfigurationApplyRequest",
  "ConfigurationApplyResponse",
  "ConfigurationManifest",
  "FlightTimeline",
  "GripperCommandParameters",
  "MapState",
  "OperatorEvent",
  "OperatorStatePatch",
  "OperatorStateSnapshot",
  "ServiceCallRequest",
  "ServiceCallResponse",
  "WebSocketMessage"
] as const;
