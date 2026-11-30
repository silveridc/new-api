/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import {
  isList,
  isNumber,
  isObject,
  isString,
  optional,
  serviceText,
} from '../services/dto';

/** Preserve endpoint error precedence without exposing transport/config objects. */
export function deploymentErrorMessage(error: unknown): string {
  const failure = isObject(error) ? error : {};
  const response = isObject(failure.response) ? failure.response : {};
  const body = isObject(response.data) ? response.data : {};
  return serviceText(body.message || failure.message);
}

export type DeploymentResponse<T> =
  | { success: true; data: T; message?: string }
  | { success: false; data?: undefined; message?: string };

/** Validate each management endpoint's data before it reaches a form or row. */
export function deploymentResponse<T>(
  body: unknown,
  guard: (value: unknown) => value is T,
): DeploymentResponse<T> {
  if (!isObject(body)) throw new Error('Invalid deployment response');
  const message =
    body.message === undefined ? undefined : serviceText(body.message);
  if (!body.success) return { success: false, message };
  if (!guard(body.data)) throw new Error('Invalid deployment response');
  return { success: true, data: body.data, message };
}

export function isDeployment(value: unknown): value is DeploymentDto {
  return (
    isObject(value) &&
    isString(value.id) &&
    [
      'deployment_name',
      'container_name',
      'name',
      'status',
      'provider',
      'type',
      'time_remaining',
      'hardware_info',
      'hardware_name',
      'brand_name',
      'model_name',
      'model_version',
      'description',
    ].every((key) => optional(value[key], isString)) &&
    [
      'time_remaining_minutes',
      'hardware_quantity',
      'compute_minutes_served',
      'created_at',
      'updated_at',
      'instance_count',
    ].every((key) => optional(value[key], isNumber)) &&
    (value.completed_percent == null ||
      isNumber(value.completed_percent) ||
      isString(value.completed_percent)) &&
    (value.compute_minutes_remaining == null ||
      isNumber(value.compute_minutes_remaining)) &&
    (value.container_config == null ||
      (isObject(value.container_config) &&
        optional(value.container_config.image_url, isString) &&
        (value.container_config.traffic_port == null ||
          isNumber(value.container_config.traffic_port)) &&
        (value.container_config.entrypoint == null ||
          isList(value.container_config.entrypoint, isString)) &&
        (value.container_config.env_variables == null ||
          isObject(value.container_config.env_variables)))) &&
    (value.resource_config === undefined ||
      (isObject(value.resource_config) &&
        Object.values(value.resource_config).every(isString)))
  );
}
export function isDeploymentDetails(
  value: unknown,
): value is DeploymentDetailsDto {
  return (
    isDeployment(value) &&
    isObject(value) &&
    [
      'hardware_id',
      'total_gpus',
      'total_containers',
      'gpus_per_container',
      'completed_percent',
      'compute_minutes_served',
      'compute_minutes_remaining',
      'amount_paid',
      'created_at',
      'updated_at',
    ].every((key) => isNumber(value[key])) &&
    ['started_at', 'finished_at'].every((key) =>
      optional(value[key], isNumber),
    ) &&
    (value.locations == null || isList(value.locations, isDeploymentLocation))
  );
}
function isDeploymentLocation(value: unknown): value is DeploymentLocationDto {
  return (
    isObject(value) &&
    ['id', 'location_id', 'locationId'].every(
      (key) => value[key] === undefined || isResourceId(value[key]),
    ) &&
    ['name', 'iso2', 'region', 'country', 'code'].every((key) =>
      optional(value[key], isString),
    )
  );
}
export function isResourceId(value: unknown): value is DeploymentResourceId {
  return isNumber(value) || isString(value);
}
export function isDeploymentPage(
  value: unknown,
): value is DeploymentPageDto | DeploymentDto[] {
  return (
    isList(value, isDeployment) ||
    (isObject(value) &&
      optional(value.items, (v) => isList(v, isDeployment)) &&
      optional(value.page, isNumber) &&
      optional(value.total, isNumber))
  );
}
export function isDeploymentContainer(
  value: unknown,
): value is DeploymentContainerDto {
  return (
    isObject(value) &&
    isString(value.container_id) &&
    [
      'deployment_id',
      'device_id',
      'status',
      'hardware',
      'brand_name',
      'public_url',
    ].every((key) => optional(value[key], isString)) &&
    ['created_at', 'uptime_percent', 'gpus_per_container'].every((key) =>
      optional(value[key], isNumber),
    ) &&
    (value.events == null ||
      isList(
        value.events,
        (event): event is DeploymentContainerEvent =>
          isObject(event) &&
          optional(event.time, isNumber) &&
          optional(event.message, isString),
      ))
  );
}
export function isDeploymentContainers(
  value: unknown,
): value is { containers?: DeploymentContainerDto[] } {
  return (
    isObject(value) &&
    optional(value.containers, (v) => isList(v, isDeploymentContainer))
  );
}
export function isHardwareTypes(value: unknown): value is HardwareTypesData {
  return (
    isObject(value) &&
    optional(value.hardware_types, (v) =>
      isList(
        v,
        (hardware): hardware is HardwareTypeDto =>
          isObject(hardware) &&
          isResourceId(hardware.id) &&
          isString(hardware.name) &&
          optional(hardware.brand_name, isString) &&
          (hardware.max_gpus === undefined ||
            isResourceId(hardware.max_gpus)) &&
          (hardware.available_count == null ||
            isResourceId(hardware.available_count)) &&
          optional(
            hardware.available,
            (available): available is boolean => typeof available === 'boolean',
          ),
      ),
    ) &&
    (value.total_available == null || isResourceId(value.total_available))
  );
}
export function isAvailableReplicas(
  value: unknown,
): value is { replicas?: AvailableReplicaDto[] } {
  return (
    isObject(value) &&
    optional(value.replicas, (v) =>
      isList(
        v,
        (replica): replica is AvailableReplicaDto =>
          isObject(replica) &&
          (replica.location_id == null || isResourceId(replica.location_id)) &&
          (replica.location == null ||
            isDeploymentLocation(replica.location)) &&
          [
            'location_name',
            'name',
            'iso2',
            'location_iso2',
            'region',
            'location_region',
            'country',
            'location_country',
            'code',
            'location_code',
          ].every((key) => optional(replica[key], isString)) &&
          (replica.available_count == null ||
            isResourceId(replica.available_count)),
      ),
    )
  );
}
export function isDeploymentPrice(
  value: unknown,
): value is DeploymentPriceEstimation {
  return (
    isObject(value) &&
    ['estimated_cost', 'EstimatedCost'].every((key) =>
      optional(value[key], isNumber),
    ) &&
    ['currency', 'Currency'].every((key) => optional(value[key], isString)) &&
    ['price_breakdown', 'PriceBreakdown'].every(
      (key) =>
        value[key] === undefined ||
        (isObject(value[key]) && Object.values(value[key]).every(isNumber)),
    )
  );
}
export function isDeploymentMutation(
  value: unknown,
): value is DeploymentMutationResult {
  return (
    isObject(value) &&
    ['id', 'name', 'status', 'deployment_id', 'message'].every((key) =>
      optional(value[key], isString),
    )
  );
}
export function isDeploymentLogs(
  value: unknown,
): value is DeploymentStructuredLogs | string {
  return (
    isString(value) ||
    (isObject(value) &&
      optional(value.logs, (v) =>
        isList(
          v,
          (
            line,
          ): line is NonNullable<DeploymentStructuredLogs['logs']>[number] =>
            isObject(line) &&
            isResourceId(line.timestamp) &&
            isString(line.message) &&
            optional(line.level, isString) &&
            optional(line.source, isString),
        ),
      ))
  );
}

