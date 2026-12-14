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

import { legacyChannelIconSize } from '../../../../types/channels';
import { serviceText } from '../../../../services/dto';
import {
  IconBolt,
  IconChevronDown,
  IconClose,
  IconCode,
  IconCopy,
  IconDelete,
  IconGlobe,
  IconSave,
  IconSearch,
  IconServer,
  IconSetting,
} from '@douyinfe/semi-icons';
import {
  Avatar,
  Banner,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  Dropdown,
  Divider,
  Form,
  Highlight,
  ImagePreview,
  Input,
  Modal,
  Row,
  Select,
  SideSheet,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from '@douyinfe/semi-ui';
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserContext } from '../../../../context/User';
import { ROLE } from '../../../../lib/roles';
import {
  CHANNEL_OPTIONS,
  MODEL_FETCHABLE_CHANNEL_TYPES,
  RESPONSES_WEBSOCKET_CHANNEL_TYPES,
} from '../../../../constants';
import {
  API,
  copy,
  getChannelIcon,
  getChannelModels,
  getModelCategories,
  selectFilter,
  showError,
  showInfo,
  showSuccess,
  verifyJSON,
} from '../../../../helpers';
import { parseChannelConnectionString } from '../../../../helpers/token';
import { useIsMobile } from '../../../../hooks/common/useIsMobile';
import { useSecureVerification } from '../../../../hooks/common/useSecureVerification';
import { createApiCalls } from '../../../../services/secureVerification';
import SecureVerificationModal from '../../../common/modals/SecureVerificationModal';
import ChannelKeyDisplay from '../../../common/ui/ChannelKeyDisplay';
import JSONEditor from '../../../common/ui/JSONEditor';
import { openChannelQuotaModal } from './ChannelQuotaModal';
import CodexOAuthModal from './CodexOAuthModal';
import {
  ModelQuotaOverridesEditor,
  ModelUpstreamRatiosEditor,
} from './ModelOverrideEditors';
import ModelSelectModal from './ModelSelectModal';
import OllamaModelModal from './OllamaModelModal';
import ParamOverrideEditorModal from './ParamOverrideEditorModal';
import SingleModelSelectModal from './SingleModelSelectModal';
import StatusCodeRiskGuardModal from './StatusCodeRiskGuardModal';
import {
  buildChannelSettingJSON,
  CHANNEL_TYPE_ADVANCED_CUSTOM,
  CHANNEL_TYPE_NEW_API,
  CHANNEL_TYPE_TASK_PLUGIN,
  formatModelQuotaOverrides,
  formatModelUpstreamRatios,
  parseAdvancedCustomFormValue,
  parseChannelSettingFields,
  parseModelQuotaOverrides,
  parseModelUpstreamRatios,
  pruneModelGroupOverrides,
  readModelGroupOverrides,
  updateModelGroupOverride,
  validateAdvancedCustomRaw,
} from './channelSettingFields';
import {
  collectInvalidStatusCodeEntries,
  collectNewDisallowedStatusCodeRedirects,
} from './statusCodeRiskGuard';

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { optionRenderProps } from '@douyinfe/semi-ui/lib/es/select';
import type {
  FileItem,
  OnChangeProps,
} from '@douyinfe/semi-ui/lib/es/upload/interface';
import { isList, isObject, isString } from '../../../../services/dto';
import type { ChannelKeyResponse } from '../../../../services/secureVerification';
import type { TaskPluginBindOption } from '../../../../services/taskPlugins';
import { getTaskPluginBindOptions } from '../../../../services/taskPlugins';
import type {
  ChannelForm,
  ChannelEditorValues,
  ChannelOption,
  ChannelTagColor,
  EditingChannel,
  IonetChannelMetadata,
  JsonObject,
  JsonValue,
} from '../../../../types/channels';
import {
  channelEnvelope,
  channelErrorMessage,
  channelResponse,
  isChannel,
  isChannelQuota,
  isIonetMetadata,
  isJsonObject,
  parseChannelJson,
} from '../../../../types/channels';
interface Props {
  editingChannel: EditingChannel;
  visible: boolean;
  refresh: () => void;
  handleClose: () => void;
}

const { Text, Title } = Typography;

const MODEL_MAPPING_EXAMPLE = {
  'gpt-3.5-turbo': 'gpt-3.5-turbo-0125',
};

const STATUS_CODE_MAPPING_EXAMPLE = {
  400: '500',
};

const REGION_EXAMPLE = {
  default: 'global',
  'gemini-1.5-pro-002': 'europe-west2',
  'gemini-1.5-flash-002': 'europe-west2',
  'claude-3-5-sonnet-20240620': 'europe-west1',
};
const UPSTREAM_DETECTED_MODEL_PREVIEW_LIMIT = 8;
const ADVANCED_SETTINGS_EXPANDED_KEY = 'channel-advanced-settings-expanded';

const PARAM_OVERRIDE_LEGACY_TEMPLATE = {
  temperature: 0,
};

const PARAM_OVERRIDE_OPERATIONS_TEMPLATE = {
  operations: [
    {
      path: 'temperature',
      mode: 'set',
      value: 0.7,
      conditions: [
        {
          path: 'model',
          mode: 'prefix',
          value: 'openai/',
        },
      ],
      logic: 'AND',
    },
  ],
};

const DEPRECATED_DOUBAO_CODING_PLAN_BASE_URL = 'doubao-coding-plan';

// 支持并且已适配通过接口获取模型列表的渠道类型
const _MODEL_FETCHABLE_TYPES = new Set([
  1, 64, 4, 14, 34, 17, 26, 27, 24, 47, 25, 20, 23, 31, 40, 42, 48, 43,
]);

function type2secretPrompt(type: number) {
  // inputs.type === 15 ? '按照如下格式输入：APIKey|SecretKey' : (inputs.type === 18 ? '按照如下格式输入：APPID|APISecret|APIKey' : '请输入渠道对应的鉴权密钥')
  switch (type) {
    case 15:
      return '按照如下格式输入：APIKey|SecretKey';
    case 18:
      return '按照如下格式输入：APPID|APISecret|APIKey';
    case 22:
      return '按照如下格式输入：APIKey-AppId，例如：fastgpt-0sp2gtvfdgyi4k30jwlgwf1i-64f335d84283f05518e9e041';
    case 23:
      return '按照如下格式输入：AppId|SecretId|SecretKey';
    case 33:
      return '按照如下格式输入：Ak|Sk|Region';
    case 45:
      return '请输入渠道对应的鉴权密钥, 豆包语音输入：AppId|AccessToken';
    case 50:
      return '按照如下格式输入: AccessKey|SecretKey, 如果上游是New API，则直接输ApiKey';
    case 51:
      return '按照如下格式输入: AccessKey|SecretAccessKey';
    case 57:
      return '请输入 JSON 格式的 OAuth 凭据（必须包含 access_token 和 account_id）';
    default:
      return '请输入渠道对应的鉴权密钥';
  }
}

const isOpenAICompatibleType = (type: number) => type === 1 || type === 64;

