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
import type {
  InstalledTaskPlugin,
  MarketplaceSource,
  TaskPluginUsage,
} from '../services/taskPlugins';
import type {
  MarketplacePlugin,
  PluginInstallState,
} from '../services/taskPluginsMarketplace';

export type PluginChanged = () => void | Promise<void>;
export interface PluginModalProps {
  plugin: InstalledTaskPlugin | null;
  visible: boolean;
  onClose: () => void;
}
export interface PluginVersionsModalProps extends PluginModalProps {
  onChanged?: PluginChanged;
}
export interface UploadPluginModalProps {
  visible: boolean;
  onClose: () => void;
  initialKey?: string | null;
  onUploaded?: PluginChanged;
}
export interface MarketplaceSourcesModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved?: PluginChanged;
  t: TFunction;
}
export interface MarketplacePanelProps {
  installed: InstalledTaskPlugin[];
  onChanged?: PluginChanged;
}
export interface MarketplaceInstallTarget {
  source: MarketplaceSource;
  plugin: MarketplacePlugin;
  version: string;
  installState: PluginInstallState;
}
export interface PluginsTableProps {
  plugins: InstalledTaskPlugin[];
  loading: boolean;
  onDetails: (plugin: InstalledTaskPlugin) => void;
  onVersions: (plugin: InstalledTaskPlugin) => void;
  onDryRun: (plugin: InstalledTaskPlugin) => void;
  onUploadNewVersion: (key: string) => void;
  onChanged: PluginChanged;
  t: TFunction;
}
export interface PluginStatusConfirmation {
  plugin: InstalledTaskPlugin;
  enabled: boolean;
}
export interface PluginUsageBlock {
  action: 'disable' | 'delete';
  usage: TaskPluginUsage;
  plugin: InstalledTaskPlugin;
}
export function taskPluginErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    error !== null &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message;
  return String(error);
}