export type DeploymentResourceId = number | string;

export interface DeploymentContainerConfig {
  image_url?: string;
  traffic_port?: number | null;
  entrypoint?: string[] | null;
  env_variables?: Record<string, unknown> | null;
}

/** The management API's deployment item, before the table adds its row key. */
export interface DeploymentDto {
  id: string;
  deployment_name?: string;
  container_name?: string;
  name?: string;
  status?: string;
  provider?: string;
  type?: string;
  time_remaining?: string;
  time_remaining_minutes?: number;
  hardware_info?: string;
  hardware_name?: string;
  brand_name?: string;
  hardware_quantity?: number;
  completed_percent?: number | string | null;
  compute_minutes_served?: number;
  compute_minutes_remaining?: number | null;
  created_at?: number;
  updated_at?: number;
  model_name?: string;
  model_version?: string;
  instance_count?: number;
  description?: string;
  resource_config?: { cpu?: string; memory?: string; gpu?: string };
  container_config?: DeploymentContainerConfig | null;
}

export interface DeploymentRow extends DeploymentDto {
  key: string;
}

export type EditingDeployment = Partial<DeploymentDto>;

export interface DeploymentLocationDto {
  id?: DeploymentResourceId;
  location_id?: DeploymentResourceId;
  locationId?: DeploymentResourceId;
  name?: string;
  iso2?: string;
  region?: string;
  country?: string;
  code?: string;
}

export interface DeploymentDetailsDto extends DeploymentDto {
  hardware_id: number;
  total_gpus: number;
  total_containers: number;
  gpus_per_container: number;
  completed_percent: number;
  compute_minutes_served: number;
  compute_minutes_remaining: number;
  amount_paid: number;
  created_at: number;
  updated_at: number;
  started_at?: number;
  finished_at?: number;
  locations?: DeploymentLocationDto[] | null;
}

export interface DeploymentPageDto {
  items?: DeploymentDto[];
  page?: number;
  total?: number;
}

export interface DeploymentContainerEvent {
  time?: number;
  message?: string;
}

export interface DeploymentContainerDto {
  container_id: string;
  deployment_id?: string;
  device_id?: string;
  status?: string;
  hardware?: string;
  brand_name?: string;
  created_at?: number;
  uptime_percent?: number;
  gpus_per_container?: number;
  public_url?: string;
  events?: DeploymentContainerEvent[] | null;
}

