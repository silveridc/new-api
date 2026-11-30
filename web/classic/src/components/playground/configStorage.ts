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

import {
  STORAGE_KEYS,
  DEFAULT_CONFIG,
} from '../../constants/playground.constants';
import { getUserIdFromLocalStorage } from '../../helpers';
import type { ClassicMessage } from '../../types/playground-message';
import type {
  ImportedPlaygroundConfig,
  PlaygroundConfigSnapshot,
} from '../../types/playground-pages';
import {
  isClassicMessages,
  isPlaygroundRecord,
  parsePlaygroundConfig,
  playgroundErrorMessage,
} from '../../types/playground-pages';

const MESSAGES_STORAGE_KEY = 'playground_messages';

/**
 * 账号隔离的存储键：`<key>:<userId>`。每次读写都会清除无归属的旧固定键，
 * 避免换账号后看到上一个人的对话（上游 06dd76a9d 同款处理）；未登录返回
 * null，此时读写一律跳过。
 */
function getStorageKey(key: string): string | null {
  localStorage.removeItem(STORAGE_KEYS.CONFIG);
  localStorage.removeItem(MESSAGES_STORAGE_KEY);
  const userId = Number(getUserIdFromLocalStorage());
  if (!Number.isInteger(userId) || userId <= 0) {
    return null;
  }
  return `${key}:${userId}`;
}

/**
 * 保存配置到 localStorage
 * @param {Object} config - 要保存的配置对象
 */
export const saveConfig = (config: PlaygroundConfigSnapshot): void => {
  try {
    const configToSave = {
      ...config,
      timestamp: new Date().toISOString(),
    };
    const storageKey = getStorageKey(STORAGE_KEYS.CONFIG);
    if (!storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify(configToSave));
  } catch (error) {
    console.error('保存配置失败:', error);
  }
};

/**
 * 保存消息到 localStorage
 * @param {Array} messages - 要保存的消息数组
 */
export const saveMessages = (messages: ClassicMessage[]): void => {
  try {
    const messagesToSave = {
      messages,
      timestamp: new Date().toISOString(),
    };
    const storageKey = getStorageKey(STORAGE_KEYS.MESSAGES);
    if (!storageKey) return;
    localStorage.setItem(storageKey, JSON.stringify(messagesToSave));
  } catch (error) {
    console.error('保存消息失败:', error);
  }
};

/**
 * 从 localStorage 加载配置
 * @returns {Object} 配置对象，如果不存在则返回默认配置
 */
export const loadConfig = (): PlaygroundConfigSnapshot => {
  try {
    const storageKey = getStorageKey(STORAGE_KEYS.CONFIG);
    if (!storageKey) return DEFAULT_CONFIG;
    const savedConfig = localStorage.getItem(storageKey);
    if (savedConfig) {
      const rawConfig: unknown = JSON.parse(savedConfig);
      const parsedConfig = parsePlaygroundConfig(rawConfig);
      const parsedMaxTokens = parseInt(
        String(parsedConfig.inputs?.max_tokens),
        10,
      );

      const mergedConfig = {
        inputs: {
          ...DEFAULT_CONFIG.inputs,
          ...parsedConfig.inputs,
          max_tokens: Number.isNaN(parsedMaxTokens)
            ? parsedConfig?.inputs?.max_tokens
            : parsedMaxTokens,
        },
        parameterEnabled: {
          ...DEFAULT_CONFIG.parameterEnabled,
          ...parsedConfig.parameterEnabled,
        },
        showDebugPanel:
          parsedConfig.showDebugPanel || DEFAULT_CONFIG.showDebugPanel,
        customRequestMode:
          parsedConfig.customRequestMode || DEFAULT_CONFIG.customRequestMode,
        customRequestBody:
          parsedConfig.customRequestBody || DEFAULT_CONFIG.customRequestBody,
      };

      return mergedConfig;
    }
  } catch (error) {
    console.error('加载配置失败:', error);
  }

  return DEFAULT_CONFIG;
};

/**
 * 从 localStorage 加载消息
 * @returns {Array} 消息数组，如果不存在则返回 null
 */
