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

import { useCallback, useEffect, useState } from 'react';
import { API } from '../../helpers';
import { isBoolean, isObject, optional } from '../../services/dto';
import type { DeploymentConnectionError } from '../../types/model-deployments';
import {
  deploymentErrorMessage,
  deploymentResponse,
} from '../../types/model-deployments';

export const useModelDeploymentSettings = () => {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState({
    'model_deployment.ionet.enabled': false,
  });
  const [connectionState, setConnectionState] = useState<{
    loading: boolean;
    ok: boolean | null;
    error: DeploymentConnectionError | null;
  }>({
    loading: false,
    ok: null,
    error: null,
  });

  const getSettings = async () => {
    try {
      setLoading(true);
      const raw = await API.get('/api/deployments/settings');
      const res = {
        data: deploymentResponse(
          raw.data,
          (value): value is { enabled?: boolean } =>
            isObject(value) && optional(value.enabled, isBoolean),
        ),
      };
      const { success, data } = res.data;

      if (success) {
        setSettings({
          'model_deployment.ionet.enabled': data?.enabled === true,
        });
      }
    } catch (error) {
      console.error('Failed to get model deployment settings:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void getSettings();
  }, []);

  const isIoNetEnabled = settings['model_deployment.ionet.enabled'];

  const buildConnectionError = (
    rawMessage: string | undefined,
    fallbackMessage = 'Connection failed',
  ): DeploymentConnectionError => {
    const message = (rawMessage || fallbackMessage).trim();
    const normalized = message.toLowerCase();
    if (normalized.includes('expired') || normalized.includes('expire')) {
      return { type: 'expired', message };
    }
    if (
      normalized.includes('invalid') ||
      normalized.includes('unauthorized') ||
      normalized.includes('api key')
    ) {
      return { type: 'invalid', message };
    }
    if (normalized.includes('network') || normalized.includes('timeout')) {
      return { type: 'network', message };
    }
    return { type: 'unknown', message };
  };

  const testConnection = useCallback(async () => {
    setConnectionState({ loading: true, ok: null, error: null });
    try {
      const raw = await API.post(
        '/api/deployments/settings/test-connection',
        {},
        { skipErrorHandler: true },
      );

      const response = {
        data: deploymentResponse(raw.data, (_value): _value is unknown => true),
      };
      if (response?.data?.success) {
        setConnectionState({ loading: false, ok: true, error: null });
        return;
      }

      const message = response?.data?.message || 'Connection failed';
      setConnectionState({
        loading: false,
        ok: false,
        error: buildConnectionError(message),
      });
    } catch (error) {
      if (isObject(error) && error.code === 'ERR_NETWORK') {
        setConnectionState({
          loading: false,
          ok: false,
          error: { type: 'network', message: 'Network connection failed' },
        });
        return;
      }
      const rawMessage = deploymentErrorMessage(error) || 'Unknown error';
      setConnectionState({
        loading: false,
        ok: false,
        error: buildConnectionError(rawMessage, 'Connection failed'),
      });
    }
  }, []);

  useEffect(() => {
    if (!loading && isIoNetEnabled) {
      void testConnection();
      return;
    }
    setConnectionState({ loading: false, ok: null, error: null });
  }, [loading, isIoNetEnabled, testConnection]);

  return {
    loading,
    settings,
    isIoNetEnabled,
    refresh: getSettings,
    connectionLoading: connectionState.loading,
    connectionOk: connectionState.ok,
    connectionError: connectionState.error,
    testConnection,
  };
};