export interface HardwareTypeDto {
  id: DeploymentResourceId;
  name: string;
  brand_name?: string;
  max_gpus?: number | string;
  available_count?: number | string | null;
  available?: boolean;
}

export interface DeploymentHardware extends HardwareTypeDto {
  available: boolean;
  available_count: number;
}

export interface HardwareTypesData {
  hardware_types?: HardwareTypeDto[];
  total_available?: number | string | null;
}

export interface AvailableReplicaDto {
  location_id?: DeploymentResourceId | null;
  location?: DeploymentLocationDto | null;
  location_name?: string;
  name?: string;
  iso2?: string;
  location_iso2?: string;
  region?: string;
  location_region?: string;
  country?: string;
  location_country?: string;
  code?: string;
  location_code?: string;
  available_count?: number | string | null;
}

export interface DeploymentLocation {
  id: DeploymentResourceId;
  name: string;
  iso2: string;
  region?: string;
  country?: string;
  code?: string;
  available: number;
}

export interface DeploymentPriceBreakdown {
  hourly_rate?: number;
  HourlyRate?: number;
  compute_cost?: number;
  ComputeCost?: number;
  total_cost?: number;
  TotalCost?: number;
}

export interface DeploymentPriceEstimation {
  estimated_cost?: number;
  EstimatedCost?: number;
  currency?: string;
  Currency?: string;
  price_breakdown?: DeploymentPriceBreakdown;
  PriceBreakdown?: DeploymentPriceBreakdown;
}

export interface DeploymentPriceParams {
  locationIds: DeploymentResourceId[];
  hardwareId: DeploymentResourceId | null;
  gpusPerContainer: number;
  durationHours: number;
  replicaCount: number;
}

/** Values belong to the UI form, not the nested create request. */
export interface CreateDeploymentFormValues {
  resource_private_name: string;
  image_url: string;
  hardware_id?: DeploymentResourceId;
  location_ids: DeploymentResourceId[];
  gpus_per_container: number;
  replica_count: number;
  duration_hours: number;
  traffic_port?: number | string | null;
  registry_username?: string;
  registry_secret?: string;
}

export interface CreateDeploymentRequest {
  resource_private_name: string;
  hardware_id?: DeploymentResourceId;
  location_ids: DeploymentResourceId[];
  duration_hours: number;
  gpus_per_container: number;
  container_config: {
    replica_count: number;
    env_variables: Record<string, string>;
    secret_env_variables: Record<string, string>;
    entrypoint?: string[];
    args?: string[];
    traffic_port?: number | string;
  };
  registry_config: {
    image_url: string;
    registry_username?: string;
    registry_secret?: string;
  };
}

export interface DeploymentConfigFormValues {
  image_url?: string;
  traffic_port?: number | null;
  entrypoint?: string;
  registry_username?: string;
  registry_secret?: string;
  command?: string;
}

export interface UpdateDeploymentRequest {
  image_url?: string;
  traffic_port?: number;
  entrypoint?: string[];
  registry_username?: string;
  registry_secret?: string;
  command?: string;
  env_variables?: Record<string, string>;
  secret_env_variables?: Record<string, string>;
}

export interface DeploymentMutationResult {
  id?: string;
  name?: string;
  status?: string;
  deployment_id?: string;
  message?: string;
}

export interface DeploymentLogsOptions {
  containerId?: string;
  level?: string;
  limit?: number;
  cursor?: string;
  follow?: boolean;
  startTime?: string;
  endTime?: string;
}

export interface DeploymentStructuredLogs {
  logs?: {
    timestamp: string | number;
    level?: string;
    source?: string;
    message: string;
  }[];
}

export interface EnvironmentVariableFormRow {
  key: string;
  value: string;
}

export interface DeploymentSearchValues {
  searchKeyword?: string | null;
  searchStatus?: string | null;
}

export type DeploymentColumnKey =
  | 'id'
  | 'status'
  | 'provider'
  | 'container_name'
  | 'time_remaining'
  | 'hardware_info'
  | 'created_at'
  | 'actions'
  | 'deployment_name'
  | 'model_name'
  | 'instance_count'
  | 'resource_config'
  | 'updated_at';

export type DeploymentColumnKeys = { [K in DeploymentColumnKey]: K };
export type DeploymentVisibleColumns = Partial<Record<string, boolean>>;
export type DeploymentOperation = 'delete' | 'destroy' | 'update';

export interface DeploymentConnectionError {
  type: 'expired' | 'invalid' | 'network' | 'unknown';
  message: string;
}

export interface DeploymentModalProps {
  visible: boolean;
  onCancel: () => void;
  deployment: DeploymentDto | null;
  t: TFunction;
}

export interface DeploymentMutationModalProps extends DeploymentModalProps {
  onSuccess?: (result?: DeploymentMutationResult | DeploymentDto) => void;
}

export interface DeploymentAccessGuardProps {
  children: ReactNode;
  loading: boolean;
  isEnabled: boolean;
  connectionLoading: boolean;
  connectionOk: boolean | null;
  connectionError: DeploymentConnectionError | null;
  onRetry?: () => void;
}