const EditChannelModal = (props: Props) => {
  const { t } = useTranslation();
  const [userState] = useContext(UserContext);
  const canRevealChannelKey = userState.user?.role === ROLE.SUPER_ADMIN;
  const channelId = props.editingChannel.id;
  const isEdit = channelId !== undefined;
  const [loading, setLoading] = useState(isEdit);
  const isMobile = useIsMobile();
  const handleCancel = () => {
    props.handleClose();
  };
  const originInputs: ChannelForm = {
    name: '',
    type: 1,
    key: '',
    openai_organization: '',
    max_input_tokens: 0,
    base_url: '',
    other: '',
    model_mapping: '',
    param_override: '',
    status_code_mapping: '',
    models: [],
    auto_ban: 1,
    test_model: '',
    groups: ['default'],
    priority: 0,
    weight: 0,
    tag: '',
    multi_key_mode: 'random',
    // 渠道额外设置的默认值
    force_format: false,
    thinking_to_content: false,
    proxy: '',
    pass_through_body_enabled: false,
    responses_websocket_enabled: false,
    auto_convert_chat_to_responses: false,
    http_protocol: 'auto',
    http2_connection_shards: 1,
    tls_insecure_skip_verify: false,
    task_plugin_key: '',
    task_extend_plugin_keys: [],
    advanced_custom: '',
    system_prompt: '',
    system_prompt_override: false,
    settings: '',
    // 仅 Vertex: 密钥格式（存入 settings.vertex_key_type）
    vertex_key_type: 'json',
    // 仅 AWS: 密钥格式和区域（存入 settings.aws_key_type 和 settings.aws_region）
    aws_key_type: 'ak_sk',
    // 企业账户设置
    is_enterprise_account: false,
    // 字段透传控制默认值
    allow_service_tier: false,
    disable_store: false, // false = 允许透传（默认开启）
    allow_safety_identifier: false,
    allow_include_obfuscation: false,
    allow_inference_geo: false,
    allow_speed: false,
    claude_beta_query: false,
    upstream_model_update_check_enabled: false,
    upstream_model_update_auto_sync_enabled: false,
    upstream_model_update_last_check_time: 0,
    upstream_model_update_last_detected_models: [],
    upstream_model_update_ignored_models: '',
    // 额度控制与上游倍率
    quota_enabled: false,
    quota_daily_limit: 0,
    quota_weekly_limit: 0,
    quota_total_limit: 0,
    quota_daily_reset_mode: 'rolling',
    quota_daily_reset_hour: 0,
    quota_weekly_reset_mode: 'rolling',
    quota_weekly_reset_day: 1,
    quota_weekly_reset_hour: 0,
    quota_reset_timezone: 'UTC',
    quota_model_overrides: '',
    upstream_ratio: 0,
    upstream_model_ratios: '',
  };
  const [batch, setBatch] = useState(false);
  const [multiToSingle, setMultiToSingle] = useState(false);
  const [multiKeyMode, setMultiKeyMode] = useState('random');
  const [autoBan, setAutoBan] = useState(true);
  const [inputs, setInputs] = useState<ChannelEditorValues>(originInputs);
  const [quotaUsage, setQuotaUsage] = useState({
    daily: 0,
    weekly: 0,
    total: 0,
  });
  const [originModelOptions, setOriginModelOptions] = useState<ChannelOption[]>(
    [],
  );
  const [modelOptions, setModelOptions] = useState<ChannelOption[]>([]);
  const [groupOptions, setGroupOptions] = useState<ChannelOption[]>([]);
  const [savedModelGroupOptions, setSavedModelGroupOptions] = useState<
    string[]
  >([]);
  const modelGroupOverrides = useMemo(
    () => readModelGroupOverrides(inputs.settings),
    [inputs.settings],
  );
  const [basicModels, setBasicModels] = useState<string[]>([]);
  const [fullModels, setFullModels] = useState<string[]>([]);
  const [modelGroups, setModelGroups] = useState<
    { name: string; items: string[] | string }[]
  >([]);
  const [customModel, setCustomModel] = useState('');
  const [modelSearchValue, setModelSearchValue] = useState('');
  const [modalImageUrl, _setModalImageUrl] = useState('');
  const [isModalOpenurl, setIsModalOpenurl] = useState(false);
  const [modelModalVisible, setModelModalVisible] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [modelMappingValueModalVisible, setModelMappingValueModalVisible] =
    useState(false);
  const [modelMappingValueModalModels, setModelMappingValueModalModels] =
    useState<string[]>([]);
  const [modelMappingValueKey, setModelMappingValueKey] = useState('');
  const [modelMappingValueSelected, setModelMappingValueSelected] =
    useState('');
  const [ollamaModalVisible, setOllamaModalVisible] = useState(false);
  const formApiRef = useRef<FormApi<ChannelEditorValues> | null>(null);
  const [vertexKeys, setVertexKeys] = useState<JsonValue[]>([]);
  const [vertexFileList, setVertexFileList] = useState<FileItem[]>([]);
  const vertexErroredNames = useRef(new Set<string>()); // 避免重复报错
  const [isMultiKeyChannel, setIsMultiKeyChannel] = useState(false);
  const [channelSearchValue, setChannelSearchValue] = useState('');
  const [useManualInput, setUseManualInput] = useState(false); // 是否使用手动输入模式
  const [keyMode, setKeyMode] = useState('append'); // 密钥模式：replace（覆盖）或 append（追加）
  const [_isEnterpriseAccount, setIsEnterpriseAccount] = useState(false); // 是否为企业账户
  const [doubaoApiEditUnlocked, setDoubaoApiEditUnlocked] = useState(false); // 豆包渠道自定义 API 地址隐藏入口
  const redirectModelList = useMemo(() => {
    const mapping = inputs.model_mapping;
    if (typeof mapping !== 'string') return [];
    const trimmed = mapping.trim();
    if (!trimmed) return [];
    try {
      const parsed = parseChannelJson(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return [];
      }
      const values = Object.values(parsed)
        .map((value) => (typeof value === 'string' ? value.trim() : undefined))
        .filter((value) => value);
      return Array.from(new Set(values));
    } catch (_error) {
      return [];
    }
  }, [inputs.model_mapping]);
  const redirectModelKeyList = useMemo(() => {
    const mapping = inputs.model_mapping;
    if (typeof mapping !== 'string') return [];
    const trimmed = mapping.trim();
    if (!trimmed) return [];
    try {
      const parsed = parseChannelJson(trimmed);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return [];
      }
      const keys = Object.keys(parsed)
        .map((key) => key.trim())
        .filter((key) => key);
      return Array.from(new Set(keys));
    } catch (_error) {
      return [];
    }
  }, [inputs.model_mapping]);
  const upstreamDetectedModels = useMemo(
    () =>
      Array.from(
        new Set(
          (inputs.upstream_model_update_last_detected_models || [])
            .map((model) => String(model || '').trim())
            .filter(Boolean),
        ),
      ),
    [inputs.upstream_model_update_last_detected_models],
  );
  const upstreamDetectedModelsPreview = useMemo(
    () =>
      upstreamDetectedModels.slice(0, UPSTREAM_DETECTED_MODEL_PREVIEW_LIMIT),
    [upstreamDetectedModels],
  );
  const upstreamDetectedModelsOmittedCount =
    upstreamDetectedModels.length - upstreamDetectedModelsPreview.length;
  const modelSearchMatchedCount = useMemo(() => {
    const keyword = modelSearchValue.trim();
    if (!keyword) {
      return modelOptions.length;
    }
    return modelOptions.reduce(
      (count, option) => count + (selectFilter(keyword, option) ? 1 : 0),
      0,
    );
  }, [modelOptions, modelSearchValue]);
  const modelSearchHintText = useMemo(() => {
    const keyword = modelSearchValue.trim();
    if (!keyword || modelSearchMatchedCount !== 0) {
      return '';
    }
    return t('未匹配到模型，按回车键可将「{{name}}」作为自定义模型名添加', {
      name: keyword,
    });
  }, [modelSearchMatchedCount, modelSearchValue, t]);
  const paramOverrideMeta = useMemo<{
    tagLabel: string;
    tagColor: ChannelTagColor;
    preview: string;
  }>(() => {
    const raw =
      typeof inputs.param_override === 'string'
        ? inputs.param_override.trim()
        : '';
    if (!raw) {
      return {
        tagLabel: t('不更改'),
        tagColor: 'grey',
        preview: t('此项可选，用于覆盖请求参数。不支持覆盖 stream 参数'),
      };
    }
    if (!verifyJSON(raw)) {
      return {
        tagLabel: t('JSON格式错误'),
        tagColor: 'red',
        preview: raw,
      };
    }
    try {
      const parsed = parseChannelJson(raw);
      const pretty = JSON.stringify(parsed, null, 2);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        Array.isArray(parsed.operations)
      ) {
        return {
          tagLabel: `${t('新格式模板')} (${parsed.operations.length})`,
          tagColor: 'cyan',
          preview: pretty,
        };
      }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          tagLabel: `${t('旧格式模板')} (${Object.keys(parsed).length})`,
          tagColor: 'blue',
          preview: pretty,
        };
      }
      return {
        tagLabel: t('自定义 JSON'),
        tagColor: 'orange',
        preview: pretty,
      };
    } catch (_error) {
      return {
        tagLabel: t('JSON格式错误'),
        tagColor: 'red',
        preview: raw,
      };
    }
  }, [inputs.param_override, t]);
  const [isIonetChannel, setIsIonetChannel] = useState(false);
  const [ionetMetadata, setIonetMetadata] =
    useState<IonetChannelMetadata | null>(null);
  const [codexOAuthModalVisible, setCodexOAuthModalVisible] = useState(false);
  const [codexCredentialRefreshing, setCodexCredentialRefreshing] =
    useState(false);
  const [paramOverrideEditorVisible, setParamOverrideEditorVisible] =
    useState(false);

  const keyDisclosureRequestRef = useRef<object | null>(null);

  // 密钥显示状态
  const [keyDisplayState, setKeyDisplayState] = useState({
    showModal: false,
    keyData: '',
  });

  // 专门的2FA验证状态（用于TwoFactorAuthModal）
  const [_show2FAVerifyModal, setShow2FAVerifyModal] = useState(false);
  const [_verifyCode, setVerifyCode] = useState('');

  useEffect(() => {
    if (!isEdit) {
      setIsIonetChannel(false);
      setIonetMetadata(null);
    }
  }, [isEdit]);

  const handleOpenIonetDeployment = () => {
    if (!ionetMetadata?.deployment_id) {
      return;
    }
    const targetUrl = `/console/deployment?deployment_id=${ionetMetadata.deployment_id}`;
    window.open(targetUrl, '_blank', 'noopener');
  };
  const [_verifyLoading, setVerifyLoading] = useState(false);
  const statusCodeRiskConfirmResolverRef = useRef<
    ((confirmed: boolean) => void) | null
  >(null);
  const [statusCodeRiskConfirmVisible, setStatusCodeRiskConfirmVisible] =
    useState(false);
  const [statusCodeRiskDetailItems, setStatusCodeRiskDetailItems] = useState<
    string[]
  >([]);

  // 剪贴板连接信息自动检测
  const [clipboardConfig, setClipboardConfig] =
    useState<ReturnType<typeof parseChannelConnectionString>>(null);

  // 高级设置折叠状态
  const [advancedSettingsOpen, setAdvancedSettingsOpen] = useState(false);
  const toggleAdvancedSettings = (open: boolean) => {
    setAdvancedSettingsOpen(open);
    localStorage.setItem(ADVANCED_SETTINGS_EXPANDED_KEY, String(open));
  };
  const formContainerRef = useRef<HTMLDivElement | null>(null);
  const doubaoApiClickCountRef = useRef(0);
  const initialBaseUrlRef = useRef('');
  const initialModelsRef = useRef<string[]>([]);
  const initialModelMappingRef = useRef('');
  const initialStatusCodeMappingRef = useRef('');
  const doubaoCodingPlanDeprecationMessage =
    'Doubao Coding Plan 不再允许新增。根据火山方舟文档，Coding 套餐额度仅适用于 AI Coding 产品内调用，不适用于单独 API 调用；在非 AI Coding 产品中使用对应的 Base URL 和 API Key 可能被视为违规，并可能导致订阅停用或账号封禁。';
  const canKeepDeprecatedDoubaoCodingPlan =
    initialBaseUrlRef.current === DEPRECATED_DOUBAO_CODING_PLAN_BASE_URL;
  const doubaoCodingPlanOptionLabel = (
    <Tooltip content={doubaoCodingPlanDeprecationMessage} position='left'>
      <span className='inline-flex items-center gap-2'>
        <span>Doubao Coding Plan</span>
      </span>
    </Tooltip>
  );

  // 2FA状态更新辅助函数
  // 使用通用安全验证 Hook
  const {
    isModalVisible,
    verificationMethods,
    verificationState,
    withVerification,
    executeVerification,
    cancelVerification,
    setVerificationCode,
    setVerificationPassword,
    switchVerificationMethod,
  } = useSecureVerification<ChannelKeyResponse & { key?: string }>();

  useEffect(() => {
    keyDisclosureRequestRef.current = null;
    setKeyDisplayState({ showModal: false, keyData: '' });
    cancelVerification();
    return () => {
      keyDisclosureRequestRef.current = null;
      cancelVerification();
    };
  }, [
    canRevealChannelKey,
    userState.user?.id,
    channelId,
    props.visible,
    cancelVerification,
  ]);

  const cancelKeyVerification = () => {
    keyDisclosureRequestRef.current = null;
    cancelVerification();
  };

  // 重置密钥显示状态
  const resetKeyDisplayState = () => {
    setKeyDisplayState({
      showModal: false,
      keyData: '',
    });
  };

  // 重置2FA验证状态
  const _reset2FAVerifyState = () => {
    setShow2FAVerifyModal(false);
    setVerifyCode('');
    setVerifyLoading(false);
  };

  const handleApiConfigSecretClick = () => {
    if (inputs.type !== 45) return;
    const next = doubaoApiClickCountRef.current + 1;
    doubaoApiClickCountRef.current = next;
    if (next >= 10) {
      setDoubaoApiEditUnlocked((unlocked) => {
        if (!unlocked) {
          showInfo(t('已解锁豆包自定义 API 地址编辑'));
        }
        return true;
      });
    }
  };

  // 渠道额外设置状态
  const [channelSettings, setChannelSettings] = useState<
    Partial<ChannelEditorValues>
  >({
    force_format: false,
    thinking_to_content: false,
    proxy: '',
    pass_through_body_enabled: false,
    system_prompt: '',
  });
  // 加载渠道时保留原始 setting JSON 的全部字段（含表单不认识的新版字段），
  // 保存时在其基础上覆盖表单字段，避免丢配置
  const originalSettingRef = useRef<JsonObject>({});
  // 任务插件选项（GET /api/task_plugin_options），供类型 60/61 下拉选择
  const [taskPluginOptions, setTaskPluginOptions] = useState<
    TaskPluginBindOption[]
  >([]);
  const showApiConfigCard = true; // 控制是否显示 API 配置卡片
  const getInitValues = () => ({ ...originInputs });

  // 处理渠道额外设置的更新
  const handleChannelSettingsChange = (
    key: keyof ChannelEditorValues,
    value: ChannelEditorValues[keyof ChannelEditorValues],
  ) => {
    // 更新内部状态
    setChannelSettings((prev) => ({ ...prev, [key]: value }));

    // 同步更新到表单字段
    if (formApiRef.current) {
      formApiRef.current.setValue(key, value);
    }

    // 同步更新inputs状态
    setInputs((prev) => ({ ...prev, [key]: value }));

    // 生成setting JSON并更新（保留原始未知字段）
    const newSettings = {
      ...(originalSettingRef.current || {}),
      ...channelSettings,
      [key]: value,
    };
    const settingsJson = JSON.stringify(newSettings);
    handleInputChange('setting', settingsJson);
  };

  const handleChannelOtherSettingsChange = (
    key: keyof ChannelEditorValues,
    value: ChannelEditorValues[keyof ChannelEditorValues],
  ) => {
    // 更新内部状态
    setChannelSettings((prev) => ({ ...prev, [key]: value }));

    // 同步更新到表单字段
    if (formApiRef.current) {
      formApiRef.current.setValue(key, value);
    }

    // 同步更新inputs状态
    setInputs((prev) => ({ ...prev, [key]: value }));

    // 需要更新settings，是一个json，例如{"azure_responses_version": "preview"}
    let settings: JsonObject = {};
    if (inputs.settings) {
      try {
        const parsed = parseChannelJson(inputs.settings);
        settings = isJsonObject(parsed) ? parsed : {};
      } catch (error) {
        console.error('解析设置失败:', error);
      }
    }
    if (
      value === undefined ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      (Array.isArray(value) &&
        value.every((item): item is string => typeof item === 'string'))
    )
      settings[key] = value;
    const settingsJson = JSON.stringify(settings);
    handleInputChange('settings', settingsJson);
  };

  const applyClipboardConfig = (
    config: ReturnType<typeof parseChannelConnectionString>,
  ) => {
    if (!config) return;
    setInputs((prev) => ({
      ...prev,
      key: config.key,
      base_url: config.url,
    }));
    if (formApiRef.current) {
      formApiRef.current.setValue('key', config.key);
      formApiRef.current.setValue('base_url', config.url);
    }
    setClipboardConfig(null);
    showSuccess(t('连接信息已填入'));
  };

  const pasteFromClipboard = async () => {
    if (!navigator?.clipboard?.readText) {
      showError(t('无法读取剪贴板'));
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      const parsed = parseChannelConnectionString(text);
      if (parsed) {
        applyClipboardConfig(parsed);
      } else {
        showInfo(t('剪贴板中未检测到连接信息'));
      }
    } catch {
      showError(t('无法读取剪贴板'));
    }
  };

  const isIonetLocked = isIonetChannel && isEdit;

  const handleModelsChange = (models: readonly unknown[]) => {
    const normalizedModels = Array.isArray(models)
      ? Array.from(
          new Set(
            models.map((model) => String(model || '').trim()).filter(Boolean),
          ),
        )
      : [];
    const settings = pruneModelGroupOverrides(
      inputs.settings,
      normalizedModels,
    );
    formApiRef.current?.setValue('settings', settings);
    formApiRef.current?.setValue('models', normalizedModels);
    setInputs((previous) => ({
      ...previous,
      models: normalizedModels,
      settings,
    }));
  };

  const handleModelGroupsChange = (model: string, groups: string[]) => {
    const settings = updateModelGroupOverride(inputs.settings, model, groups);
    formApiRef.current?.setValue('settings', settings);
    setInputs((previous) => ({ ...previous, settings }));
  };

  const handleInputChange = (
    name: keyof ChannelEditorValues,
    value: ChannelEditorValues[keyof ChannelEditorValues],
  ) => {
    if (name === 'models') {
      handleModelsChange(Array.isArray(value) ? value : []);
      return;
    }
    if (
      isIonetChannel &&
      isEdit &&
      ['type', 'key', 'base_url'].includes(name)
    ) {
      return;
    }
    if (formApiRef.current) {
      formApiRef.current.setValue(name, value);
    }

    if (
      name === 'base_url' &&
      typeof value === 'string' &&
      value.endsWith('/v1')
    ) {
      Modal.confirm({
        title: '警告',
        content:
          '不需要在末尾加/v1，New API会自动处理，添加后可能导致请求失败，是否继续？',
        onOk: () => {
          setInputs((inputs) => ({ ...inputs, [name]: value }));
        },
      });
      return;
    }
    setInputs((inputs) => ({ ...inputs, [name]: value }));
    if (name === 'type') {
      let localModels: string[] = [];
      switch (value) {
        case 2:
          localModels = [
            'mj_imagine',
            'mj_variation',
            'mj_reroll',
            'mj_blend',
            'mj_upscale',
            'mj_describe',
            'mj_uploads',
          ];
          break;
        case 5:
          localModels = [
            'swap_face',
            'mj_imagine',
            'mj_video',
            'mj_edits',
            'mj_variation',
            'mj_reroll',
            'mj_blend',
            'mj_upscale',
            'mj_describe',
            'mj_zoom',
            'mj_shorten',
            'mj_modal',
            'mj_inpaint',
            'mj_custom_zoom',
            'mj_high_variation',
            'mj_low_variation',
            'mj_pan',
            'mj_uploads',
          ];
          break;
        case 36:
          localModels = ['suno_music', 'suno_lyrics'];
          break;
        case 45:
          localModels =
            getChannelModels(
              typeof value === 'number' || typeof value === 'string'
                ? value
                : '',
            ) || [];
          setInputs((prevInputs) => ({
            ...prevInputs,
            base_url: 'https://ark.cn-beijing.volces.com',
          }));
          break;
        default:
          localModels =
            getChannelModels(
              typeof value === 'number' || typeof value === 'string'
                ? value
                : '',
            ) || [];
          break;
      }
      if (inputs.models.length === 0) {
        setInputs((inputs) => ({ ...inputs, models: localModels }));
      }
      setBasicModels(localModels);

      // 重置手动输入模式状态
      setUseManualInput(false);

      if (value === 57) {
        setBatch(false);
        setMultiToSingle(false);
        setMultiKeyMode('random');
        setVertexKeys([]);
        setVertexFileList([]);
        if (formApiRef.current) {
          formApiRef.current.setValue('vertex_files', []);
        }
        setInputs((prev) => ({ ...prev, vertex_files: [] }));
      }
    }
    //setAutoBan
  };

  const formatJsonField = (
    fieldName:
      | 'key'
      | 'model_mapping'
      | 'param_override'
      | 'status_code_mapping'
      | 'header_override',
  ) => {
    const rawValue = (inputs[fieldName] ?? '').trim();
    if (!rawValue) return;

    try {
      const parsed = parseChannelJson(rawValue);
      handleInputChange(fieldName, JSON.stringify(parsed, null, 2));
    } catch (error) {
      showError(`${t('JSON格式错误')}: ${channelErrorMessage(error)}`);
    }
  };

  const formatUnixTime = (timestamp: number | undefined) => {
    const value = Number(timestamp || 0);
    if (!value) {
      return t('暂无');
    }
    return new Date(value * 1000).toLocaleString();
  };

  const copyParamOverrideJson = async () => {
    const raw =
      typeof inputs.param_override === 'string'
        ? inputs.param_override.trim()
        : '';
    if (!raw) {
      showInfo(t('暂无可复制 JSON'));
      return;
    }

    let content = raw;
    if (verifyJSON(raw)) {
      try {
        content = JSON.stringify(parseChannelJson(raw), null, 2);
      } catch (_error) {
        content = raw;
      }
    }

    const ok = await copy(content);
    if (ok) {
      showSuccess(t('参数覆盖 JSON 已复制'));
    } else {
      showError(t('复制失败'));
    }
  };

  const parseParamOverrideInput = () => {
    const raw =
      typeof inputs.param_override === 'string'
        ? inputs.param_override.trim()
        : '';
    if (!raw) return null;
    if (!verifyJSON(raw)) {
      throw new Error(t('当前参数覆盖不是合法的 JSON'));
    }
    return parseChannelJson(raw);
  };

  const applyParamOverrideTemplate = (
    templateType = 'operations',
    applyMode = 'fill',
  ) => {
    try {
      const parsedCurrent = parseParamOverrideInput();
      if (templateType === 'legacy') {
        if (applyMode === 'fill') {
          handleInputChange(
            'param_override',
            JSON.stringify(PARAM_OVERRIDE_LEGACY_TEMPLATE, null, 2),
          );
          return;
        }
        const currentLegacy =
          parsedCurrent &&
          typeof parsedCurrent === 'object' &&
          !Array.isArray(parsedCurrent) &&
          !Array.isArray(parsedCurrent.operations)
            ? parsedCurrent
            : {};
        const merged = {
          ...PARAM_OVERRIDE_LEGACY_TEMPLATE,
          ...currentLegacy,
        };
        handleInputChange('param_override', JSON.stringify(merged, null, 2));
        return;
      }

      if (applyMode === 'fill') {
        handleInputChange(
          'param_override',
          JSON.stringify(PARAM_OVERRIDE_OPERATIONS_TEMPLATE, null, 2),
        );
        return;
      }
      const currentOperations =
        parsedCurrent &&
        typeof parsedCurrent === 'object' &&
        !Array.isArray(parsedCurrent) &&
        Array.isArray(parsedCurrent.operations)
          ? parsedCurrent.operations
          : [];
      const merged = {
        operations: [
          ...currentOperations,
          ...PARAM_OVERRIDE_OPERATIONS_TEMPLATE.operations,
        ],
      };
      handleInputChange('param_override', JSON.stringify(merged, null, 2));
    } catch (error) {
      showError(channelErrorMessage(error) || t('模板应用失败'));
    }
  };

  const clearParamOverride = () => {
    handleInputChange('param_override', '');
  };

  // 已用量由后端按当前窗口计算，过期的滚动窗口在这里会回到 0
  const refreshQuotaUsage = async () => {
    const raw = await API.get(`/api/channel/${channelId}/quota`);
    const res = { data: channelResponse(raw.data, isChannelQuota) };
    const scope = res?.data?.data?.scopes?.find((item) => !item.model);
    if (!scope) {
      return;
    }
    setQuotaUsage({
      daily: Number(scope.daily?.used) || 0,
      weekly: Number(scope.weekly?.used) || 0,
      total: Number(scope.total?.used) || 0,
    });
  };

  const resetChannelQuota = () => {
    if (!isEdit) {
      return;
    }
    Modal.confirm({
      title: t('重置额度用量'),
      content: t('将清零当前已用额度，额度上限保持不变，是否继续？'),
      onOk: async () => {
        const raw = await API.post(`/api/channel/${channelId}/quota/reset`, {});
        const res = { data: channelEnvelope(raw.data) };
        if (res?.data?.success) {
          await refreshQuotaUsage();
          showSuccess(t('额度用量已清零'));
        } else {
          showError(res?.data?.message || t('清零失败'));
        }
      },
    });
  };

  const loadChannel = async () => {
    setLoading(true);
    const raw = await API.get(`/api/channel/${channelId}`);
    const res = { data: channelResponse(raw.data, isChannel) };
    if (res === undefined) {
      return;
    }
    const { success, message, data: wire } = res.data;
    if (success) {
      // Preserve every wire member and its null/absent value. This mirrors the
      // legacy load transformation; Semi setValues updates registered fields only.
      const data: ChannelEditorValues = {
        ...wire,
        models: wire.models === '' ? [] : wire.models.split(','),
        groups: wire.group === '' ? [] : wire.group.split(','),
      };
      if (data.model_mapping !== '') {
        data.model_mapping = JSON.stringify(
          parseChannelJson(data.model_mapping),
          null,
          2,
        );
      }
      const chInfo = data.channel_info;
      const isMulti = chInfo?.is_multi_key === true;
      setIsMultiKeyChannel(isMulti);
      if (isMulti) {
        setBatch(true);
        setMultiToSingle(true);
        const modeVal = chInfo?.multi_key_mode || 'random';
        setMultiKeyMode(modeVal);
        data.multi_key_mode = modeVal;
      } else {
        setBatch(false);
        setMultiToSingle(false);
      }
      // 解析渠道额外设置并合并到data中；原始 setting 对象整体保留，
      // 保存时原样带回未知字段（新版后端新增配置不会被丢弃）
      const { fields: settingFields, original: originalSetting } =
        parseChannelSettingFields(
          typeof data.setting === 'string' ? data.setting : undefined,
          data.type,
        );
      originalSettingRef.current = originalSetting;
      Object.assign(data, settingFields);

      if (data.settings) {
        try {
          const parsedSettingsValue = parseChannelJson(data.settings);
          const parsedSettings = isJsonObject(parsedSettingsValue)
            ? parsedSettingsValue
            : {};
          data.azure_responses_version =
            typeof parsedSettings.azure_responses_version === 'string'
              ? parsedSettings.azure_responses_version
              : '';
          // 读取 Vertex 密钥格式
          data.vertex_key_type =
            typeof parsedSettings.vertex_key_type === 'string' &&
            parsedSettings.vertex_key_type
              ? parsedSettings.vertex_key_type
              : 'json';
          // 读取 AWS 密钥格式和区域
          data.aws_key_type =
            typeof parsedSettings.aws_key_type === 'string' &&
            parsedSettings.aws_key_type
              ? parsedSettings.aws_key_type
              : 'ak_sk';
          // 读取企业账户设置
          data.is_enterprise_account =
            parsedSettings.openrouter_enterprise === true;
          // 读取字段透传控制设置
          data.allow_service_tier = parsedSettings.allow_service_tier === true;
          data.disable_store = parsedSettings.disable_store === true;
          data.allow_safety_identifier =
            parsedSettings.allow_safety_identifier === true;
          data.allow_include_obfuscation =
            parsedSettings.allow_include_obfuscation === true;
          data.allow_inference_geo =
            parsedSettings.allow_inference_geo === true;
          data.allow_speed = parsedSettings.allow_speed === true;
          data.claude_beta_query = parsedSettings.claude_beta_query === true;
          data.upstream_model_update_check_enabled =
            parsedSettings.upstream_model_update_check_enabled === true;
          data.upstream_model_update_auto_sync_enabled =
            parsedSettings.upstream_model_update_auto_sync_enabled === true;
          data.upstream_model_update_last_check_time =
            Number(parsedSettings.upstream_model_update_last_check_time) || 0;
          data.upstream_model_update_last_detected_models = Array.isArray(
            parsedSettings.upstream_model_update_last_detected_models,
          )
            ? parsedSettings.upstream_model_update_last_detected_models.filter(
                (model): model is string => typeof model === 'string',
              )
            : [];
          data.upstream_model_update_ignored_models = Array.isArray(
            parsedSettings.upstream_model_update_ignored_models,
          )
            ? parsedSettings.upstream_model_update_ignored_models
                .map((value) => serviceText(value ?? ''))
                .join(',')
            : '';
          const quota = isJsonObject(parsedSettings.quota)
            ? parsedSettings.quota
            : {};
          data.quota_enabled = quota.enabled === true;
          data.quota_daily_limit = Number(quota.daily_limit) || 0;
          data.quota_weekly_limit = Number(quota.weekly_limit) || 0;
          data.quota_total_limit = Number(quota.total_limit) || 0;
          data.quota_daily_reset_mode =
            typeof quota.daily_reset_mode === 'string' && quota.daily_reset_mode
              ? quota.daily_reset_mode
              : 'rolling';
          data.quota_daily_reset_hour = Number(quota.daily_reset_hour) || 0;
          data.quota_weekly_reset_mode =
            typeof quota.weekly_reset_mode === 'string' &&
            quota.weekly_reset_mode
              ? quota.weekly_reset_mode
              : 'rolling';
          data.quota_weekly_reset_day = Number(quota.weekly_reset_day) || 0;
          data.quota_weekly_reset_hour = Number(quota.weekly_reset_hour) || 0;
          data.quota_reset_timezone =
            typeof quota.reset_timezone === 'string' && quota.reset_timezone
              ? quota.reset_timezone
              : 'UTC';
          data.quota_model_overrides = formatModelQuotaOverrides(
            parsedSettings.model_quotas,
          );
          data.upstream_ratio = Number(parsedSettings.upstream_ratio) || 0;
          data.upstream_model_ratios = formatModelUpstreamRatios(
            parsedSettings.model_upstream_ratios,
          );
          setQuotaUsage({
            daily: Number(quota.daily_used) || 0,
            weekly: Number(quota.weekly_used) || 0,
            total: Number(quota.total_used) || 0,
          });
          refreshQuotaUsage().catch(() => {});
          // 高级自定义渠道（58）：路由配置存放在 settings JSON 的
          // advanced_custom 字段（对象），编辑时序列化为字符串
          data.advanced_custom = parseAdvancedCustomFormValue(data.settings);
        } catch (error) {
          console.error('解析其他设置失败:', error);
          data.azure_responses_version = '';
          data.region = '';
          data.vertex_key_type = 'json';
          data.aws_key_type = 'ak_sk';
          data.advanced_custom = '';
          data.is_enterprise_account = false;
          data.allow_service_tier = false;
          data.disable_store = false;
          data.allow_safety_identifier = false;
          data.allow_include_obfuscation = false;
          data.allow_inference_geo = false;
          data.allow_speed = false;
          data.claude_beta_query = false;
          data.upstream_model_update_check_enabled = false;
          data.upstream_model_update_auto_sync_enabled = false;
          data.upstream_model_update_last_check_time = 0;
          data.upstream_model_update_last_detected_models = [];
          data.upstream_model_update_ignored_models = '';
          data.quota_enabled = false;
          data.quota_daily_limit = 0;
          data.quota_weekly_limit = 0;
          data.quota_total_limit = 0;
          data.quota_model_overrides = '';
          data.upstream_ratio = 0;
          data.upstream_model_ratios = '';
        }
      } else {
        // 兼容历史数据：老渠道没有 settings 时，默认按 json 展示
        data.vertex_key_type = 'json';
        data.aws_key_type = 'ak_sk';
        data.advanced_custom = '';
        data.is_enterprise_account = false;
        data.allow_service_tier = false;
        data.disable_store = false;
        data.allow_safety_identifier = false;
        data.allow_include_obfuscation = false;
        data.allow_inference_geo = false;
        data.allow_speed = false;
        data.claude_beta_query = false;
        data.upstream_model_update_check_enabled = false;
        data.upstream_model_update_auto_sync_enabled = false;
        data.upstream_model_update_last_check_time = 0;
        data.upstream_model_update_last_detected_models = [];
        data.upstream_model_update_ignored_models = '';
        data.quota_enabled = false;
        data.quota_daily_limit = 0;
        data.quota_weekly_limit = 0;
        data.quota_total_limit = 0;
        data.quota_model_overrides = '';
        data.upstream_ratio = 0;
        data.upstream_model_ratios = '';
      }

      if (
        data.type === 45 &&
        (!data.base_url ||
          (typeof data.base_url === 'string' && data.base_url.trim() === ''))
      ) {
        data.base_url = 'https://ark.cn-beijing.volces.com';
      }

      initialBaseUrlRef.current = data.base_url || '';
      setSavedModelGroupOptions([
        ...new Set(
          Object.values(readModelGroupOverrides(data.settings)).flat(),
        ),
      ]);
      setInputs(data);
      if (formApiRef.current) {
        formApiRef.current.setValues(data);
      }
      if (data.auto_ban === 0) {
        setAutoBan(false);
      } else {
        setAutoBan(true);
      }
      // 同步企业账户状态
      setIsEnterpriseAccount(data.is_enterprise_account || false);
      setBasicModels(getChannelModels(data.type) || []);
      // 同步更新channelSettings状态显示
      setChannelSettings({
        force_format: data.force_format,
        thinking_to_content: data.thinking_to_content,
        proxy: data.proxy,
        pass_through_body_enabled: data.pass_through_body_enabled,
        responses_websocket_enabled: data.responses_websocket_enabled,
        auto_convert_chat_to_responses:
          data.auto_convert_chat_to_responses || false,
        http_protocol: data.http_protocol,
        http2_connection_shards: data.http2_connection_shards,
        tls_insecure_skip_verify: data.tls_insecure_skip_verify || false,
        task_plugin_key: data.task_plugin_key,
        task_extend_plugin_keys: data.task_extend_plugin_keys,
        system_prompt: data.system_prompt,
        system_prompt_override: data.system_prompt_override || false,
      });
      initialModelsRef.current = (data.models || [])
        .map((model) => (model || '').trim())
        .filter(Boolean);
      initialModelMappingRef.current = data.model_mapping || '';
      initialStatusCodeMappingRef.current = data.status_code_mapping || '';

      let parsedIonet: IonetChannelMetadata | null = null;
      if (data.other_info) {
        try {
          const maybeMeta = parseChannelJson(data.other_info);
          if (isIonetMetadata(maybeMeta)) {
            parsedIonet = maybeMeta;
          }
        } catch (_error) {
          // ignore parse error
        }
      }
      const managedByIonet = !!parsedIonet;
      setIsIonetChannel(managedByIonet);
      setIonetMetadata(parsedIonet);

      // Smart expand: auto-open advanced settings if any advanced field has a value
      const hasAdvancedValues =
        (data.model_mapping && data.model_mapping.trim()) ||
        (data.param_override && data.param_override.trim()) ||
        (data.status_code_mapping && data.status_code_mapping.trim()) ||
        (data.header_override && data.header_override.trim()) ||
        (data.tag && data.tag.trim()) ||
        (data.remark && data.remark.trim()) ||
        (data.priority && data.priority !== 0) ||
        (data.weight && data.weight !== 0) ||
        (data.proxy && data.proxy.trim()) ||
        (data.system_prompt && data.system_prompt.trim()) ||
        data.thinking_to_content ||
        data.pass_through_body_enabled ||
        data.auto_convert_chat_to_responses ||
        data.force_format ||
        data.claude_beta_query ||
        data.system_prompt_override;
      if (hasAdvancedValues) {
        setAdvancedSettingsOpen(true);
      }
    } else {
      showError(message);
    }
    setLoading(false);
  };

  const fetchUpstreamModelList = async (
    _name: string,
    options: { silent?: boolean } = {},
  ) => {
    const silent = !!options.silent;
    // if (inputs['type'] !== 1) {
    //   showError(t('仅支持 OpenAI 接口格式'));
    //   return;
    // }
    setLoading(true);
    const models: string[] = [];
    let err = false;

    if (isEdit) {
      // 如果是编辑模式，使用已有的 channelId 获取模型列表
      const raw = await API.get('/api/channel/fetch_models/' + channelId, {
        skipErrorHandler: true,
      });
      const res = {
        data: channelResponse(raw.data, (value): value is string[] =>
          isList(value, isString),
        ),
      };
      if (res && res.data && res.data.success) {
        models.push(...res.data.data);
      } else {
        err = true;
      }
    } else {
      // 如果是新建模式，通过后端代理获取模型列表
      if (!inputs?.['key']) {
        showError(t('请填写密钥'));
        err = true;
      } else {
        try {
          const raw = await API.post(
            '/api/channel/fetch_models',
            {
              base_url: inputs['base_url'],
              type: inputs['type'],
              key: inputs['key'],
            },
            { skipErrorHandler: true },
          );

          const res = {
            data: channelResponse(raw.data, (value): value is string[] =>
              isList(value, isString),
            ),
          };
          if (res && res.data && res.data.success) {
            models.push(...res.data.data);
          } else {
            err = true;
          }
        } catch (_error) {
          console.error('Error fetching models');
          err = true;
        }
      }
    }

    if (!err) {
      const uniqueModels = Array.from(new Set(models));
      setFetchedModels(uniqueModels);
      if (!silent) {
        setModelModalVisible(true);
      }
      setLoading(false);
      return uniqueModels;
    } else {
      showError(t('获取模型列表失败'));
    }
    setLoading(false);
    return null;
  };

  const openModelMappingValueModal = async ({
    pairKey,
    value,
  }: {
    pairKey: string;
    value: unknown;
  }) => {
    const mappingKey = String(pairKey ?? '').trim();
    if (!mappingKey) return;

    if (!MODEL_FETCHABLE_CHANNEL_TYPES.has(inputs.type)) {
      return;
    }

    let modelsToUse = fetchedModels;
    if (!Array.isArray(modelsToUse) || modelsToUse.length === 0) {
      const fetched = await fetchUpstreamModelList('models', { silent: true });
      if (Array.isArray(fetched)) {
        modelsToUse = fetched;
      }
    }

    if (!Array.isArray(modelsToUse) || modelsToUse.length === 0) {
      showInfo(t('暂无模型'));
      return;
    }

    const normalizedModelsToUse = Array.from(
      new Set(
        modelsToUse.map((model) => String(model ?? '').trim()).filter(Boolean),
      ),
    );
    const currentValue = serviceText(value ?? '').trim();

    setModelMappingValueModalModels(normalizedModelsToUse);
    setModelMappingValueKey(mappingKey);
    setModelMappingValueSelected(
      normalizedModelsToUse.includes(currentValue) ? currentValue : '',
    );
    setModelMappingValueModalVisible(true);
  };

  const fetchModels = async () => {
    try {
      const raw = await API.get(`/api/channel/models`);
      const res = {
        data: channelResponse(raw.data, (value): value is { id: string }[] =>
          isList(
            value,
            (item): item is { id: string } =>
              isObject(item) && isString(item.id),
          ),
        ),
      };
      if (!res.data.success) return;
      const localModelOptions = res.data.data.map((model) => {
        const id = (model.id || '').trim();
        return {
          key: id,
          label: id,
          value: id,
        };
      });
      setOriginModelOptions(localModelOptions);
      setFullModels(res.data.data.map((model) => model.id));
      setBasicModels(
        res.data.data
          .filter((model) => {
            return model.id.startsWith('gpt-') || model.id.startsWith('text-');
          })
          .map((model) => model.id),
      );
    } catch (error) {
      showError(channelErrorMessage(error));
    }
  };

  const fetchGroups = async () => {
    try {
      const raw = await API.get(`/api/group/`);
      const res = {
        data: channelResponse(raw.data, (value): value is string[] =>
          isList(value, isString),
        ),
      };
      if (!res.data.success) return;
      if (res === undefined) {
        return;
      }
      setGroupOptions(
        res.data.data.map((group) => ({
          label: group,
          value: group,
        })),
      );
    } catch (error) {
      showError(channelErrorMessage(error));
    }
  };

  const fetchModelGroups = async () => {
    try {
      const raw = await API.get('/api/prefill_group?type=model');
      const res = {
        data: channelResponse(
          raw.data,
          (value): value is { name: string; items: string[] | string }[] =>
            isList(
              value,
              (item): item is { name: string; items: string[] | string } =>
                isObject(item) &&
                isString(item.name) &&
                (isList(item.items, isString) || isString(item.items)),
            ),
        ),
      };
      if (res?.data?.success) {
        setModelGroups(res.data.data || []);
      }
    } catch (_error) {
      // ignore
    }
  };

  // Server-side RootAuth remains authoritative; discard late results after
  // closing, switching channels/accounts, or losing super-admin privileges.
  const handleShow2FAModal = async () => {
    if (!canRevealChannelKey || !props.visible || channelId === undefined)
      return;
    const request = {};
    keyDisclosureRequestRef.current = request;
    try {
      await withVerification(
        async (proofToken) => {
          if (keyDisclosureRequestRef.current !== request)
            return { success: false };
          const result =
            await createApiCalls.viewChannelKey(channelId)(proofToken);
          if (keyDisclosureRequestRef.current !== request)
            return { success: false };
          if (result.success && result.data?.key) {
            showSuccess(t('密钥获取成功'));
            setKeyDisplayState({ showModal: true, keyData: result.data.key });
          }
          return result;
        },
        {
          title: t('查看渠道密钥'),
          description: t('为了保护账户安全，请验证您的身份。'),
          preferredMethod: 'passkey',
          scope: 'channel.key.read',
          context: { channel_id: channelId },
        },
      );
      if (keyDisclosureRequestRef.current === null) cancelVerification();
    } catch (error) {
      if (keyDisclosureRequestRef.current !== request) return;
      console.error('Failed to view channel key');
      showError(channelErrorMessage(error) || t('获取密钥失败'));
    }
  };

  const handleCodexOAuthGenerated = (key: string) => {
    handleInputChange('key', key);
    formatJsonField('key');
  };

  const handleRefreshCodexCredential = async () => {
    if (!isEdit) return;

    setCodexCredentialRefreshing(true);
    try {
      const raw = await API.post(
        `/api/channel/${channelId}/codex/refresh`,
        {},
        { skipErrorHandler: true },
      );
      const res = { data: channelEnvelope(raw.data) };
      if (!res?.data?.success) {
        throw new Error(res?.data?.message || 'Failed to refresh credential');
      }
      showSuccess(t('凭证已刷新'));
    } catch (error) {
      showError(channelErrorMessage(error) || t('刷新失败'));
    } finally {
      setCodexCredentialRefreshing(false);
    }
  };

  useEffect(() => {
    if (inputs.type !== 45) {
      doubaoApiClickCountRef.current = 0;
      setDoubaoApiEditUnlocked(false);
    }
  }, [inputs.type]);

  useEffect(() => {
    const modelMap = new Map<string, ChannelOption>();

    originModelOptions.forEach((option) => {
      const v = (option.value || '').trim();
      if (!modelMap.has(v)) {
        modelMap.set(v, option);
      }
    });

    inputs.models.forEach((model) => {
      const v = (model || '').trim();
      if (!modelMap.has(v)) {
        modelMap.set(v, {
          key: v,
          label: v,
          value: v,
        });
      }
    });

    const categories = getModelCategories(t);
    const optionsWithIcon = Array.from(modelMap.values()).map((opt) => {
      const modelName = opt.value;
      let icon = null;
      for (const [key, category] of Object.entries(categories)) {
        if (key !== 'all' && category.filter({ model_name: modelName })) {
          icon = category.icon;
          break;
        }
      }
      return {
        ...opt,
        label: (
          <span className='flex items-center gap-1'>
            {icon}
            {modelName}
          </span>
        ),
      };
    });

    setModelOptions(optionsWithIcon);
  }, [originModelOptions, inputs.models, t]);

  useEffect(() => {
    void fetchModels().then();
    void fetchGroups().then();
    if (!isEdit) {
      initialBaseUrlRef.current = '';
      setInputs(originInputs);
      if (formApiRef.current) {
        formApiRef.current.setValues(originInputs);
      }
      const localModels = getChannelModels(inputs.type) || [];
      setBasicModels(localModels);
      setInputs((inputs) => ({ ...inputs, models: localModels }));
    }
  }, [props.editingChannel.id]);

  useEffect(() => {
    if (formApiRef.current) {
      formApiRef.current.setValues(inputs);
    }
  }, [inputs]);

  useEffect(() => {
    setModelSearchValue('');
    if (props.visible) {
      if (isEdit) {
        void loadChannel();
      } else {
        formApiRef.current?.setValues(getInitValues());
        try {
          navigator?.clipboard
            ?.readText()
            ?.then((text) => {
              const parsed = parseChannelConnectionString(text);
              if (parsed) {
                setClipboardConfig(parsed);
              }
            })
            .catch(() => {});
        } catch {}
      }
      void fetchModelGroups();
      // 重置手动输入模式状态
      setUseManualInput(false);
      // 编辑模式下恢复用户偏好，创建模式一律折叠
      setAdvancedSettingsOpen(
        isEdit &&
          localStorage.getItem(ADVANCED_SETTINGS_EXPANDED_KEY) === 'true',
      );
    } else {
      // 统一的模态框关闭重置逻辑
      resetModalState();
    }
  }, [props.visible, channelId]);

  useEffect(() => {
    if (!isEdit) {
      initialModelsRef.current = [];
      initialModelMappingRef.current = '';
      initialStatusCodeMappingRef.current = '';
    }
  }, [isEdit, props.visible]);

  useEffect(() => {
    return () => {
      if (statusCodeRiskConfirmResolverRef.current) {
        statusCodeRiskConfirmResolverRef.current(false);
        statusCodeRiskConfirmResolverRef.current = null;
      }
    };
  }, []);

  // 任务插件选项：类型 60/61 需要通过下拉选择插件，
  // 选项来自 /api/task_plugin_options（metadata 带 baseUrl 与模型列表）
  useEffect(() => {
    if (inputs.type !== 61 && inputs.type !== 60) {
      return undefined;
    }
    let cancelled = false;
    getTaskPluginBindOptions()
      .then((options) => {
        if (cancelled) {
          return;
        }
        setTaskPluginOptions(options);
      })
      .catch(() => {
        // 获取插件选项失败不打断表单，仅提示
      });
    return () => {
      cancelled = true;
    };
  }, [inputs.type]);

  // 统一的模态框重置函数
  const resetModalState = () => {
    resolveStatusCodeRiskConfirm(false);
    formApiRef.current?.reset();
    // 重置渠道设置状态
    setChannelSettings({
      force_format: false,
      thinking_to_content: false,
      proxy: '',
      pass_through_body_enabled: false,
      responses_websocket_enabled: false,
      auto_convert_chat_to_responses: false,
      http_protocol: 'auto',
      http2_connection_shards: 1,
      tls_insecure_skip_verify: false,
      task_plugin_key: '',
      task_extend_plugin_keys: [],
      system_prompt: '',
      system_prompt_override: false,
    });
    originalSettingRef.current = {};
    setSavedModelGroupOptions([]);
    // 重置密钥模式状态
    setKeyMode('append');
    // 重置企业账户状态
    setIsEnterpriseAccount(false);
    // 重置豆包隐藏入口状态
    setDoubaoApiEditUnlocked(false);
    doubaoApiClickCountRef.current = 0;
    setModelSearchValue('');
    // 重置高级设置折叠状态
    setAdvancedSettingsOpen(false);
    // 清空表单中的key_mode字段
    if (formApiRef.current) {
      formApiRef.current.setValue('key_mode', undefined);
    }
    // 重置本地输入，避免下次打开残留上一次的 JSON 字段值
    setInputs(getInitValues());
    // 重置密钥显示状态
    resetKeyDisplayState();
    // 重置剪贴板检测状态
    setClipboardConfig(null);
  };

  const handleVertexUploadChange = ({ fileList }: OnChangeProps) => {
    vertexErroredNames.current.clear();
    void (async () => {
      let validFiles: FileItem[] = [];
      let keys: JsonValue[] = [];
      const errorNames: string[] = [];
      for (const item of fileList) {
        const fileObj = item.fileInstance;
        if (!fileObj) continue;
        try {
          const txt = await fileObj.text();
          keys.push(parseChannelJson(txt));
          validFiles.push(item);
        } catch (_err) {
          if (!vertexErroredNames.current.has(item.name || '')) {
            errorNames.push(item.name || '');
            vertexErroredNames.current.add(item.name || '');
          }
        }
      }

      // 非批量模式下只保留一个文件（最新选择的），避免重复叠加
      if (!batch && validFiles.length > 1) {
        validFiles = [validFiles[validFiles.length - 1]];
        keys = [keys[keys.length - 1]];
      }

      setVertexKeys(keys);
      setVertexFileList(validFiles);
      if (formApiRef.current) {
        formApiRef.current.setValue('vertex_files', validFiles);
      }
      setInputs((prev) => ({ ...prev, vertex_files: validFiles }));

      if (errorNames.length > 0) {
        showError(
          t('以下文件解析失败，已忽略：{{list}}', {
            list: errorNames.join(', '),
          }),
        );
      }
    })();
  };

  const confirmMissingModelMappings = (missingModels: string[]) =>
    new Promise<'cancel' | 'submit' | 'add'>((resolve) => {
      const modal = Modal.confirm({
        title: t('模型未加入列表，可能无法调用'),
        content: (
          <div className='text-sm leading-6'>
            <div>
              {t(
                '模型重定向里的下列模型尚未添加到“模型”列表，调用时会因为缺少可用模型而失败：',
              )}
            </div>
            <div className='font-mono text-xs break-all text-red-600 mt-1'>
              {missingModels.join(', ')}
            </div>
            <div className='mt-2'>
              {t(
                '你可以在“自定义模型名称”处手动添加它们，然后点击填入后再提交，或者直接使用下方操作自动处理。',
              )}
            </div>
          </div>
        ),
        centered: true,
        footer: (
          <Space align='center' className='w-full justify-end'>
            <Button
              type='tertiary'
              onClick={() => {
                modal.destroy();
                resolve('cancel');
              }}
            >
              {t('返回修改')}
            </Button>
            <Button
              type='primary'
              theme='light'
              onClick={() => {
                modal.destroy();
                resolve('submit');
              }}
            >
              {t('直接提交')}
            </Button>
            <Button
              type='primary'
              theme='solid'
              onClick={() => {
                modal.destroy();
                resolve('add');
              }}
            >
              {t('添加后提交')}
            </Button>
          </Space>
        ),
      });
    });

  const resolveStatusCodeRiskConfirm = (confirmed: boolean) => {
    setStatusCodeRiskConfirmVisible(false);
    setStatusCodeRiskDetailItems([]);
    if (statusCodeRiskConfirmResolverRef.current) {
      statusCodeRiskConfirmResolverRef.current(confirmed);
      statusCodeRiskConfirmResolverRef.current = null;
    }
  };

  const confirmStatusCodeRisk = (detailItems: string[]) =>
    new Promise<boolean>((resolve) => {
      statusCodeRiskConfirmResolverRef.current = resolve;
      setStatusCodeRiskDetailItems(detailItems);
      setStatusCodeRiskConfirmVisible(true);
    });

  const hasModelConfigChanged = (
    normalizedModels: string[],
    modelMappingStr: string | null | undefined,
  ) => {
    if (!isEdit) return true;
    const initialModels = initialModelsRef.current;
    if (normalizedModels.length !== initialModels.length) {
      return true;
    }
    for (let i = 0; i < normalizedModels.length; i++) {
      if (normalizedModels[i] !== initialModels[i]) {
        return true;
      }
    }
    const normalizedMapping = (modelMappingStr || '').trim();
    const initialMapping = (initialModelMappingRef.current || '').trim();
    return normalizedMapping !== initialMapping;
  };

  const submit = async () => {
    const formValues: Partial<ChannelEditorValues> = formApiRef.current
      ? formApiRef.current.getValues()
      : {};
    const localInputs = { ...formValues };
    localInputs.param_override = inputs.param_override;
    localInputs.settings = inputs.settings;

    if (localInputs.type === 57) {
      if (batch) {
        showInfo(t('Codex 渠道不支持批量创建'));
        return;
      }

      const rawKey = (localInputs.key || '').trim();
      if (!isEdit && rawKey === '') {
        showInfo(t('请输入密钥！'));
        return;
      }

      if (rawKey !== '') {
        if (!verifyJSON(rawKey)) {
          showInfo(t('密钥必须是合法的 JSON 格式！'));
          return;
        }
        try {
          const parsed = parseChannelJson(rawKey);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            showInfo(t('密钥必须是 JSON 对象'));
            return;
          }
          const accessToken = serviceText(parsed.access_token || '').trim();
          const accountId = serviceText(parsed.account_id || '').trim();
          if (!accessToken) {
            showInfo(t('密钥 JSON 必须包含 access_token'));
            return;
          }
          if (!accountId) {
            showInfo(t('密钥 JSON 必须包含 account_id'));
            return;
          }
          localInputs.key = JSON.stringify(parsed);
        } catch (_error) {
          showInfo(t('密钥必须是合法的 JSON 格式！'));
          return;
        }
      }
    }

    if (localInputs.type === 41) {
      const keyType = localInputs.vertex_key_type || 'json';
      if (keyType === 'api_key') {
        // 直接作为普通字符串密钥处理
        if (!isEdit && (!localInputs.key || localInputs.key.trim() === '')) {
          showInfo(t('请输入密钥！'));
          return;
        }
      } else {
        // JSON 服务账号密钥
        if (useManualInput) {
          if (localInputs.key && localInputs.key.trim() !== '') {
            try {
              const parsedKey = parseChannelJson(localInputs.key);
              localInputs.key = JSON.stringify(parsedKey);
            } catch (_err) {
              showError(t('密钥格式无效，请输入有效的 JSON 格式密钥'));
              return;
            }
          } else if (!isEdit) {
            showInfo(t('请输入密钥！'));
            return;
          }
        } else {
          // 文件上传模式
          let keys = vertexKeys;
          if (keys.length === 0 && vertexFileList.length > 0) {
            try {
              const parsed = await Promise.all(
                vertexFileList.map(async (item) => {
                  const fileObj = item.fileInstance;
                  if (!fileObj) return null;
                  const txt = await fileObj.text();
                  return parseChannelJson(txt);
                }),
              );
              keys = parsed.filter(Boolean);
            } catch (err) {
              showError(
                t('解析密钥文件失败: {{msg}}', {
                  msg: channelErrorMessage(err),
                }),
              );
              return;
            }
          }
          if (keys.length === 0) {
            if (!isEdit) {
              showInfo(t('请上传密钥文件！'));
              return;
            } else {
              delete localInputs.key;
            }
          } else {
            localInputs.key = batch
              ? JSON.stringify(keys)
              : JSON.stringify(keys[0]);
          }
        }
      }
    }

    // 如果是编辑模式且 key 为空字符串，避免提交空值覆盖旧密钥
    if (isEdit && (!localInputs.key || localInputs.key.trim() === '')) {
      delete localInputs.key;
    }
    delete localInputs.vertex_files;

    if (!isEdit && (!localInputs.name || !localInputs.key)) {
      showInfo(t('请填写渠道名称和渠道密钥！'));
      return;
    }
    if (!Array.isArray(localInputs.models) || localInputs.models.length === 0) {
      showInfo(t('请至少选择一个模型！'));
      return;
    }
    if (
      localInputs.type === 45 &&
      (!localInputs.base_url || localInputs.base_url.trim() === '')
    ) {
      showInfo(t('请输入API地址！'));
      return;
    }
    if (
      localInputs.type === CHANNEL_TYPE_TASK_PLUGIN &&
      !String(localInputs.task_plugin_key || '').trim()
    ) {
      showInfo(t('请选择任务插件！'));
      return;
    }
    if (localInputs.type === CHANNEL_TYPE_ADVANCED_CUSTOM) {
      const check = validateAdvancedCustomRaw(localInputs.advanced_custom);
      if (!check.ok) {
        showInfo(
          check.message === 'empty'
            ? t('高级自定义渠道需要填写路由配置！')
            : t(
                '高级自定义路由配置必须是包含 advanced_routes 数组的 JSON 对象！',
              ),
        );
        return;
      }
    }
    const hasModelMapping =
      typeof localInputs.model_mapping === 'string' &&
      localInputs.model_mapping.trim() !== '';
    let parsedModelMapping: JsonValue = null;
    if (hasModelMapping) {
      if (!verifyJSON(localInputs.model_mapping || '')) {
        showInfo(t('模型映射必须是合法的 JSON 格式！'));
        return;
      }
      try {
        parsedModelMapping = parseChannelJson(localInputs.model_mapping || '');
      } catch (_error) {
        showInfo(t('模型映射必须是合法的 JSON 格式！'));
        return;
      }
    }

    const normalizedModels = (localInputs.models || [])
      .map((model) => (model || '').trim())
      .filter(Boolean);
    localInputs.models = normalizedModels;

    if (
      parsedModelMapping &&
      typeof parsedModelMapping === 'object' &&
      !Array.isArray(parsedModelMapping)
    ) {
      const modelSet = new Set(normalizedModels);
      const missingModels = Object.keys(parsedModelMapping)
        .map((key) => (key || '').trim())
        .filter((key) => key && !modelSet.has(key));
      const shouldPromptMissing =
        missingModels.length > 0 &&
        hasModelConfigChanged(normalizedModels, localInputs.model_mapping);
      if (shouldPromptMissing) {
        const confirmAction = await confirmMissingModelMappings(missingModels);
        if (confirmAction === 'cancel') {
          return;
        }
        if (confirmAction === 'add') {
          const updatedModels = Array.from(
            new Set([...normalizedModels, ...missingModels]),
          );
          localInputs.models = updatedModels;
          handleInputChange('models', updatedModels);
        }
      }
    }

    const invalidStatusCodeEntries = collectInvalidStatusCodeEntries(
      localInputs.status_code_mapping,
    );
    if (invalidStatusCodeEntries.length > 0) {
      showError(
        `${t('状态码复写包含无效的状态码')}: ${invalidStatusCodeEntries.join(', ')}`,
      );
      return;
    }

    const riskyStatusCodeRedirects = collectNewDisallowedStatusCodeRedirects(
      initialStatusCodeMappingRef.current,
      localInputs.status_code_mapping,
    );
    if (riskyStatusCodeRedirects.length > 0) {
      const confirmed = await confirmStatusCodeRisk(riskyStatusCodeRedirects);
      if (!confirmed) {
        return;
      }
    }

    if (localInputs.base_url && localInputs.base_url.endsWith('/')) {
      localInputs.base_url = localInputs.base_url.slice(
        0,
        localInputs.base_url.length - 1,
      );
    }
    if (localInputs.type === 18 && localInputs.other === '') {
      localInputs.other = 'v2.1';
    }

    // 生成渠道额外设置JSON：先展开加载时保留的原始 setting 对象
    // （包含表单不认识的字段），再覆盖表单认识的字段，避免丢配置
    localInputs.setting = buildChannelSettingJSON(
      originalSettingRef.current,
      localInputs,
    );

    // 处理 settings 字段（包括企业账户设置和字段透传控制）
    let settings: JsonObject = {};
    if (localInputs.settings) {
      try {
        const parsed = parseChannelJson(localInputs.settings);
        settings = isJsonObject(parsed) ? parsed : {};
      } catch (error) {
        console.error('解析settings失败:', error);
        showError(t('渠道 settings 格式无效，请检查后再保存。'));
        return;
      }
    }

    // type === 20: 设置企业账户标识，无论是true还是false都要传到后端
    if (localInputs.type === 20) {
      settings.openrouter_enterprise =
        localInputs.is_enterprise_account === true;
    }

    // type === 33 (AWS): 保存 aws_key_type 到 settings
    if (localInputs.type === 33) {
      settings.aws_key_type = localInputs.aws_key_type || 'ak_sk';
    }

    // type === 41 (Vertex): 始终保存 vertex_key_type 到 settings，避免编辑时被重置
    if (localInputs.type === 41) {
      settings.vertex_key_type = localInputs.vertex_key_type || 'json';
    } else if ('vertex_key_type' in settings) {
      delete settings.vertex_key_type;
    }

    // type === 1 (OpenAI) 或 type === 14 (Claude): 设置字段透传控制（显式保存布尔值）
    if (
      localInputs.type === 1 ||
      localInputs.type === 64 ||
      localInputs.type === 14
    ) {
      settings.allow_service_tier = localInputs.allow_service_tier === true;
      // 仅 OpenAI 渠道需要 store / safety_identifier / include_obfuscation
      if (localInputs.type === 1 || localInputs.type === 64) {
        settings.disable_store = localInputs.disable_store === true;
        settings.allow_safety_identifier =
          localInputs.allow_safety_identifier === true;
        settings.allow_include_obfuscation =
          localInputs.allow_include_obfuscation === true;
      }
      if (localInputs.type === 14) {
        settings.allow_inference_geo = localInputs.allow_inference_geo === true;
        settings.allow_speed = localInputs.allow_speed === true;
        settings.claude_beta_query = localInputs.claude_beta_query === true;
      }
    }

    // 高级自定义渠道（58）：路由配置保存在 settings JSON 的 advanced_custom
    if (localInputs.type === CHANNEL_TYPE_ADVANCED_CUSTOM) {
      const check = validateAdvancedCustomRaw(localInputs.advanced_custom);
      if (check.ok) {
        settings.advanced_custom = check.config;
      }
    } else if ('advanced_custom' in settings) {
      delete settings.advanced_custom;
    }

    settings.upstream_model_update_check_enabled =
      localInputs.upstream_model_update_check_enabled === true;
    settings.upstream_model_update_auto_sync_enabled =
      settings.upstream_model_update_check_enabled &&
      localInputs.upstream_model_update_auto_sync_enabled === true;
    settings.upstream_model_update_ignored_models = Array.from(
      new Set(
        String(localInputs.upstream_model_update_ignored_models || '')
          .split(',')
          .map((model) => model.trim())
          .filter(Boolean),
      ),
    );
    if (
      !Array.isArray(settings.upstream_model_update_last_detected_models) ||
      !settings.upstream_model_update_check_enabled
    ) {
      settings.upstream_model_update_last_detected_models = [];
    }
    if (typeof settings.upstream_model_update_last_check_time !== 'number') {
      settings.upstream_model_update_last_check_time = 0;
    }

    // 渠道额度与上游倍率：保留后端已有的已用量/窗口起点，只覆盖表单字段
    const previousQuota =
      originalSettingRef.current?.quota &&
      typeof originalSettingRef.current.quota === 'object'
        ? originalSettingRef.current.quota
        : {};
    settings.quota = {
      ...previousQuota,
      enabled: localInputs.quota_enabled === true,
      daily_limit: Number(localInputs.quota_daily_limit) || 0,
      weekly_limit: Number(localInputs.quota_weekly_limit) || 0,
      total_limit: Number(localInputs.quota_total_limit) || 0,
      daily_reset_mode: localInputs.quota_daily_reset_mode || 'rolling',
      daily_reset_hour: Number(localInputs.quota_daily_reset_hour) || 0,
      weekly_reset_mode: localInputs.quota_weekly_reset_mode || 'rolling',
      weekly_reset_day: Number(localInputs.quota_weekly_reset_day) || 0,
      weekly_reset_hour: Number(localInputs.quota_weekly_reset_hour) || 0,
      reset_timezone: localInputs.quota_reset_timezone || 'UTC',
    };
    try {
      settings.model_quotas = parseModelQuotaOverrides(
        localInputs.quota_model_overrides,
        originalSettingRef.current?.model_quotas,
      );
      settings.model_upstream_ratios = parseModelUpstreamRatios(
        localInputs.upstream_model_ratios,
      );
    } catch (_error) {
      showError(t('模型额度或上游倍率的 JSON 格式不正确'));
      return;
    }
    settings.upstream_ratio = Number(localInputs.upstream_ratio) || 0;

    localInputs.settings = pruneModelGroupOverrides(
      JSON.stringify(settings),
      localInputs.models,
    );

    // 清理不需要发送到后端的字段
    delete localInputs.force_format;
    delete localInputs.thinking_to_content;
    delete localInputs.proxy;
    delete localInputs.pass_through_body_enabled;
    delete localInputs.system_prompt;
    delete localInputs.system_prompt_override;
    delete localInputs.is_enterprise_account;
    // 顶层的 vertex_key_type 不应发送给后端
    delete localInputs.vertex_key_type;
    // 顶层的 aws_key_type 不应发送给后端
    delete localInputs.aws_key_type;
    // 清理字段透传控制的临时字段
    delete localInputs.allow_service_tier;
    delete localInputs.disable_store;
    delete localInputs.allow_safety_identifier;
    delete localInputs.allow_include_obfuscation;
    delete localInputs.allow_inference_geo;
    delete localInputs.allow_speed;
    delete localInputs.claude_beta_query;
    delete localInputs.upstream_model_update_check_enabled;
    delete localInputs.upstream_model_update_auto_sync_enabled;
    delete localInputs.upstream_model_update_last_check_time;
    delete localInputs.upstream_model_update_last_detected_models;
    delete localInputs.upstream_model_update_ignored_models;
    // 清理新增的临时表单字段
    delete localInputs.responses_websocket_enabled;
    delete localInputs.auto_convert_chat_to_responses;
    delete localInputs.http_protocol;
    delete localInputs.http2_connection_shards;
    delete localInputs.tls_insecure_skip_verify;
    delete localInputs.task_plugin_key;
    delete localInputs.task_extend_plugin_keys;
    delete localInputs.advanced_custom;
    delete localInputs.quota_enabled;
    delete localInputs.quota_daily_limit;
    delete localInputs.quota_weekly_limit;
    delete localInputs.quota_total_limit;
    delete localInputs.quota_daily_reset_mode;
    delete localInputs.quota_daily_reset_hour;
    delete localInputs.quota_weekly_reset_mode;
    delete localInputs.quota_weekly_reset_day;
    delete localInputs.quota_weekly_reset_hour;
    delete localInputs.quota_reset_timezone;
    delete localInputs.quota_model_overrides;
    delete localInputs.upstream_ratio;
    delete localInputs.upstream_model_ratios;

    let res;
    localInputs.auto_ban = localInputs.auto_ban ? 1 : 0;
    const channelRequest = {
      ...localInputs,
      models: localInputs.models.join(','),
      group: (localInputs.groups || []).join(','),
    };

    let mode = 'single';
    if (batch) {
      mode = multiToSingle ? 'multi_to_single' : 'batch';
    }

    if (isEdit) {
      res = await API.put(`/api/channel/`, {
        ...channelRequest,
        id: Number(channelId),
        key_mode: isMultiKeyChannel ? keyMode : undefined, // 只在多key模式下传递
      });
    } else {
      res = await API.post(`/api/channel/`, {
        mode: mode,
        multi_key_mode: mode === 'multi_to_single' ? multiKeyMode : undefined,
        channel: channelRequest,
      });
    }
    const { success, message } = channelEnvelope(res.data);
    if (success) {
      if (isEdit) {
        showSuccess(t('渠道更新成功！'));
      } else {
        showSuccess(t('渠道创建成功！'));
        setInputs(originInputs);
      }
      props.refresh();
      props.handleClose();
    } else {
      showError(message);
    }
  };

  // 密钥去重函数
  const deduplicateKeys = () => {
    const currentKey = formApiRef.current?.getValue('key') || inputs.key || '';

    if (!currentKey.trim()) {
      showInfo(t('请先输入密钥'));
      return;
    }

    // 按行分割密钥
    const keyLines = currentKey.split('\n');
    const beforeCount = keyLines.length;

    // 使用哈希表去重，保持原有顺序
    const keySet = new Set();
    const deduplicatedKeys: string[] = [];

    keyLines.forEach((line) => {
      const trimmedLine = line.trim();
      if (trimmedLine && !keySet.has(trimmedLine)) {
        keySet.add(trimmedLine);
        deduplicatedKeys.push(trimmedLine);
      }
    });

    const afterCount = deduplicatedKeys.length;
    const deduplicatedKeyText = deduplicatedKeys.join('\n');

    // 更新表单和状态
    if (formApiRef.current) {
      formApiRef.current.setValue('key', deduplicatedKeyText);
    }
    handleInputChange('key', deduplicatedKeyText);

    // 显示去重结果
    const message = t(
      '去重完成：去重前 {{before}} 个密钥，去重后 {{after}} 个密钥',
      {
        before: beforeCount,
        after: afterCount,
      },
    );

    if (beforeCount === afterCount) {
      showInfo(t('未发现重复密钥'));
    } else {
      showSuccess(message);
    }
  };

  const addCustomModels = () => {
    if (customModel.trim() === '') return;
    const modelArray = customModel.split(',').map((model) => model.trim());

    const localModels = [...inputs.models];
    const localModelOptions = [...modelOptions];
    const addedModels: string[] = [];

    modelArray.forEach((model) => {
      if (model && !localModels.includes(model)) {
        localModels.push(model);
        localModelOptions.push({
          key: model,
          label: model,
          value: model,
        });
        addedModels.push(model);
      }
    });

    setModelOptions(localModelOptions);
    setCustomModel('');
    handleInputChange('models', localModels);

    if (addedModels.length > 0) {
      showSuccess(
        t('已新增 {{count}} 个模型：{{list}}', {
          count: addedModels.length,
          list: addedModels.join(', '),
        }),
      );
    } else {
      showInfo(t('未发现新增模型'));
    }
  };

  const batchAllowed = (!isEdit || isMultiKeyChannel) && inputs.type !== 57;
  const batchExtra = batchAllowed ? (
    <Space>
      {!isEdit && (
        <Checkbox
          disabled={isEdit}
          checked={batch}
          onChange={(e) => {
            const checked = e.target.checked;

            if (!checked && vertexFileList.length > 1) {
              Modal.confirm({
                title: t('切换为单密钥模式'),
                content: t(
                  '将仅保留第一个密钥文件，其余文件将被移除，是否继续？',
                ),
                onOk: () => {
                  const firstFile = vertexFileList[0];
                  const firstKey = vertexKeys[0] ? [vertexKeys[0]] : [];

                  setVertexFileList([firstFile]);
                  setVertexKeys(firstKey);

                  formApiRef.current?.setValue('vertex_files', [firstFile]);
                  setInputs((prev) => ({ ...prev, vertex_files: [firstFile] }));

                  setBatch(false);
                  setMultiToSingle(false);
                  setMultiKeyMode('random');
                },
                onCancel: () => {
                  setBatch(true);
                },
                centered: true,
              });
              return;
            }

            setBatch(checked === true);
            if (!checked) {
              setMultiToSingle(false);
              setMultiKeyMode('random');
            } else {
              // 批量模式下禁用手动输入，并清空手动输入的内容
              setUseManualInput(false);
              if (inputs.type === 41) {
                // 清空手动输入的密钥内容
                if (formApiRef.current) {
                  formApiRef.current.setValue('key', '');
                }
                handleInputChange('key', '');
              }
            }
          }}
        >
          {t('批量创建')}
        </Checkbox>
      )}
      {batch && (
        <>
          <Checkbox
            disabled={isEdit}
            checked={multiToSingle}
            onChange={() => {
              setMultiToSingle((prev) => {
                const nextValue = !prev;
                setInputs((prevInputs) => {
                  const newInputs = { ...prevInputs };
                  if (nextValue) {
                    newInputs.multi_key_mode = multiKeyMode;
                  } else {
                    delete newInputs.multi_key_mode;
                  }
                  return newInputs;
                });
                return nextValue;
              });
            }}
          >
            {t('密钥聚合模式')}
          </Checkbox>

          {inputs.type !== 41 && (
            <Button
              size='small'
              type='tertiary'
              theme='outline'
              onClick={deduplicateKeys}
              style={{ textDecoration: 'underline' }}
            >
              {t('密钥去重')}
            </Button>
          )}
        </>
      )}
    </Space>
  ) : null;

  const channelOptionList = useMemo(
    () =>
      CHANNEL_OPTIONS.map((opt) => ({
        ...opt,
        // 保持 label 为纯文本以支持搜索
        label: opt.label,
      })),
    [],
  );

  const renderChannelOption = (renderProps: optionRenderProps) => {
    const {
      disabled,
      selected,
      label,
      value,
      focused,
      className,
      style,
      onMouseEnter,
      onClick,
      ..._rest
    } = renderProps;

    const searchWords = channelSearchValue ? [channelSearchValue] : [];

    // 构建样式类名
    const optionClassName = [
      'flex items-center gap-3 px-3 py-2 transition-all duration-200 rounded-lg mx-2 my-1',
      focused && 'bg-blue-50 shadow-sm',
      selected &&
        'bg-blue-100 text-blue-700 shadow-lg ring-2 ring-blue-200 ring-opacity-50',
      disabled && 'opacity-50 cursor-not-allowed',
      !disabled && 'hover:bg-gray-50 hover:shadow-md cursor-pointer',
      className,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <div
        style={style}
        className={optionClassName}
        onClick={(event) => {
          if (!disabled) onClick?.(event);
        }}
        onMouseEnter={(event) => {
          onMouseEnter?.(event);
        }}
      >
        <div className='flex items-center gap-3 w-full'>
          <div className='flex-shrink-0 w-5 h-5 flex items-center justify-center'>
            {getChannelIcon(typeof value === 'number' ? value : Number(value))}
          </div>
          <div className='flex-1 min-w-0'>
            <Highlight
              sourceString={
                typeof label === 'string' ? label : serviceText(label)
              }
              searchWords={searchWords}
            />
          </div>
          {selected && (
            <div className='flex-shrink-0 text-blue-600'>
              <svg
                width='16'
                height='16'
                viewBox='0 0 16 16'
                fill='currentColor'
              >
                <path d='M13.78 4.22a.75.75 0 010 1.06l-7.25 7.25a.75.75 0 01-1.06 0L2.22 9.28a.75.75 0 011.06-1.06L6 10.94l6.72-6.72a.75.75 0 011.06 0z' />
              </svg>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <SideSheet
        placement={isEdit ? 'right' : 'left'}
        title={
          <div className='flex items-center justify-between w-full'>
            <Space>
              <Tag color='blue' shape='circle'>
                {isEdit ? t('编辑') : t('新建')}
              </Tag>
              <Title heading={4} className='m-0'>
                {isEdit ? t('更新渠道信息') : t('创建新的渠道')}
              </Title>
            </Space>
            {!isEdit && (
              <Button
                size='small'
                type='tertiary'
                className='ec-dbcd0a3c01b55203 shrink-0'
                icon={<IconBolt />}
                onClick={() => {
                  void pasteFromClipboard();
                }}
              >
                {t('从剪贴板粘贴配置')}
              </Button>
            )}
          </div>
        }
        bodyStyle={{ padding: '0' }}
        visible={props.visible}
        width={isMobile ? '100%' : 600}
        footer={
          <div className='flex justify-end items-center gap-2'>
            <Button
              theme='solid'
              onClick={() => formApiRef.current?.submitForm()}
              icon={<IconSave />}
            >
              {t('提交')}
            </Button>
            <Button
              theme='light'
              type='primary'
              onClick={handleCancel}
              icon={<IconClose />}
            >
              {t('取消')}
            </Button>
          </div>
        }
        closeIcon={null}
        onCancel={() => handleCancel()}
      >
        <Form<ChannelEditorValues>
          key={isEdit ? 'edit' : 'new'}
          initValues={originInputs}
          getFormApi={(api) => (formApiRef.current = api)}
          onSubmit={() => {
            void submit();
          }}
        >
          {() => {
            const showCoreChatToResponses =
              inputs.type === 59 || inputs.type === 60;
            const chatToResponsesField = (
              <Form.Switch
                field='auto_convert_chat_to_responses'
                label={t('Responses → Chat Completions / Claude Messages')}
                checkedText={t('开')}
                uncheckedText={t('关')}
                onChange={(value) =>
                  handleChannelSettingsChange(
                    'auto_convert_chat_to_responses',
                    value,
                  )
                }
                extraText={t(
                  'Use /v1/responses upstream for Chat Completions (/v1/chat/completions) and Claude Messages (/v1/messages), and convert replies back to the original client format. Requires global and channel request body passthrough to be disabled.',
                )}
              />
            );
            const advancedSettingsContent = (
              <div className='space-y-4'>
                {/* Upstream Model Management Section */}
                {MODEL_FETCHABLE_CHANNEL_TYPES.has(inputs.type) && (
                  <div className='pb-3 border-b border-gray-100'>
                    <Text className='text-sm font-medium text-gray-500 mb-3 block'>
                      {t('上游模型管理')}
                    </Text>

                    <Form.Switch
                      field='upstream_model_update_check_enabled'
                      label={t('是否检测上游模型更新')}
                      checkedText={t('开')}
                      uncheckedText={t('关')}
                      onChange={(value) =>
                        handleChannelOtherSettingsChange(
                          'upstream_model_update_check_enabled',
                          value,
                        )
                      }
                      extraText={t(
                        '开启后由后端定时任务检测该渠道上游模型变化',
                      )}
                    />
                    <Form.Switch
                      field='upstream_model_update_auto_sync_enabled'
                      label={t('是否自动同步上游模型更新')}
                      checkedText={t('开')}
                      uncheckedText={t('关')}
                      disabled={!inputs.upstream_model_update_check_enabled}
                      onChange={(value) =>
                        handleChannelOtherSettingsChange(
                          'upstream_model_update_auto_sync_enabled',
                          value,
                        )
                      }
                      extraText={t(
                        '开启后检测到新增模型会自动加入当前渠道模型列表',
                      )}
                    />
                    <Form.Input
                      field='upstream_model_update_ignored_models'
                      label={t('已忽略模型')}
                      placeholder={t(
                        '例如：gpt-4.1-nano,regex:^claude-.*$,regex:^sora-.*$',
                      )}
                      extraText={t(
                        '支持精确匹配；使用 regex: 开头可按正则匹配。',
                      )}
                      onChange={(value) =>
                        handleInputChange(
                          'upstream_model_update_ignored_models',
                          value,
                        )
                      }
                      showClear
                    />
                    <div className='text-xs text-gray-500 mb-2'>
                      {t('上次检测时间')}:&nbsp;
                      {formatUnixTime(
                        inputs.upstream_model_update_last_check_time,
                      )}
                    </div>
                    <div className='text-xs text-gray-500 mb-3'>
                      {t('上次检测到可加入模型')}:&nbsp;
                      {upstreamDetectedModels.length === 0 ? (
                        t('暂无')
                      ) : (
                        <>
                          <Tooltip
                            position='topLeft'
                            content={
                              <div className='max-w-[640px] break-all text-xs leading-5'>
                                {upstreamDetectedModels.join(', ')}
                              </div>
                            }
                          >
                            <span className='cursor-help break-all'>
                              {upstreamDetectedModelsPreview.join(', ')}
                            </span>
                          </Tooltip>
                          <span className='ml-1 text-gray-400'>
                            {upstreamDetectedModelsOmittedCount > 0
                              ? t('（共 {{total}} 个，省略 {{omit}} 个）', {
                                  total: upstreamDetectedModels.length,
                                  omit: upstreamDetectedModelsOmittedCount,
                                })
                              : t('（共 {{total}} 个）', {
                                  total: upstreamDetectedModels.length,
                                })}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Request Config Section */}
                <div className='py-3 border-b border-gray-100'>
                  <Text className='text-sm font-medium text-gray-500 mb-3 block'>
                    {t('请求配置')}
                  </Text>

                  <div className='mb-4'>
                    <div className='flex items-center justify-between gap-2 mb-1'>
                      <Text className='text-sm font-medium'>
                        {t('参数覆盖')}
                      </Text>
                      <Space>
                        <Button
                          size='small'
                          type='primary'
                          icon={<IconCode {...legacyChannelIconSize(14)} />}
                          onClick={() => setParamOverrideEditorVisible(true)}
                        >
                          {t('可视化编辑')}
                        </Button>
                        <Dropdown
                          trigger='click'
                          position='bottomRight'
                          menu={[
                            {
                              node: 'item' as const,
                              name: t('填充新模板'),
                              onClick: () =>
                                applyParamOverrideTemplate(
                                  'operations',
                                  'fill',
                                ),
                            },
                            {
                              node: 'item' as const,
                              name: t('填充旧模板'),
                              onClick: () =>
                                applyParamOverrideTemplate('legacy', 'fill'),
                            },
                            {
                              node: 'item' as const,
                              name: t('清空'),
                              onClick: clearParamOverride,
                            },
                          ]}
                        >
                          <Button size='small' type='tertiary'>
                            {t('更多')}{' '}
                            <IconChevronDown {...legacyChannelIconSize(12)} />
                          </Button>
                        </Dropdown>
                      </Space>
                    </div>
                    <Text type='tertiary' size='small'>
                      {t('此项可选，用于覆盖请求参数。不支持覆盖 stream 参数')}
                    </Text>
                    <div
                      className='mt-2 rounded-xl p-3'
                      style={{
                        backgroundColor: 'var(--semi-color-fill-0)',
                        border: '1px solid var(--semi-color-fill-2)',
                      }}
                    >
                      <div className='flex items-center justify-between mb-2'>
                        <Tag color={paramOverrideMeta.tagColor}>
                          {paramOverrideMeta.tagLabel}
                        </Tag>
                        <Button
                          size='small'
                          icon={<IconCopy />}
                          type='tertiary'
                          onClick={() => {
                            void copyParamOverrideJson();
                          }}
                        >
                          {t('复制')}
                        </Button>
                      </div>
                      <pre className='mb-0 text-xs leading-5 whitespace-pre-wrap break-all max-h-56 overflow-auto'>
                        {paramOverrideMeta.preview}
                      </pre>
                    </div>
                  </div>

                  <JSONEditor
                    field='header_override'
                    label={t('请求头覆盖')}
                    value={inputs.header_override || ''}
                    onChange={(value) =>
                      handleInputChange('header_override', value)
                    }
                    template={{
                      '*': true,
                      're:^X-Trace-.*$': true,
                      'X-Foo': '{client_header:X-Foo}',
                      Authorization: 'Bearer {api_key}',
                    }}
                    templateLabel={t('填入模板')}
                    extraFooter={
                      <Text
                        className='!text-semi-color-primary cursor-pointer'
                        onClick={() =>
                          handleInputChange(
                            'header_override',
                            JSON.stringify({ '*': true }, null, 2),
                          )
                        }
                      >
                        {t('填入透传模版')}
                      </Text>
                    }
                  />
                  <JSONEditor
                    key={`status_code_mapping-${isEdit ? channelId : 'new'}`}
                    field='status_code_mapping'
                    label={t('状态码复写')}
                    placeholder={
                      t(
                        '此项可选，用于复写返回的状态码，仅影响本地判断，不修改返回到上游的状态码，比如将claude渠道的400错误复写为500（用于重试），请勿滥用该功能，例如：',
                      ) +
                      '\n' +
                      JSON.stringify(STATUS_CODE_MAPPING_EXAMPLE, null, 2)
                    }
                    value={inputs.status_code_mapping || ''}
                    onChange={(value) =>
                      handleInputChange('status_code_mapping', value)
                    }
                    template={STATUS_CODE_MAPPING_EXAMPLE}
                    templateLabel={t('填入模板')}
                    editorType='keyValue'
                    formApi={formApiRef.current}
                    extraText={t(
                      '键为原状态码，值为要复写的状态码，仅影响本地判断',
                    )}
                  />
                </div>

                {/* Channel Behavior Section */}
                <div className='py-3 border-b border-gray-100'>
                  <Text className='text-sm font-medium text-gray-500 mb-3 block'>
                    {t('渠道行为')}
                  </Text>

                  <Form.Input
                    field='tag'
                    label={t('渠道标签')}
                    placeholder={t('渠道标签')}
                    showClear
                    onChange={(value) => handleInputChange('tag', value)}
                  />
                  <Form.TextArea
                    field='remark'
                    label={t('备注')}
                    placeholder={t('请输入备注（仅管理员可见）')}
                    maxLength={255}
                    showClear
                    onChange={(value) => handleInputChange('remark', value)}
                  />

                  <Row gutter={12}>
                    <Col span={12}>
                      <Form.InputNumber
                        field='priority'
                        label={t('渠道优先级')}
                        placeholder={t('渠道优先级')}
                        min={0}
                        onNumberChange={(value) =>
                          handleInputChange('priority', value)
                        }
                        style={{ width: '100%' }}
                      />
                    </Col>
                    <Col span={12}>
                      <Form.InputNumber
                        field='weight'
                        label={t('渠道权重')}
                        placeholder={t('渠道权重')}
                        min={0}
                        onNumberChange={(value) =>
                          handleInputChange('weight', value)
                        }
                        style={{ width: '100%' }}
                      />
                    </Col>
                  </Row>

                  {isOpenAICompatibleType(inputs.type) && (
                    <>
                      <div className='mt-4 mb-2 text-sm font-medium text-gray-700'>
                        {t('字段透传控制')}
                      </div>
                      <Form.Switch
                        field='allow_service_tier'
                        label={t('允许 service_tier 透传')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange(
                            'allow_service_tier',
                            value,
                          )
                        }
                        extraText={t(
                          'service_tier 字段用于指定服务层级，允许透传可能导致实际计费高于预期。默认关闭以避免额外费用',
                        )}
                      />
                      <Form.Switch
                        field='disable_store'
                        label={t('禁用 store 透传')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange(
                            'disable_store',
                            value,
                          )
                        }
                        extraText={t(
                          'store 字段用于授权 OpenAI 存储请求数据以评估和优化产品。默认关闭，开启后可能导致 Codex 无法正常使用',
                        )}
                      />
                      <Form.Switch
                        field='allow_safety_identifier'
                        label={t('允许 safety_identifier 透传')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange(
                            'allow_safety_identifier',
                            value,
                          )
                        }
                        extraText={t(
                          'safety_identifier 字段用于帮助 OpenAI 识别可能违反使用政策的应用程序用户。默认关闭以保护用户隐私',
                        )}
                      />
                      <Form.Switch
                        field='allow_include_obfuscation'
                        label={t(
                          '允许 stream_options.include_obfuscation 透传',
                        )}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange(
                            'allow_include_obfuscation',
                            value,
                          )
                        }
                        extraText={t(
                          'include_obfuscation 用于控制 Responses 流混淆字段。默认关闭以避免客户端关闭该安全保护',
                        )}
                      />
                    </>
                  )}

                  {inputs.type === 14 && (
                    <>
                      <div className='mt-4 mb-2 text-sm font-medium text-gray-700'>
                        {t('字段透传控制')}
                      </div>
                      <Form.Switch
                        field='allow_service_tier'
                        label={t('允许 service_tier 透传')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange(
                            'allow_service_tier',
                            value,
                          )
                        }
                        extraText={t(
                          'service_tier 字段用于指定服务层级，允许透传可能导致实际计费高于预期。默认关闭以避免额外费用',
                        )}
                      />
                      <Form.Switch
                        field='allow_inference_geo'
                        label={t('允许 inference_geo 透传')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange(
                            'allow_inference_geo',
                            value,
                          )
                        }
                        extraText={t(
                          'inference_geo 字段用于控制 Claude 数据驻留推理区域。默认关闭以避免未经授权透传地域信息',
                        )}
                      />
                      <Form.Switch
                        field='allow_speed'
                        label={t('允许 speed 透传')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) =>
                          handleChannelOtherSettingsChange('allow_speed', value)
                        }
                        extraText={t(
                          'speed 字段用于控制 Claude 推理速度模式。默认关闭以避免意外切换到 fast 模式',
                        )}
                      />
                    </>
                  )}
                </div>

                {/* Extra Settings Section */}
                <div className='pt-3'>
                  <Text className='text-sm font-medium text-gray-500 mb-3 block'>
                    {t('额外设置')}
                  </Text>

                  <div className='mt-2 mb-2 text-sm font-medium text-gray-700'>
                    {t('额度与上游倍率')}
                  </div>
                  <Form.Switch
                    field='quota_enabled'
                    label={t('启用额度限制')}
                    checkedText={t('开')}
                    uncheckedText={t('关')}
                    onChange={(value) =>
                      handleInputChange('quota_enabled', value === true)
                    }
                    extraText={t(
                      '按用户实际扣费金额累计，任一维度达到额度后该渠道不再调度这个模型；0 表示不限制',
                    )}
                  />
                  {inputs.quota_enabled && (
                    <>
                      <Row gutter={12}>
                        <Col span={8}>
                          <Form.InputNumber
                            field='quota_daily_limit'
                            label={t('日限额（美元）')}
                            min={0}
                            step={0.01}
                            onNumberChange={(value) =>
                              handleInputChange('quota_daily_limit', value || 0)
                            }
                            style={{ width: '100%' }}
                          />
                        </Col>
                        <Col span={8}>
                          <Form.InputNumber
                            field='quota_weekly_limit'
                            label={t('周限额（美元）')}
                            min={0}
                            step={0.01}
                            onNumberChange={(value) =>
                              handleInputChange(
                                'quota_weekly_limit',
                                value || 0,
                              )
                            }
                            style={{ width: '100%' }}
                          />
                        </Col>
                        <Col span={8}>
                          <Form.InputNumber
                            field='quota_total_limit'
                            label={t('总额度（美元）')}
                            min={0}
                            step={0.01}
                            onNumberChange={(value) =>
                              handleInputChange('quota_total_limit', value || 0)
                            }
                            style={{ width: '100%' }}
                          />
                        </Col>
                      </Row>
                      <Row gutter={12}>
                        <Col span={6}>
                          <Form.Select
                            field='quota_daily_reset_mode'
                            label={t('日限额重置方式')}
                            optionList={[
                              {
                                label: t('滚动窗口（首次使用起 24 小时）'),
                                value: 'rolling',
                              },
                              { label: t('固定时点'), value: 'fixed' },
                            ]}
                            onChange={(value) =>
                              handleInputChange(
                                'quota_daily_reset_mode',
                                typeof value === 'string' ? value : 'rolling',
                              )
                            }
                            style={{ width: '100%' }}
                          />
                        </Col>
                        {inputs.quota_daily_reset_mode === 'fixed' && (
                          <Col span={6}>
                            <Form.InputNumber
                              field='quota_daily_reset_hour'
                              label={t('每日重置小时（0-23）')}
                              min={0}
                              max={23}
                              onNumberChange={(value) =>
                                handleInputChange(
                                  'quota_daily_reset_hour',
                                  value || 0,
                                )
                              }
                              style={{ width: '100%' }}
                            />
                          </Col>
                        )}
                        <Col span={6}>
                          <Form.Select
                            field='quota_weekly_reset_mode'
                            label={t('周限额重置方式')}
                            optionList={[
                              {
                                label: t('滚动窗口（首次使用起 7 天）'),
                                value: 'rolling',
                              },
                              { label: t('固定时点'), value: 'fixed' },
                            ]}
                            onChange={(value) =>
                              handleInputChange(
                                'quota_weekly_reset_mode',
                                typeof value === 'string' ? value : 'rolling',
                              )
                            }
                            style={{ width: '100%' }}
                          />
                        </Col>
                        {inputs.quota_weekly_reset_mode === 'fixed' && (
                          <>
                            <Col span={6}>
                              <Form.Select
                                field='quota_weekly_reset_day'
                                label={t('每周重置日')}
                                optionList={[
                                  { label: t('周日'), value: 0 },
                                  { label: t('周一'), value: 1 },
                                  { label: t('周二'), value: 2 },
                                  { label: t('周三'), value: 3 },
                                  { label: t('周四'), value: 4 },
                                  { label: t('周五'), value: 5 },
                                  { label: t('周六'), value: 6 },
                                ]}
                                onChange={(value) =>
                                  handleInputChange(
                                    'quota_weekly_reset_day',
                                    typeof value === 'number' ? value : 0,
                                  )
                                }
                                style={{ width: '100%' }}
                              />
                            </Col>
                            <Col span={6}>
                              <Form.InputNumber
                                field='quota_weekly_reset_hour'
                                label={t('每周重置小时（0-23）')}
                                min={0}
                                max={23}
                                onNumberChange={(value) =>
                                  handleInputChange(
                                    'quota_weekly_reset_hour',
                                    value || 0,
                                  )
                                }
                                style={{ width: '100%' }}
                              />
                            </Col>
                          </>
                        )}
                        <Col span={6}>
                          <Form.Select
                            field='quota_reset_timezone'
                            label={t('重置时区')}
                            optionList={[
                              { label: 'UTC', value: 'UTC' },
                              {
                                label: 'Asia/Shanghai',
                                value: 'Asia/Shanghai',
                              },
                              { label: 'Asia/Tokyo', value: 'Asia/Tokyo' },
                              {
                                label: 'Europe/London',
                                value: 'Europe/London',
                              },
                              {
                                label: 'America/New_York',
                                value: 'America/New_York',
                              },
                              {
                                label: 'America/Los_Angeles',
                                value: 'America/Los_Angeles',
                              },
                            ]}
                            onChange={(value) =>
                              handleInputChange(
                                'quota_reset_timezone',
                                typeof value === 'string' ? value : 'UTC',
                              )
                            }
                            style={{ width: '100%' }}
                          />
                        </Col>
                      </Row>
                      <div className='mb-4 flex flex-wrap items-center gap-3 text-xs text-gray-500'>
                        <span>{t('已用（按用户扣费）')}</span>
                        {[
                          {
                            label: t('日用量'),
                            used: quotaUsage.daily,
                            limit: Number(inputs.quota_daily_limit) || 0,
                          },
                          {
                            label: t('周用量'),
                            used: quotaUsage.weekly,
                            limit: Number(inputs.quota_weekly_limit) || 0,
                          },
                          {
                            label: t('总用量'),
                            used: quotaUsage.total,
                            limit: Number(inputs.quota_total_limit) || 0,
                          },
                        ].map((item) => (
                          <span
                            key={item.label}
                            className='flex items-center gap-2'
                          >
                            <span>
                              {item.label} ${item.used.toFixed(4)} /{' '}
                              {item.limit > 0
                                ? `$${item.limit.toFixed(4)}`
                                : t('不限')}
                            </span>
                            {item.limit > 0 ? (
                              <span>
                                {t('剩余')} $
                                {Math.max(item.limit - item.used, 0).toFixed(4)}
                              </span>
                            ) : null}
                          </span>
                        ))}
                        {isEdit && (
                          <Button
                            size='small'
                            onClick={() =>
                              openChannelQuotaModal({
                                t,
                                record: { id: channelId, name: inputs.name },
                              })
                            }
                          >
                            {t('查看剩余额度')}
                          </Button>
                        )}
                        {isEdit && (
                          <Button size='small' onClick={resetChannelQuota}>
                            {t('重置额度用量')}
                          </Button>
                        )}
                      </div>
                      <ModelQuotaOverridesEditor
                        value={inputs.quota_model_overrides || ''}
                        onChange={(value) =>
                          handleInputChange(
                            'quota_model_overrides',
                            value || '',
                          )
                        }
                      />
                    </>
                  )}
                  <Form.InputNumber
                    field='upstream_ratio'
                    label={t('上游倍率（渠道默认）')}
                    min={0}
                    step={0.01}
                    onNumberChange={(value) =>
                      handleInputChange('upstream_ratio', value || 0)
                    }
                    style={{ width: '100%' }}
                    extraText={t(
                      '仅记录并用于成本展示，不影响用户计费；0 表示未配置',
                    )}
                  />
                  <ModelUpstreamRatiosEditor
                    value={inputs.upstream_model_ratios || ''}
                    onChange={(value) =>
                      handleInputChange('upstream_model_ratios', value || '')
                    }
                  />

                  {inputs.type === 14 && (
                    <Form.Switch
                      field='claude_beta_query'
                      label={t('Claude 强制 beta=true')}
                      checkedText={t('开')}
                      uncheckedText={t('关')}
                      onChange={(value) =>
                        handleChannelOtherSettingsChange(
                          'claude_beta_query',
                          value,
                        )
                      }
                      extraText={t(
                        '开启后，该渠道请求 Claude 时将强制追加 ?beta=true（无需客户端手动传参）',
                      )}
                    />
                  )}

                  {inputs.type === 1 && (
                    <Form.Switch
                      field='force_format'
                      label={t('强制格式化')}
                      checkedText={t('开')}
                      uncheckedText={t('关')}
                      onChange={(value) =>
                        handleChannelSettingsChange('force_format', value)
                      }
                      extraText={t(
                        '强制将响应格式化为 OpenAI 标准格式（只适用于OpenAI渠道类型）',
                      )}
                    />
                  )}

                  <Form.Switch
                    field='thinking_to_content'
                    label={t('思考内容转换')}
                    checkedText={t('开')}
                    uncheckedText={t('关')}
                    onChange={(value) =>
                      handleChannelSettingsChange('thinking_to_content', value)
                    }
                    extraText={t(
                      '将 reasoning_content 转换为 <think> 标签拼接到内容中',
                    )}
                  />
                  <Form.Switch
                    field='pass_through_body_enabled'
                    label={t('透传请求体')}
                    checkedText={t('开')}
                    uncheckedText={t('关')}
                    onChange={(value) =>
                      handleChannelSettingsChange(
                        'pass_through_body_enabled',
                        value,
                      )
                    }
                    extraText={t('启用请求体透传功能')}
                  />
                  {!showCoreChatToResponses && chatToResponsesField}

                  <Form.Input
                    field='proxy'
                    label={t('代理地址')}
                    placeholder={t('例如: socks5://user:pass@host:port')}
                    onChange={(value) =>
                      handleChannelSettingsChange('proxy', value)
                    }
                    showClear
                    extraText={t('用于配置网络代理，支持 socks5 协议')}
                  />

                  <Form.TextArea
                    field='system_prompt'
                    label={t('系统提示词')}
                    placeholder={t(
                      '输入系统提示词，用户的系统提示词将优先于此设置',
                    )}
                    onChange={(value) =>
                      handleChannelSettingsChange('system_prompt', value)
                    }
                    autosize
                    showClear
                    extraText={t(
                      '用户优先：如果用户在请求中指定了系统提示词，将优先使用用户的设置',
                    )}
                  />
                  <Form.Switch
                    field='system_prompt_override'
                    label={t('系统提示词拼接')}
                    checkedText={t('开')}
                    uncheckedText={t('关')}
                    onChange={(value) =>
                      handleChannelSettingsChange(
                        'system_prompt_override',
                        value,
                      )
                    }
                    extraText={t(
                      '如果用户请求中包含系统提示词，则使用此设置拼接到用户的系统提示词前面',
                    )}
                  />

                  {RESPONSES_WEBSOCKET_CHANNEL_TYPES.has(inputs.type) && (
                    <Form.Switch
                      field='responses_websocket_enabled'
                      label={t('Responses WebSocket')}
                      checkedText={t('开')}
                      uncheckedText={t('关')}
                      onChange={(value) =>
                        handleChannelSettingsChange(
                          'responses_websocket_enabled',
                          value,
                        )
                      }
                      extraText={t(
                        '启用后通过 WebSocket 承载 Responses 协议请求（仅部分渠道类型支持）',
                      )}
                    />
                  )}

                  <Form.Select
                    field='http_protocol'
                    label={t('HTTP 协议')}
                    optionList={[
                      { label: 'Auto (HTTP/2 优先)', value: 'auto' },
                      { label: 'HTTP/1.1', value: 'http1' },
                    ]}
                    onChange={(value) =>
                      handleChannelSettingsChange(
                        'http_protocol',
                        typeof value === 'string' ? value : 'auto',
                      )
                    }
                    style={{ width: '100%' }}
                    extraText={t('控制该渠道出站请求的 HTTP 协议版本协商')}
                  />
                  <Form.InputNumber
                    field='http2_connection_shards'
                    label={t('HTTP/2 连接分片数')}
                    min={1}
                    max={8}
                    onChange={(value) =>
                      handleChannelSettingsChange(
                        'http2_connection_shards',
                        value || 1,
                      )
                    }
                    style={{ width: '100%' }}
                    extraText={t(
                      '将 HTTP/2 流量分散到多条独立连接（1-8）；HTTP/1.1 模式下固定为 1',
                    )}
                  />

                  <Form.Switch
                    field='tls_insecure_skip_verify'
                    label={t('跳过上游 TLS 证书校验')}
                    checkedText={t('开')}
                    uncheckedText={t('关')}
                    onChange={(value) =>
                      handleChannelSettingsChange(
                        'tls_insecure_skip_verify',
                        value === true,
                      )
                    }
                    extraText={t(
                      '接受自签名或校验失败的上游证书，仅用于可信内网环境，开启有中间人风险',
                    )}
                  />

                  {inputs.type === CHANNEL_TYPE_TASK_PLUGIN && (
                    <Form.Select
                      field='task_plugin_key'
                      label={t('任务插件')}
                      placeholder={t('请选择要绑定的任务插件')}
                      optionList={taskPluginOptions.map((option) => ({
                        label: `${option.name} (${option.key})`,
                        value: option.key,
                      }))}
                      filter
                      showClear
                      onChange={(value) =>
                        handleChannelSettingsChange(
                          'task_plugin_key',
                          typeof value === 'string' ? value : '',
                        )
                      }
                      style={{ width: '100%' }}
                      extraText={(() => {
                        const selected = taskPluginOptions.find(
                          (option) => option.key === inputs.task_plugin_key,
                        );
                        if (!selected) {
                          return t('插件元数据包含 baseUrl 与支持的模型列表');
                        }
                        return [
                          selected.baseUrl,
                          (selected.models || []).length > 0
                            ? `${t('模型')}: ${selected.models?.join(', ')}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');
                      })()}
                    />
                  )}

                  {inputs.type === CHANNEL_TYPE_NEW_API && (
                    <Form.Select
                      field='task_extend_plugin_keys'
                      label={t('扩展任务插件')}
                      placeholder={t('选择该 New API 渠道要扩展的任务插件')}
                      optionList={taskPluginOptions.map((option) => ({
                        label: `${option.name} (${option.key})`,
                        value: option.key,
                      }))}
                      multiple
                      filter
                      onChange={(value) =>
                        handleChannelSettingsChange(
                          'task_extend_plugin_keys',
                          Array.isArray(value)
                            ? value.filter(
                                (key): key is string => typeof key === 'string',
                              )
                            : [],
                        )
                      }
                      style={{ width: '100%' }}
                      extraText={t(
                        'New API 渠道可同时扩展多个任务插件，请求仍会固定由所选插件执行',
                      )}
                    />
                  )}

                  {inputs.type === CHANNEL_TYPE_ADVANCED_CUSTOM && (
                    <JSONEditor
                      key={`advanced_custom-${isEdit ? channelId : 'new'}`}
                      field='advanced_custom'
                      label={t('高级自定义路由配置')}
                      placeholder={t(
                        '一个包含 advanced_routes 数组的 JSON 对象，定义入站路径到上游路径的转发与协议转换',
                      )}
                      value={inputs.advanced_custom || ''}
                      onChange={(value) =>
                        handleInputChange('advanced_custom', value)
                      }
                      formApi={formApiRef.current}
                      extraText={t(
                        '配置保存在渠道 settings 的 advanced_custom 字段',
                      )}
                    />
                  )}
                </div>
              </div>
            );

            return (
              <>
                <Spin spinning={loading}>
                  <div className='p-2 space-y-3' ref={formContainerRef}>
                    {!isEdit && clipboardConfig && (
                      <Banner
                        type='info'
                        className='ec-dbcd0a3c01b55203'
                        description={
                          <div className='flex items-center justify-between gap-2'>
                            <span>{t('检测到剪贴板中的连接信息')}</span>
                            <div className='flex gap-1'>
                              <Button
                                size='small'
                                theme='solid'
                                type='primary'
                                onClick={() =>
                                  applyClipboardConfig(clipboardConfig)
                                }
                              >
                                {t('自动填入')}
                              </Button>
                              <Button
                                size='small'
                                type='tertiary'
                                onClick={() => setClipboardConfig(null)}
                              >
                                {t('忽略')}
                              </Button>
                            </div>
                          </div>
                        }
                      />
                    )}
                    {/* Core Configuration Card - Always Visible */}
                    <Card className='!rounded-2xl shadow-sm border-0'>
                      {/* Header */}
                      <div className='flex items-center mb-4'>
                        <Avatar
                          size='small'
                          color='blue'
                          className='mr-2 shadow-md'
                        >
                          <IconServer {...legacyChannelIconSize(16)} />
                        </Avatar>
                        <div>
                          <Text className='text-lg font-medium'>
                            {t('核心配置')}
                          </Text>
                          <div className='text-xs text-gray-600'>
                            {t('创建渠道所需的基本信息')}
                          </div>
                        </div>
                      </div>

                      {isIonetChannel && (
                        <Banner
                          type='info'
                          closeIcon={null}
                          className='mb-4 rounded-xl'
                          description={t(
                            '此渠道由 IO.NET 自动同步，类型、密钥和 API 地址已锁定。',
                          )}
                        >
                          <Space>
                            {ionetMetadata?.deployment_id && (
                              <Button
                                size='small'
                                theme='light'
                                type='primary'
                                icon={<IconGlobe />}
                                onClick={handleOpenIonetDeployment}
                              >
                                {t('查看关联部署')}
                              </Button>
                            )}
                          </Space>
                        </Banner>
                      )}

                      <Form.Select
                        field='type'
                        label={t('类型')}
                        placeholder={t('请选择渠道类型')}
                        rules={[
                          { required: true, message: t('请选择渠道类型') },
                        ]}
                        optionList={channelOptionList}
                        style={{ width: '100%' }}
                        filter={selectFilter}
                        autoClearSearchValue={false}
                        searchPosition='dropdown'
                        onSearch={(value) => setChannelSearchValue(value)}
                        renderOptionItem={renderChannelOption}
                        onChange={(value) =>
                          handleInputChange(
                            'type',
                            typeof value === 'number' ? value : Number(value),
                          )
                        }
                        disabled={isIonetLocked}
                      />

                      {inputs.type === 57 && (
                        <Banner
                          type='warning'
                          closeIcon={null}
                          className='mb-4 rounded-xl'
                          description={t(
                            '免责声明：仅限个人使用，请勿分发或共享任何凭证。该渠道存在前置条件与使用门槛，请在充分了解流程与风险后使用，并遵守 OpenAI 的相关条款与政策。相关凭证与配置仅限接入 Codex CLI 使用，不适用于其他客户端、平台或渠道。',
                          )}
                        />
                      )}

                      {inputs.type === 20 && (
                        <Form.Switch
                          field='is_enterprise_account'
                          label={t('是否为企业账户')}
                          checkedText={t('是')}
                          uncheckedText={t('否')}
                          onChange={(value) => {
                            setIsEnterpriseAccount(value);
                            handleInputChange('is_enterprise_account', value);
                          }}
                          extraText={t(
                            '企业账户为特殊返回格式，需要特殊处理，如果非企业账户，请勿勾选',
                          )}
                          initValue={inputs.is_enterprise_account}
                        />
                      )}

                      <Form.Input
                        field='name'
                        label={t('名称')}
                        placeholder={t('请为渠道命名')}
                        rules={[{ required: true, message: t('请为渠道命名') }]}
                        showClear
                        onChange={(value) => handleInputChange('name', value)}
                        autoComplete='new-password'
                      />

                      {inputs.type === 33 && (
                        <>
                          <Form.Select
                            field='aws_key_type'
                            label={t('密钥格式')}
                            placeholder={t('请选择密钥格式')}
                            optionList={[
                              {
                                label: 'AccessKey / SecretAccessKey',
                                value: 'ak_sk',
                              },
                              { label: 'API Key', value: 'api_key' },
                            ]}
                            style={{ width: '100%' }}

                            onChange={(value) => {
                              handleChannelOtherSettingsChange(
                                'aws_key_type',
                                typeof value === 'string' ? value : '',
                              );
                            }}
                            extraText={t(
                              'AK/SK 模式：使用 AccessKey 和 SecretAccessKey；API Key 模式：使用 API Key',
                            )}
                          />
                        </>
                      )}

                      {inputs.type === 41 && (
                        <Form.Select
                          field='vertex_key_type'
                          label={t('密钥格式')}
                          placeholder={t('请选择密钥格式')}
                          optionList={[
                            { label: 'JSON', value: 'json' },
                            { label: 'API Key', value: 'api_key' },
                          ]}
                          style={{ width: '100%' }}

                          onChange={(value) => {
                            // 更新设置中的 vertex_key_type
                            handleChannelOtherSettingsChange(
                              'vertex_key_type',
                              typeof value === 'string' ? value : '',
                            );
                            // 切换为 api_key 时，关闭批量与手动/文件切换，并清理已选文件
                            if (value === 'api_key') {
                              setBatch(false);
                              setUseManualInput(false);
                              setVertexKeys([]);
                              setVertexFileList([]);
                              if (formApiRef.current) {
                                formApiRef.current.setValue('vertex_files', []);
                              }
                            }
                          }}
                          extraText={
                            inputs.vertex_key_type === 'api_key'
                              ? t('API Key 模式下不支持批量创建')
                              : t('JSON 模式支持手动输入或上传服务账号 JSON')
                          }
                        />
                      )}
                      {batch ? (
                        inputs.type === 41 &&
                        (inputs.vertex_key_type || 'json') === 'json' ? (
                          <Form.Upload
                            action=''
                            field='vertex_files'
                            label={t('密钥文件 (.json)')}
                            accept='.json'
                            multiple
                            draggable
                            dragIcon={<IconBolt />}
                            dragMainText={t('点击上传文件或拖拽文件到这里')}
                            dragSubText={t('仅支持 JSON 文件，支持多文件')}
                            style={{ marginTop: 10 }}
                            uploadTrigger='custom'
                            beforeUpload={() => false}
                            onChange={handleVertexUploadChange}
                            fileList={vertexFileList}
                            rules={
                              isEdit
                                ? []
                                : [
                                    {
                                      required: true,
                                      message: t('请上传密钥文件'),
                                    },
                                  ]
                            }
                            extraText={batchExtra}
                          />
                        ) : (
                          <Form.TextArea
                            field='key'
                            label={t('密钥')}
                            placeholder={
                              inputs.type === 33
                                ? inputs.aws_key_type === 'api_key'
                                  ? t(
                                      '请输入 API Key，一行一个，格式：APIKey|Region',
                                    )
                                  : t(
                                      '请输入密钥，一行一个，格式：AccessKey|SecretAccessKey|Region',
                                    )
                                : t('请输入密钥，一行一个')
                            }
                            rules={
                              isEdit
                                ? []
                                : [{ required: true, message: t('请输入密钥') }]
                            }
                            autosize
                            autoComplete='new-password'
                            onChange={(value) =>
                              handleInputChange('key', value)
                            }
                            disabled={isIonetLocked}
                            extraText={
                              <div className='flex items-center gap-2 flex-wrap'>
                                {isEdit &&
                                  isMultiKeyChannel &&
                                  keyMode === 'append' && (
                                    <Text type='warning' size='small'>
                                      {t(
                                        '追加模式：新密钥将添加到现有密钥列表的末尾',
                                      )}
                                    </Text>
                                  )}
                                {isEdit && canRevealChannelKey && (
                                  <Button
                                    size='small'
                                    type='primary'
                                    theme='outline'
                                    onClick={() => {
                                      void handleShow2FAModal();
                                    }}
                                  >
                                    {t('查看密钥')}
                                  </Button>
                                )}
                                {batchExtra}
                              </div>
                            }
                            showClear
                          />
                        )
                      ) : (
                        <>
                          {inputs.type === 57 ? (
                            <>
                              <Form.TextArea
                                field='key'
                                label={
                                  isEdit
                                    ? t(
                                        '密钥（编辑模式下，保存的密钥不会显示）',
                                      )
                                    : t('密钥')
                                }
                                placeholder={t(
                                  '请输入 JSON 格式的 OAuth 凭据，例如：\n{\n  "access_token": "...",\n  "account_id": "..." \n}',
                                )}
                                rules={
                                  isEdit
                                    ? []
                                    : [
                                        {
                                          required: true,
                                          message: t('请输入密钥'),
                                        },
                                      ]
                                }
                                autoComplete='new-password'
                                onChange={(value) =>
                                  handleInputChange('key', value)
                                }
                                disabled={isIonetLocked}
                                extraText={
                                  <div className='flex flex-col gap-2'>
                                    <Text type='tertiary' size='small'>
                                      {t(
                                        '仅支持 JSON 对象，必须包含 access_token 与 account_id',
                                      )}
                                    </Text>

                                    <Space wrap spacing='tight'>
                                      <Button
                                        size='small'
                                        type='primary'
                                        theme='outline'
                                        onClick={() =>
                                          setCodexOAuthModalVisible(true)
                                        }
                                        disabled={isIonetLocked}
                                      >
                                        {t('Codex 授权')}
                                      </Button>
                                      {isEdit && (
                                        <Button
                                          size='small'
                                          type='primary'
                                          theme='outline'
                                          onClick={() => {
                                            void handleRefreshCodexCredential();
                                          }}
                                          loading={codexCredentialRefreshing}
                                          disabled={isIonetLocked}
                                        >
                                          {t('刷新凭证')}
                                        </Button>
                                      )}
                                      <Button
                                        size='small'
                                        type='primary'
                                        theme='outline'
                                        onClick={() => formatJsonField('key')}
                                        disabled={isIonetLocked}
                                      >
                                        {t('格式化')}
                                      </Button>
                                      {isEdit && canRevealChannelKey && (
                                        <Button
                                          size='small'
                                          type='primary'
                                          theme='outline'
                                          onClick={() => {
                                            void handleShow2FAModal();
                                          }}
                                          disabled={isIonetLocked}
                                        >
                                          {t('查看密钥')}
                                        </Button>
                                      )}
                                      {batchExtra}
                                    </Space>
                                  </div>
                                }
                                autosize
                                showClear
                              />

                              <CodexOAuthModal
                                visible={codexOAuthModalVisible}
                                onCancel={() =>
                                  setCodexOAuthModalVisible(false)
                                }
                                onSuccess={handleCodexOAuthGenerated}
                              />
                            </>
                          ) : inputs.type === 41 &&
                            (inputs.vertex_key_type || 'json') === 'json' ? (
                            <>
                              {!batch && (
                                <div className='flex items-center justify-between mb-3'>
                                  <Text className='text-sm font-medium'>
                                    {t('密钥输入方式')}
                                  </Text>
                                  <Space>
                                    <Button
                                      size='small'
                                      type={
                                        !useManualInput ? 'primary' : 'tertiary'
                                      }
                                      onClick={() => {
                                        setUseManualInput(false);
                                        // 切换到文件上传模式时清空手动输入的密钥
                                        if (formApiRef.current) {
                                          formApiRef.current.setValue(
                                            'key',
                                            '',
                                          );
                                        }
                                        handleInputChange('key', '');
                                      }}
                                    >
                                      {t('文件上传')}
                                    </Button>
                                    <Button
                                      size='small'
                                      type={
                                        useManualInput ? 'primary' : 'tertiary'
                                      }
                                      onClick={() => {
                                        setUseManualInput(true);
                                        // 切换到手动输入模式时清空文件上传相关状态
                                        setVertexKeys([]);
                                        setVertexFileList([]);
                                        if (formApiRef.current) {
                                          formApiRef.current.setValue(
                                            'vertex_files',
                                            [],
                                          );
                                        }
                                        setInputs((prev) => ({
                                          ...prev,
                                          vertex_files: [],
                                        }));
                                      }}
                                    >
                                      {t('手动输入')}
                                    </Button>
                                  </Space>
                                </div>
                              )}

                              {batch && (
                                <Banner
                                  type='info'
                                  description={t(
                                    '批量创建模式下仅支持文件上传，不支持手动输入',
                                  )}
                                  className='!rounded-lg mb-3'
                                />
                              )}

                              {useManualInput && !batch ? (
                                <Form.TextArea
                                  field='key'
                                  label={
                                    isEdit
                                      ? t(
                                          '密钥（编辑模式下，保存的密钥不会显示）',
                                        )
                                      : t('密钥')
                                  }
                                  placeholder={t(
                                    '请输入 JSON 格式的密钥内容，例如：\n{\n  "type": "service_account",\n  "project_id": "your-project-id",\n  "private_key_id": "...",\n  "private_key": "...",\n  "client_email": "...",\n  "client_id": "...",\n  "auth_uri": "...",\n  "token_uri": "...",\n  "auth_provider_x509_cert_url": "...",\n  "client_x509_cert_url": "..."\n}',
                                  )}
                                  rules={
                                    isEdit
                                      ? []
                                      : [
                                          {
                                            required: true,
                                            message: t('请输入密钥'),
                                          },
                                        ]
                                  }
                                  autoComplete='new-password'
                                  onChange={(value) =>
                                    handleInputChange('key', value)
                                  }
                                  extraText={
                                    <div className='flex items-center gap-2'>
                                      <Text type='tertiary' size='small'>
                                        {t('请输入完整的 JSON 格式密钥内容')}
                                      </Text>
                                      {isEdit &&
                                        isMultiKeyChannel &&
                                        keyMode === 'append' && (
                                          <Text type='warning' size='small'>
                                            {t(
                                              '追加模式：新密钥将添加到现有密钥列表的末尾',
                                            )}
                                          </Text>
                                        )}
                                      {isEdit && canRevealChannelKey && (
                                        <Button
                                          size='small'
                                          type='primary'
                                          theme='outline'
                                          onClick={() => {
                                            void handleShow2FAModal();
                                          }}
                                        >
                                          {t('查看密钥')}
                                        </Button>
                                      )}
                                      {batchExtra}
                                    </div>
                                  }
                                  autosize
                                  showClear
                                />
                              ) : (
                                <Form.Upload
                                  action=''
                                  field='vertex_files'
                                  label={t('密钥文件 (.json)')}
                                  accept='.json'
                                  draggable
                                  dragIcon={<IconBolt />}
                                  dragMainText={t(
                                    '点击上传文件或拖拽文件到这里',
                                  )}
                                  dragSubText={t('仅支持 JSON 文件')}
                                  style={{ marginTop: 10 }}
                                  uploadTrigger='custom'
                                  beforeUpload={() => false}
                                  onChange={handleVertexUploadChange}
                                  fileList={vertexFileList}
                                  rules={
                                    isEdit
                                      ? []
                                      : [
                                          {
                                            required: true,
                                            message: t('请上传密钥文件'),
                                          },
                                        ]
                                  }
                                  extraText={batchExtra}
                                />
                              )}
                            </>
                          ) : (
                            <Form.Input
                              field='key'
                              label={
                                isEdit
                                  ? t('密钥（编辑模式下，保存的密钥不会显示）')
                                  : t('密钥')
                              }
                              placeholder={
                                inputs.type === 33
                                  ? inputs.aws_key_type === 'api_key'
                                    ? t('请输入 API Key，格式：APIKey|Region')
                                    : t(
                                        '按照如下格式输入：AccessKey|SecretAccessKey|Region',
                                      )
                                  : t(type2secretPrompt(inputs.type))
                              }
                              rules={
                                isEdit
                                  ? []
                                  : [
                                      {
                                        required: true,
                                        message: t('请输入密钥'),
                                      },
                                    ]
                              }
                              autoComplete='new-password'
                              onChange={(value) =>
                                handleInputChange('key', value)
                              }
                              extraText={
                                <div className='flex items-center gap-2'>
                                  {isEdit &&
                                    isMultiKeyChannel &&
                                    keyMode === 'append' && (
                                      <Text type='warning' size='small'>
                                        {t(
                                          '追加模式：新密钥将添加到现有密钥列表的末尾',
                                        )}
                                      </Text>
                                    )}
                                  {isEdit && canRevealChannelKey && (
                                    <Button
                                      size='small'
                                      type='primary'
                                      theme='outline'
                                      onClick={() => {
                                        void handleShow2FAModal();
                                      }}
                                    >
                                      {t('查看密钥')}
                                    </Button>
                                  )}
                                  {batchExtra}
                                </div>
                              }
                              showClear
                            />
                          )}
                        </>
                      )}

                      {isEdit && isMultiKeyChannel && (
                        <Form.Select
                          field='key_mode'
                          label={t('密钥更新模式')}
                          placeholder={t('请选择密钥更新模式')}
                          optionList={[
                            { label: t('追加到现有密钥'), value: 'append' },
                            { label: t('覆盖现有密钥'), value: 'replace' },
                          ]}
                          style={{ width: '100%' }}

                          onChange={(value) =>
                            setKeyMode(typeof value === 'string' ? value : '')
                          }
                          extraText={
                            <Text type='tertiary' size='small'>
                              {keyMode === 'replace'
                                ? t('覆盖模式：将完全替换现有的所有密钥')
                                : t('追加模式：将新密钥添加到现有密钥列表末尾')}
                            </Text>
                          }
                        />
                      )}
                      {batch && multiToSingle && (
                        <>
                          <Form.Select
                            field='multi_key_mode'
                            label={t('密钥聚合模式')}
                            placeholder={t('请选择多密钥使用策略')}
                            optionList={[
                              { label: t('随机'), value: 'random' },
                              { label: t('轮询'), value: 'polling' },
                            ]}
                            style={{ width: '100%' }}

                            onChange={(value) => {
                              setMultiKeyMode(
                                typeof value === 'string' ? value : '',
                              );
                              handleInputChange(
                                'multi_key_mode',
                                typeof value === 'string' ? value : '',
                              );
                            }}
                          />
                          {inputs.multi_key_mode === 'polling' && (
                            <Banner
                              type='warning'
                              description={t(
                                '轮询模式必须搭配Redis和内存缓存功能使用，否则性能将大幅降低，并且无法实现轮询功能',
                              )}
                              className='!rounded-lg mt-2'
                            />
                          )}
                        </>
                      )}

                      {inputs.type === 18 && (
                        <Form.Input
                          field='other'
                          label={t('模型版本')}
                          placeholder={
                            '请输入星火大模型版本，注意是接口地址中的版本号，例如：v2.1'
                          }
                          onChange={(value) =>
                            handleInputChange('other', value)
                          }
                          showClear
                        />
                      )}

                      {inputs.type === 41 && (
                        <JSONEditor
                          key={`region-${isEdit ? channelId : 'new'}`}
                          field='other'
                          label={t('部署地区')}
                          placeholder={t(
                            '请输入部署地区，例如：us-central1\n支持使用模型映射格式\n{\n    "default": "us-central1",\n    "claude-3-5-sonnet-20240620": "europe-west1"\n}',
                          )}
                          value={inputs.other || ''}
                          onChange={(value) =>
                            handleInputChange('other', value)
                          }
                          rules={[
                            { required: true, message: t('请填写部署地区') },
                          ]}
                          template={REGION_EXAMPLE}
                          templateLabel={t('填入模板')}
                          editorType='region'
                          formApi={formApiRef.current}
                          extraText={t('设置默认地区和特定模型的专用地区')}
                        />
                      )}

                      {inputs.type === 21 && (
                        <Form.Input
                          field='other'
                          label={t('知识库 ID')}
                          placeholder={'请输入知识库 ID，例如：123456'}
                          onChange={(value) =>
                            handleInputChange('other', value)
                          }
                          showClear
                        />
                      )}

                      {inputs.type === 39 && (
                        <Form.Input
                          field='other'
                          label='Account ID'
                          placeholder={
                            '请输入Account ID，例如：d6b5da8hk1awo8nap34ube6gh'
                          }
                          onChange={(value) =>
                            handleInputChange('other', value)
                          }
                          showClear
                        />
                      )}

                      {inputs.type === 49 && (
                        <Form.Input
                          field='other'
                          label={t('智能体ID')}
                          placeholder={'请输入智能体ID，例如：7342866812345'}
                          onChange={(value) =>
                            handleInputChange('other', value)
                          }
                          showClear
                        />
                      )}

                      {isOpenAICompatibleType(inputs.type) && (
                        <Form.Input
                          field='openai_organization'
                          label={t('组织')}
                          placeholder={t('请输入组织org-xxx')}
                          showClear
                          helpText={t('组织，不填则为默认组织')}
                          onChange={(value) =>
                            handleInputChange('openai_organization', value)
                          }
                        />
                      )}

                      {/* API Configuration Section */}
                      {showApiConfigCard && (
                        <div onClick={handleApiConfigSecretClick}>
                          {inputs.type === 40 && (
                            <Banner
                              type='info'
                              description={
                                <div>
                                  <Text strong>{t('邀请链接')}:</Text>
                                  <Text
                                    link
                                    underline
                                    className='ml-2 cursor-pointer'
                                    onClick={() =>
                                      window.open(
                                        'https://cloud.siliconflow.cn/i/hij0YNTZ',
                                      )
                                    }
                                  >
                                    https://cloud.siliconflow.cn/i/hij0YNTZ
                                  </Text>
                                </div>
                              }
                              className='!rounded-lg'
                            />
                          )}

                          {inputs.type === 3 && (
                            <>
                              <Banner
                                type='warning'
                                description={t(
                                  '2025年5月10日后添加的渠道，不需要再在部署的时候移除模型名称中的"."',
                                )}
                                className='!rounded-lg'
                              />
                              <div>
                                <Form.Input
                                  field='base_url'
                                  label='AZURE_OPENAI_ENDPOINT'
                                  placeholder={t(
                                    '请输入 AZURE_OPENAI_ENDPOINT，例如：https://docs-test-001.openai.azure.com',
                                  )}
                                  onChange={(value) =>
                                    handleInputChange(
                                      'base_url',
                                      typeof value === 'string' ? value : '',
                                    )
                                  }
                                  showClear
                                  disabled={isIonetLocked}
                                />
                              </div>
                              <div>
                                <Form.Input
                                  field='other'
                                  label={t('默认 API 版本')}
                                  placeholder={t(
                                    '请输入默认 API 版本，例如：2025-04-01-preview',
                                  )}
                                  onChange={(value) =>
                                    handleInputChange('other', value)
                                  }
                                  showClear
                                />
                              </div>
                              <div>
                                <Form.Input
                                  field='azure_responses_version'
                                  label={t(
                                    '默认 Responses API 版本，为空则使用上方版本',
                                  )}
                                  placeholder={t('例如：preview')}
                                  onChange={(value) =>
                                    handleChannelOtherSettingsChange(
                                      'azure_responses_version',
                                      value,
                                    )
                                  }
                                  showClear
                                />
                              </div>
                            </>
                          )}

                          {inputs.type === 8 && (
                            <>
                              <Banner
                                type='warning'
                                description={t(
                                  '如果你对接的是上游One API或者New API等转发项目，请使用OpenAI类型，不要使用此类型，除非你知道你在做什么。',
                                )}
                                className='!rounded-lg'
                              />
                              <div>
                                <Form.Input
                                  field='base_url'
                                  label={t('完整的 Base URL，支持变量{model}')}
                                  placeholder={t(
                                    '请输入完整的URL，例如：https://api.openai.com/v1/chat/completions',
                                  )}
                                  onChange={(value) =>
                                    handleInputChange(
                                      'base_url',
                                      typeof value === 'string' ? value : '',
                                    )
                                  }
                                  showClear
                                  disabled={isIonetLocked}
                                />
                              </div>
                            </>
                          )}

                          {inputs.type === 37 && (
                            <Banner
                              type='warning'
                              description={t(
                                'Dify渠道只适配chatflow和agent，并且agent不支持图片！',
                              )}
                              className='!rounded-lg'
                            />
                          )}

                          {inputs.type !== 3 &&
                            inputs.type !== 8 &&
                            inputs.type !== 22 &&
                            inputs.type !== 36 &&
                            (inputs.type !== 45 || doubaoApiEditUnlocked) && (
                              <div>
                                <Form.Input
                                  field='base_url'
                                  label={t('API地址')}
                                  placeholder={t(
                                    '此项可选，用于通过自定义API地址来进行 API 调用，末尾不要带/v1和/',
                                  )}
                                  onChange={(value) =>
                                    handleInputChange(
                                      'base_url',
                                      typeof value === 'string' ? value : '',
                                    )
                                  }
                                  showClear
                                  disabled={isIonetLocked}
                                  extraText={t(
                                    '对于官方渠道，new-api已经内置地址，除非是第三方代理站点或者Azure的特殊接入地址，否则不需要填写',
                                  )}
                                />
                              </div>
                            )}

                          {inputs.type === 22 && (
                            <div>
                              <Form.Input
                                field='base_url'
                                label={t('私有部署地址')}
                                placeholder={t(
                                  '请输入私有部署地址，格式为：https://fastgpt.run/api/openapi',
                                )}
                                onChange={(value) =>
                                  handleInputChange(
                                    'base_url',
                                    typeof value === 'string' ? value : '',
                                  )
                                }
                                showClear
                                disabled={isIonetLocked}
                              />
                            </div>
                          )}

                          {inputs.type === 36 && (
                            <div>
                              <Form.Input
                                field='base_url'
                                label={t(
                                  '注意非Chat API，请务必填写正确的API地址，否则可能导致无法使用',
                                )}
                                placeholder={t(
                                  '请输入到 /suno 前的路径，通常就是域名，例如：https://api.example.com',
                                )}
                                onChange={(value) =>
                                  handleInputChange(
                                    'base_url',
                                    typeof value === 'string' ? value : '',
                                  )
                                }
                                showClear
                                disabled={isIonetLocked}
                              />
                            </div>
                          )}

                          {inputs.type === 45 && !doubaoApiEditUnlocked && (
                            <div>
                              <Form.Select
                                field='base_url'
                                label={t('API地址')}
                                placeholder={t('请选择API地址')}
                                onChange={(value) =>
                                  handleInputChange(
                                    'base_url',
                                    typeof value === 'string' ? value : '',
                                  )
                                }
                                optionList={[
                                  {
                                    value: 'https://ark.cn-beijing.volces.com',
                                    label: 'https://ark.cn-beijing.volces.com',
                                  },
                                  {
                                    value:
                                      'https://ark.ap-southeast.bytepluses.com',
                                    label:
                                      'https://ark.ap-southeast.bytepluses.com',
                                  },
                                  {
                                    value:
                                      DEPRECATED_DOUBAO_CODING_PLAN_BASE_URL,
                                    label: doubaoCodingPlanOptionLabel,
                                    disabled:
                                      !canKeepDeprecatedDoubaoCodingPlan,
                                  },
                                ]}

                                disabled={isIonetLocked}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {/* Model Selection - Part of Core Config */}
                      <Form.Select
                        field='models'
                        label={t('模型')}
                        placeholder={t('请选择该渠道所支持的模型')}
                        rules={[{ required: true, message: t('请选择模型') }]}
                        multiple
                        filter={selectFilter}
                        allowCreate
                        autoClearSearchValue={false}
                        searchPosition='dropdown'
                        optionList={modelOptions}
                        onSearch={(value) => setModelSearchValue(value)}
                        innerBottomSlot={
                          modelSearchHintText ? (
                            <Text className='px-3 py-2 block text-xs !text-semi-color-text-2'>
                              {modelSearchHintText}
                            </Text>
                          ) : null
                        }
                        style={{ width: '100%' }}
                        onChange={(value) =>
                          handleModelsChange(Array.isArray(value) ? value : [])
                        }
                        renderSelectedItem={(optionNode: {
                          value?: string | number;
                          label?: React.ReactNode;
                        }) => {
                          const modelName = String(optionNode?.value ?? '');
                          return {
                            isRenderInTag: true,
                            content: (
                              <span
                                className='cursor-pointer select-none'
                                role='button'
                                tabIndex={0}
                                title={t('点击复制模型名称')}
                                onClick={(e) => {
                                  void (async () => {
                                    e.stopPropagation();
                                    const ok = await copy(modelName);
                                    if (ok) {
                                      showSuccess(
                                        t('已复制：{{name}}', {
                                          name: modelName,
                                        }),
                                      );
                                    } else {
                                      showError(t('复制失败'));
                                    }
                                  })();
                                }}
                              >
                                {optionNode.label || modelName}
                              </span>
                            ),
                          };
                        }}
                        extraText={
                          <Space>
                            <Button
                              size='small'
                              type='primary'
                              onClick={() =>
                                handleInputChange('models', basicModels)
                              }
                            >
                              {t('填入相关模型')}
                            </Button>
                            {MODEL_FETCHABLE_CHANNEL_TYPES.has(inputs.type) && (
                              <Button
                                size='small'
                                type='tertiary'
                                onClick={() => {
                                  void fetchUpstreamModelList('models');
                                }}
                              >
                                {t('获取模型列表')}
                              </Button>
                            )}
                            <Dropdown
                              trigger='click'
                              position='bottomRight'
                              menu={[
                                {
                                  node: 'item' as const,
                                  name: t('填入所有模型'),
                                  onClick: () =>
                                    handleInputChange('models', fullModels),
                                },
                                ...(inputs.type === 4 && isEdit
                                  ? [
                                      {
                                        node: 'item' as const,
                                        name: t('Ollama 模型管理'),
                                        onClick: () =>
                                          setOllamaModalVisible(true),
                                      },
                                    ]
                                  : []),
                                { node: 'divider' as const },
                                {
                                  node: 'item' as const,
                                  name: t('复制所有模型'),
                                  onClick: () => {
                                    if (inputs.models.length === 0) {
                                      showInfo(t('没有模型可以复制'));
                                      return;
                                    }
                                    try {
                                      void copy(inputs.models.join(','));
                                      showSuccess(t('模型列表已复制到剪贴板'));
                                    } catch (_error) {
                                      showError(t('复制失败'));
                                    }
                                  },
                                },
                                {
                                  node: 'item' as const,
                                  name: t('清除所有模型'),
                                  type: 'danger' as const,
                                  onClick: () =>
                                    handleInputChange('models', []),
                                },
                                ...(modelGroups && modelGroups.length > 0
                                  ? [
                                      { node: 'divider' as const },
                                      ...modelGroups.map((group) => ({
                                        node: 'item' as const,
                                        name: group.name,
                                        onClick: () => {
                                          let items: string[] = [];
                                          try {
                                            if (Array.isArray(group.items)) {
                                              items = group.items;
                                            } else if (
                                              typeof group.items === 'string'
                                            ) {
                                              const parsed = parseChannelJson(
                                                group.items || '[]',
                                              );
                                              if (Array.isArray(parsed))
                                                items = parsed.filter(
                                                  (item): item is string =>
                                                    typeof item === 'string',
                                                );
                                            }
                                          } catch {}
                                          const current =
                                            formApiRef.current?.getValue(
                                              'models',
                                            ) ||
                                            inputs.models ||
                                            [];
                                          const merged = Array.from(
                                            new Set(
                                              [...current, ...items]
                                                .map((m) => (m || '').trim())
                                                .filter(Boolean),
                                            ),
                                          );
                                          handleInputChange('models', merged);
                                        },
                                      })),
                                    ]
                                  : []),
                              ]}
                            >
                              <Button size='small' type='tertiary'>
                                {t('更多')}{' '}
                                <IconChevronDown
                                  {...legacyChannelIconSize(12)}
                                />
                              </Button>
                            </Dropdown>
                          </Space>
                        }
                      />

                      {/* Custom Model Name - Core Config */}
                      <Form.Input
                        field='custom_model'
                        label={t('自定义模型名称')}
                        placeholder={t('输入自定义模型名称')}
                        onChange={(value) => setCustomModel(value.trim())}

                        suffix={
                          <Button
                            size='small'
                            type='primary'
                            onClick={addCustomModels}
                          >
                            {t('填入')}
                          </Button>
                        }
                      />

                      {/* Groups - Core Config */}
                      <Form.Select
                        field='groups'
                        label={t('分组')}
                        placeholder={t('请选择可以使用该渠道的分组')}
                        multiple

                        optionList={groupOptions}
                        style={{ width: '100%' }}
                        position='top'
                        onChange={(value) =>
                          handleInputChange(
                            'groups',
                            Array.isArray(value)
                              ? value.filter(
                                  (group): group is string =>
                                    typeof group === 'string',
                                )
                              : [],
                          )
                        }
                      />

                      {Array.isArray(inputs.models) &&
                        inputs.models.length > 0 && (
                          <section aria-labelledby='channel-model-groups-heading'>
                            <Form.Slot
                              label={
                                <span id='channel-model-groups-heading'>
                                  {t('模型分组覆盖')}
                                </span>
                              }
                            >
                              <Card
                                className='!rounded-2xl'
                                bodyStyle={{ padding: '16px' }}
                              >
                                <div className='space-y-1'>
                                  {inputs.models.map((model, modelIndex) => {
                                    const selectedGroups =
                                      modelGroupOverrides[model] || [];
                                    const availableGroups = Array.from(
                                      new Set([
                                        ...groupOptions.map(
                                          (option) => option.value,
                                        ),
                                        ...(inputs.groups || []),
                                        ...savedModelGroupOptions,
                                        ...selectedGroups,
                                      ]),
                                    );
                                    return (
                                      <Row
                                        key={model}
                                        gutter={8}
                                        align='middle'
                                      >
                                        <Col span={10}>
                                          <Input
                                            value={model}
                                            readonly
                                            title={model}
                                            aria-label={`${t('模型')} ${model}`}
                                          />
                                        </Col>
                                        <Col span={12}>
                                          <span
                                            id={`channel-model-group-${modelIndex}-label`}
                                            className='sr-only'
                                          >
                                            {t('模型 {{model}} 的分组覆盖', {
                                              model,
                                            })}
                                          </span>
                                          <Select
                                            aria-labelledby={`channel-model-group-${modelIndex}-label`}
                                            searchPosition='dropdown'
                                            inputProps={{
                                              'aria-label': t(
                                                '模型 {{model}} 的分组覆盖',
                                                { model },
                                              ),
                                            }}
                                            placeholder={t(
                                              '留空以使用渠道分组',
                                            )}
                                            multiple

                                            optionList={availableGroups.map(
                                              (group) => ({
                                                value: group,
                                                label: group,
                                              }),
                                            )}
                                            value={selectedGroups}
                                            filter
                                            showClear
                                            style={{ width: '100%' }}
                                            onChange={(value) =>
                                              handleModelGroupsChange(
                                                model,
                                                Array.isArray(value)
                                                  ? value
                                                  : [],
                                              )
                                            }
                                          />
                                        </Col>
                                        <Col span={2}>
                                          <Button
                                            icon={<IconDelete />}
                                            type='danger'
                                            theme='borderless'
                                            aria-label={`${t('清空')} ${model}`}
                                            title={t('留空以使用渠道分组')}
                                            disabled={
                                              selectedGroups.length === 0
                                            }
                                            onClick={() =>
                                              handleModelGroupsChange(model, [])
                                            }
                                            style={{ width: '100%' }}
                                          />
                                        </Col>
                                      </Row>
                                    );
                                  })}
                                </div>
                                <Divider margin='12px' align='center'>
                                  <Text
                                    type='tertiary'
                                    size='small'
                                    className='whitespace-normal'
                                  >
                                    {t(
                                      '为模型选择非空分组会替换渠道分组；清空该模型的选择后，将继承渠道分组。',
                                    )}
                                  </Text>
                                </Divider>
                              </Card>
                            </Form.Slot>
                          </section>
                        )}

                      {/* Model Mapping - Core Config */}
                      <JSONEditor
                        key={`model_mapping-${isEdit ? channelId : 'new'}`}
                        field='model_mapping'
                        label={t('模型重定向')}
                        placeholder={
                          t(
                            '此项可选，用于修改请求体中的模型名称，为一个 JSON 字符串，键为请求中模型名称，值为要替换的模型名称，例如：',
                          ) +
                          `\n${JSON.stringify(MODEL_MAPPING_EXAMPLE, null, 2)}`
                        }
                        value={inputs.model_mapping || ''}
                        onChange={(value) =>
                          handleInputChange('model_mapping', value)
                        }
                        template={MODEL_MAPPING_EXAMPLE}
                        templateLabel={t('填入模板')}
                        editorType='keyValue'
                        formApi={formApiRef.current}
                        renderStringValueSuffix={({ pairKey, value }) => {
                          if (!MODEL_FETCHABLE_CHANNEL_TYPES.has(inputs.type)) {
                            return null;
                          }
                          const disabled = !String(pairKey ?? '').trim();
                          return (
                            <Tooltip content={t('选择模型')}>
                              <Button
                                type='tertiary'
                                theme='borderless'
                                size='small'
                                icon={
                                  <IconSearch {...legacyChannelIconSize(14)} />
                                }
                                disabled={disabled}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openModelMappingValueModal({
                                    pairKey,
                                    value,
                                  });
                                }}
                              />
                            </Tooltip>
                          );
                        }}
                        extraText={t(
                          '键为请求中的模型名称，值为要替换的模型名称',
                        )}
                      />

                      {/* Auto Ban - Core Config */}
                      <Form.Switch
                        field='auto_ban'
                        label={t('是否自动禁用')}
                        checkedText={t('开')}
                        uncheckedText={t('关')}
                        onChange={(value) => setAutoBan(value)}
                        extraText={t(
                          '仅当自动禁用开启时有效，关闭后不会自动禁用该渠道',
                        )}
                        initValue={autoBan}
                      />

                      {showCoreChatToResponses && chatToResponsesField}
                      {/* Test Model - Core Config */}
                      <Form.Input
                        field='test_model'
                        label={t('默认测试模型')}
                        placeholder={t('不填则为模型列表第一个')}
                        onChange={(value) =>
                          handleInputChange('test_model', value)
                        }
                        showClear
                      />
                    </Card>

                    {/* Advanced Settings Toggle / Collapse */}
                    {isMobile ? (
                      <Collapse
                        activeKey={advancedSettingsOpen ? ['advanced'] : []}
                        onChange={(keys) =>
                          toggleAdvancedSettings(
                            keys?.includes('advanced') ?? false,
                          )
                        }
                      >
                        <Collapse.Panel
                          header={
                            <div className='flex items-center gap-2'>
                              <IconSetting {...legacyChannelIconSize(16)} />
                              <Text className='font-medium'>
                                {t('高级设置')}
                              </Text>
                            </div>
                          }
                          itemKey='advanced'
                        >
                          {advancedSettingsContent}
                        </Collapse.Panel>
                      </Collapse>
                    ) : (
                      /* Desktop: toggle button to open side panel */
                      <div
                        className='flex items-center justify-between p-3 rounded-xl cursor-pointer transition-colors hover:bg-gray-50'
                        style={{
                          backgroundColor: advancedSettingsOpen
                            ? 'var(--semi-color-primary-light-default)'
                            : 'var(--semi-color-fill-0)',
                          border: '1px solid var(--semi-color-fill-2)',
                        }}
                        onClick={() =>
                          toggleAdvancedSettings(!advancedSettingsOpen)
                        }
                      >
                        <div className='flex items-center gap-2'>
                          <IconSetting {...legacyChannelIconSize(16)} />
                          <Text className='font-medium'>{t('高级设置')}</Text>
                        </div>
                        <div
                          className='flex items-center gap-1 text-sm'
                          style={{ color: 'var(--semi-color-primary)' }}
                        >
                          <Text
                            size='small'
                            style={{ color: 'var(--semi-color-primary)' }}
                          >
                            {advancedSettingsOpen
                              ? t('收起')
                              : isEdit
                                ? t('向左展开')
                                : t('向右展开')}
                          </Text>
                          <IconChevronDown
                            {...legacyChannelIconSize(14)}
                            style={{
                              transform: advancedSettingsOpen
                                ? 'rotate(180deg)'
                                : isEdit
                                  ? 'rotate(90deg)'
                                  : 'rotate(-90deg)',
                              transition: 'transform 0.2s',
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </Spin>

                {/* Desktop: Advanced Settings Side Panel - rendered inside Form tree */}
                {!isMobile && advancedSettingsOpen && (
                  <div
                    className='fixed top-0 h-full overflow-y-auto z-[999] semi-sidesheet-inner'
                    style={{
                      width: 600,
                      [isEdit ? 'right' : 'left']: 600,
                      backgroundColor: 'var(--semi-color-bg-0)',
                      borderLeft: isEdit
                        ? 'none'
                        : '1px solid var(--semi-color-border)',
                      borderRight: isEdit
                        ? '1px solid var(--semi-color-border)'
                        : 'none',
                      animation: `slideIn${isEdit ? 'Left' : 'Right'} 0.3s ease-out`,
                    }}
                  >
                    <div className='semi-sidesheet-header'>
                      <div className='semi-sidesheet-title'>
                        <Space>
                          <Tag color='cyan' shape='circle'>
                            {t('高级')}
                          </Tag>
                          <Title heading={4} className='m-0'>
                            {t('高级设置')}
                          </Title>
                        </Space>
                      </div>
                      <Button
                        className='semi-sidesheet-close'
                        type='tertiary'
                        theme='borderless'
                        icon={<IconClose />}
                        size='small'
                        onClick={() => setAdvancedSettingsOpen(false)}
                      />
                    </div>
                    <div className='semi-sidesheet-body' style={{ padding: 0 }}>
                      <div className='p-2 space-y-3'>
                        <Card className='!rounded-2xl shadow-sm border-0'>
                          <div className='flex items-center mb-4'>
                            <Avatar
                              size='small'
                              color='orange'
                              className='mr-2 shadow-md'
                            >
                              <IconSetting {...legacyChannelIconSize(16)} />
                            </Avatar>
                            <div>
                              <Text className='text-lg font-medium'>
                                {t('高级设置')}
                              </Text>
                              <div className='text-xs text-gray-600'>
                                {t('渠道的高级配置选项')}
                              </div>
                            </div>
                          </div>
                          {advancedSettingsContent}
                        </Card>
                      </div>
                    </div>
                  </div>
                )}
              </>
            );
          }}
        </Form>

        <ImagePreview
          src={modalImageUrl}
          visible={isModalOpenurl}
          onVisibleChange={(visible) => setIsModalOpenurl(visible)}
        />
      </SideSheet>
      <StatusCodeRiskGuardModal
        visible={statusCodeRiskConfirmVisible}
        detailItems={statusCodeRiskDetailItems}
        onCancel={() => resolveStatusCodeRiskConfirm(false)}
        onConfirm={() => resolveStatusCodeRiskConfirm(true)}
      />
      {/* 使用通用安全验证模态框 */}
      {canRevealChannelKey && props.visible && (
        <SecureVerificationModal
          visible={isModalVisible}
          verificationMethods={verificationMethods}
          verificationState={verificationState}
          onVerify={(overrides) => {
            if (!canRevealChannelKey || !props.visible) return;
            return executeVerification(overrides);
          }}
          onCancel={cancelKeyVerification}
          onCodeChange={setVerificationCode}
          onPasswordChange={setVerificationPassword}
          onMethodSwitch={switchVerificationMethod}
          title={verificationState.title}
          description={verificationState.description}
        />
      )}

      {/* 使用ChannelKeyDisplay组件显示密钥 */}
      <Modal
        title={
          <div className='flex items-center'>
            <div className='w-8 h-8 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center mr-3'>
              <svg
                className='w-4 h-4 text-green-600 dark:text-green-400'
                fill='currentColor'
                viewBox='0 0 20 20'
              >
                <path
                  fillRule='evenodd'
                  d='M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z'
                  clipRule='evenodd'
                />
              </svg>
            </div>
            {t('渠道密钥信息')}
          </div>
        }
        visible={
          canRevealChannelKey && props.visible && keyDisplayState.showModal
        }
        onCancel={resetKeyDisplayState}
        footer={
          <Button type='primary' onClick={resetKeyDisplayState}>
            {t('完成')}
          </Button>
        }
        width={700}
        style={{ maxWidth: '90vw' }}
      >
        <ChannelKeyDisplay
          keyData={
            canRevealChannelKey && props.visible ? keyDisplayState.keyData : ''
          }
          showSuccessIcon={true}
          successText={t('密钥获取成功')}
          showWarning={true}
          warningText={t(
            '请妥善保管密钥信息，不要泄露给他人。如有安全疑虑，请及时更换密钥。',
          )}
        />
      </Modal>

      <ParamOverrideEditorModal
        visible={paramOverrideEditorVisible}
        value={inputs.param_override || ''}
        onCancel={() => setParamOverrideEditorVisible(false)}
        onSave={(nextValue) => {
          handleInputChange('param_override', nextValue);
          setParamOverrideEditorVisible(false);
        }}
      />

      <ModelSelectModal
        visible={modelModalVisible}
        models={fetchedModels}
        selected={inputs.models}
        redirectModels={redirectModelList}
        redirectSourceModels={redirectModelKeyList}
        onConfirm={(selectedModels) => {
          handleInputChange('models', selectedModels);
          showSuccess(t('模型列表已更新'));
          setModelModalVisible(false);
        }}
        onCancel={() => setModelModalVisible(false)}
      />

      <SingleModelSelectModal
        visible={modelMappingValueModalVisible}
        models={modelMappingValueModalModels}
        selected={modelMappingValueSelected}
        onConfirm={(selectedModel) => {
          const modelName = String(selectedModel ?? '').trim();
          if (!modelName) {
            showError(t('请先选择模型！'));
            return;
          }

          const mappingKey = String(modelMappingValueKey ?? '').trim();
          if (!mappingKey) {
            setModelMappingValueModalVisible(false);
            return;
          }

          let parsed: JsonObject = {};
          const currentMapping = inputs.model_mapping;
          if (typeof currentMapping === 'string' && currentMapping.trim()) {
            try {
              const value = parseChannelJson(currentMapping);
              parsed = isJsonObject(value) ? value : {};
            } catch (_error) {
              parsed = {};
            }
          } else if (
            currentMapping &&
            typeof currentMapping === 'object' &&
            !Array.isArray(currentMapping)
          ) {
            parsed = currentMapping;
          }
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            parsed = {};
          }

          parsed[mappingKey] = modelName;
          const nextMapping = JSON.stringify(parsed, null, 2);
          handleInputChange('model_mapping', nextMapping);
          if (formApiRef.current) {
            formApiRef.current.setValue('model_mapping', nextMapping);
          }
          setModelMappingValueModalVisible(false);
        }}
        onCancel={() => setModelMappingValueModalVisible(false)}
      />

      <OllamaModelModal
        visible={ollamaModalVisible}
        onCancel={() => setOllamaModalVisible(false)}
        channelId={channelId}
        channelInfo={inputs}
        onModelsUpdate={(options = {}) => {
          // 当模型更新后，重新获取模型列表以更新表单
          void fetchUpstreamModelList('models', { silent: !!options.silent });
        }}
        onApplyModels={({ modelIds }) => {
          if (!Array.isArray(modelIds) || modelIds.length === 0) {
            return;
          }
          const existingModels = Array.isArray(inputs.models)
            ? inputs.models.map(String)
            : [];
          const incoming = modelIds.map(String);
          const nextModels = Array.from(
            new Set([...existingModels, ...incoming]),
          );

          handleInputChange('models', nextModels);
          if (formApiRef.current) {
            formApiRef.current.setValue('models', nextModels);
          }
          showSuccess(t('模型列表已追加更新'));
        }}
      />
    </>
  );
};

export default EditChannelModal;