export const loadMessages = () => {
  try {
    const storageKey = getStorageKey(STORAGE_KEYS.MESSAGES);
    if (!storageKey) return null;
    const savedMessages = localStorage.getItem(storageKey);
    if (savedMessages) {
      const parsedMessages: unknown = JSON.parse(savedMessages);
      return isPlaygroundRecord(parsedMessages) &&
        isClassicMessages(parsedMessages.messages)
        ? parsedMessages.messages
        : null;
    }
  } catch (error) {
    console.error('加载消息失败:', error);
  }

  return null;
};

/**
 * 清除保存的配置
 */
export const clearConfig = () => {
  try {
    const configKey = getStorageKey(STORAGE_KEYS.CONFIG);
    if (configKey) localStorage.removeItem(configKey);
  } catch (error) {
    console.error('清除配置失败:', error);
  }
};

/**
 * 清除保存的消息
 */
export const clearMessages = () => {
  try {
    const messagesKey = getStorageKey(STORAGE_KEYS.MESSAGES);
    if (messagesKey) localStorage.removeItem(messagesKey);
  } catch (error) {
    console.error('清除消息失败:', error);
  }
};

/**
 * 检查是否有保存的配置
 * @returns {boolean} 是否存在保存的配置
 */
export const hasStoredConfig = () => {
  try {
    const configKey = getStorageKey(STORAGE_KEYS.CONFIG);
    return configKey !== null && localStorage.getItem(configKey) !== null;
  } catch (error) {
    console.error('检查配置失败:', error);
    return false;
  }
};

/**
 * 获取配置的最后保存时间
 * @returns {string|null} 最后保存时间的 ISO 字符串
 */
export const getConfigTimestamp = (): string | null => {
  try {
    const storageKey = getStorageKey(STORAGE_KEYS.CONFIG);
    if (!storageKey) return null;
    const savedConfig = localStorage.getItem(storageKey);
    if (savedConfig) {
      const parsedConfig: unknown = JSON.parse(savedConfig);
      return isPlaygroundRecord(parsedConfig) &&
        typeof parsedConfig.timestamp === 'string'
        ? parsedConfig.timestamp || null
        : null;
    }
  } catch (error) {
    console.error('获取配置时间戳失败:', error);
  }
  return null;
};

/**
 * 导出配置为 JSON 文件（包含消息）
 * @param {Object} config - 要导出的配置
 * @param {Array} messages - 要导出的消息
 */
export const exportConfig = (
  config: PlaygroundConfigSnapshot,
  messages: ClassicMessage[] | null = null,
): void => {
  try {
    const configToExport = {
      ...config,
      messages: messages || loadMessages(), // 包含消息数据
      exportTime: new Date().toISOString(),
      version: '1.0',
    };

    const dataStr = JSON.stringify(configToExport, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });

    const link = document.createElement('a');
    link.href = URL.createObjectURL(dataBlob);
    link.download = `playground-config-${new Date().toISOString().split('T')[0]}.json`;
    link.click();

    URL.revokeObjectURL(link.href);
  } catch (error) {
    console.error('导出配置失败:', error);
  }
};

/**
 * 从文件导入配置（包含消息）
 * @param {File} file - 包含配置的 JSON 文件
 * @returns {Promise<Object>} 导入的配置对象
 */
export const importConfig = (file: File): Promise<ImportedPlaygroundConfig> => {
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          if (typeof reader.result !== 'string')
            throw new Error('配置文件格式无效');
          const rawConfig: unknown = JSON.parse(reader.result);
          const importedConfig = parsePlaygroundConfig(rawConfig);

          if (importedConfig.inputs && importedConfig.parameterEnabled) {
            // 如果导入的配置包含消息，也一起导入
            if (
              importedConfig.messages &&
              Array.isArray(importedConfig.messages)
            ) {
              saveMessages(importedConfig.messages);
            }

            resolve(importedConfig);
          } else {
            reject(new Error('配置文件格式无效'));
          }
        } catch (parseError) {
          reject(
            new Error(
              '解析配置文件失败: ' + playgroundErrorMessage(parseError),
            ),
          );
        }
      };
      reader.onerror = () => reject(new Error('读取文件失败'));
      reader.readAsText(file);
    } catch (error) {
      reject(new Error('导入配置失败: ' + playgroundErrorMessage(error)));
    }
  });
};
