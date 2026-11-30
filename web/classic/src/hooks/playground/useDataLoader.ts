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

import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  API,
  processModelsData,
  processGroupsData,
  showError,
} from '../../helpers';
import { API_ENDPOINTS } from '../../constants/playground.constants';
import type { UserState } from '../../context/User/reducer';
import type {
  GroupInfo,
  GroupOption,
  ModelOption,
  PlaygroundInputs,
} from '../../types/playground-message';
import type { InputChange, StateSetter } from '../../types/playground-pages';
import { isPlaygroundRecord } from '../../types/playground-pages';

function isGroupMap(value: unknown): value is Record<string, GroupInfo> {
  return (
    isPlaygroundRecord(value) &&
    Object.values(value).every(
      (item) =>
        isPlaygroundRecord(item) &&
        typeof item.desc === 'string' &&
        typeof item.ratio === 'number',
    )
  );
}

export const useDataLoader = (
  userState: UserState,
  inputs: PlaygroundInputs,
  handleInputChange: InputChange,
  setModels: StateSetter<ModelOption[]>,
  setGroups: StateSetter<GroupOption[]>,
) => {
  const { t } = useTranslation();

  const loadModels = useCallback(async () => {
    try {
      const res = await API.get(API_ENDPOINTS.USER_MODELS);
      const body = res.data;
      if (!isPlaygroundRecord(body)) throw new Error('Invalid model response');
      if (body.success) {
        const data = body.data;
        if (
          !Array.isArray(data) ||
          !data.every((model: unknown) => typeof model === 'string')
        )
          throw new Error('Invalid model response');
        const { modelOptions, selectedModel } = processModelsData(
          data,
          inputs.model,
        );
        setModels(modelOptions);
        if (selectedModel !== inputs.model)
          handleInputChange('model', selectedModel);
      } else {
        showError(
          typeof body.message === 'string' ? t(body.message) : body.message,
        );
      }
    } catch {
      showError(t('加载模型失败'));
    }
  }, [inputs.model, handleInputChange, setModels, t]);

  const loadGroups = useCallback(async () => {
    try {
      const res = await API.get(API_ENDPOINTS.USER_GROUPS);
      const body = res.data;
      if (!isPlaygroundRecord(body)) throw new Error('Invalid group response');
      if (body.success) {
        if (!isGroupMap(body.data)) throw new Error('Invalid group response');
        let userGroup =
          typeof userState.user?.group === 'string'
            ? userState.user.group
            : undefined;
        if (!userGroup) {
          const storedUser: unknown = JSON.parse(
            localStorage.getItem('user') || 'null',
          );
          if (
            isPlaygroundRecord(storedUser) &&
            typeof storedUser.group === 'string'
          )
            userGroup = storedUser.group;
        }
        const groupOptions = processGroupsData(body.data, userGroup);
        setGroups(groupOptions);
        if (!groupOptions.some((option) => option.value === inputs.group)) {
          handleInputChange('group', groupOptions[0]?.value || '');
        }
      } else {
        showError(
          typeof body.message === 'string' ? t(body.message) : body.message,
        );
      }
    } catch {
      showError(t('加载分组失败'));
    }
  }, [userState, inputs.group, handleInputChange, setGroups, t]);

  useEffect(() => {
    if (userState.user) {
      void loadModels();
      void loadGroups();
    }
  }, [userState.user, loadModels, loadGroups]);

  return { loadModels, loadGroups };
};
