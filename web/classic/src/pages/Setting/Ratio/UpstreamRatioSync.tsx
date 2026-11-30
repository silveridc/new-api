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

import { IconSearch } from '@douyinfe/semi-icons';
import {
  IllustrationNoResult,
  IllustrationNoResultDark,
} from '@douyinfe/semi-illustrations';
import {
  Button,
  Checkbox,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Spin,
  Table,
  Tag,
  Tooltip,
} from '@douyinfe/semi-ui';
import type { ColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import { isObject } from '../../../services/dto';
import type { TFunction } from 'i18next';
import { AlertTriangle, CheckSquare, RefreshCcw } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ChannelSelectorModal from '../../../components/settings/ChannelSelectorModal';
import type { ChannelSelectorModalRef } from '../../../components/settings/ChannelSelectorModal';
import { DEFAULT_ENDPOINT } from '../../../constants';
import {
  API,
  showError,
  showInfo,
  showSuccess,
  showWarning,
  stringToColor,
} from '../../../helpers';
import { useIsMobile } from '../../../hooks/common/useIsMobile';
import type {
  SettingsMutationResponse,
  SettingsPageProps,
} from '../../../types/settings-pages';
import type {
  RatioDifference,
  RatioDifferences,
  RatioResolutions,
  RatioSyncChannel,
  RatioSyncChannelOption,
  RatioSyncConflict,
  RatioSyncMaps,
  RatioSyncResult,
  RatioSyncRow,
  RatioSyncValue,
} from '../../../types/settings-pricing';

const OFFICIAL_RATIO_PRESET_ID = -100;
const OFFICIAL_RATIO_PRESET_NAME = '官方倍率预设';
const OFFICIAL_RATIO_PRESET_BASE_URL = 'https://basellm.github.io';
const OFFICIAL_RATIO_PRESET_ENDPOINT =
  '/llm-metadata/api/newapi/ratio_config-v1-base.json';
const MODELS_DEV_PRESET_ID = -101;
const MODELS_DEV_PRESET_NAME = 'models.dev 价格预设';
const MODELS_DEV_PRESET_BASE_URL = 'https://models.dev';
const MODELS_DEV_PRESET_ENDPOINT = 'https://models.dev/api.json';

function parseSyncPrices(
  raw: string | number | boolean | undefined,
): Record<string, RatioSyncValue> {
  const parsed: unknown = JSON.parse(String(raw || '{}'));
  if (!isObject(parsed)) return {};
  const prices: Record<string, RatioSyncValue> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (
      value === null ||
      typeof value === 'number' ||
      typeof value === 'string'
    )
      prices[key] = value;
  }
  return prices;
}

function ConflictConfirmModal({
  t,
  visible,
  items,
  loading,
  onOk,
  onCancel,
}: {
  t: TFunction;
  visible: boolean;
  items: RatioSyncConflict[];
  loading: boolean;
  onOk: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const isMobile = useIsMobile();
  const columns: ColumnProps<RatioSyncConflict>[] = [
    { title: t('渠道'), dataIndex: 'channel' },
    { title: t('模型'), dataIndex: 'model' },
    {
      title: t('当前计费'),
      dataIndex: 'current',
      render: (text: string) => (
        <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
      ),
    },
    {
      title: t('修改为'),
      dataIndex: 'newVal',
      render: (text) => <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>,
    },
  ];

  return (
    <Modal
      title={t('确认冲突项修改')}
      visible={visible}
      confirmLoading={loading}
      cancelButtonProps={{ disabled: loading }}
      maskClosable={!loading}
      onCancel={loading ? undefined : onCancel}
      onOk={onOk}
      size={isMobile ? 'full-width' : 'large'}
    >
      <Table
        columns={columns}
        dataSource={items}
        pagination={false}
        size='small'
      />
    </Modal>
  );
}

export default function UpstreamRatioSync(props: SettingsPageProps) {
  const { t } = useTranslation();
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // 渠道选择相关
  const [allChannels, setAllChannels] = useState<RatioSyncChannelOption[]>([]);
  const [selectedChannelIds, setSelectedChannelIds] = useState<number[]>([]);

  // 渠道端点配置
  const [channelEndpoints, setChannelEndpoints] = useState<
    Record<number, string>
  >({}); // { channelId: endpoint }

  // 差异数据和测试结果
  const [differences, setDifferences] = useState<RatioDifferences>({});
  const [resolutions, setResolutions] = useState<RatioResolutions>({});

  // 是否已经执行过同步
  const [hasSynced, setHasSynced] = useState(false);

  // 分页相关状态
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 搜索相关状态
  const [searchKeyword, setSearchKeyword] = useState('');

  // 倍率类型过滤
  const [ratioTypeFilter, setRatioTypeFilter] = useState('');

  // 冲突确认弹窗相关
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [conflictItems, setConflictItems] = useState<RatioSyncConflict[]>([]); // {channel, model, current, newVal, ratioType}

  const channelSelectorRef = React.useRef<ChannelSelectorModalRef | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [ratioTypeFilter, searchKeyword]);

  const fetchAllChannels = async () => {
    setLoading(true);
    try {
      const res = await API.get<{
        success: boolean;
        data: RatioSyncChannel[];
        message?: string;
      }>('/api/ratio_sync/channels');

      if (res.data.success) {
        const channels = res.data.data || [];

        const transferData = channels.map((channel) => ({
          key: channel.id,
          label: channel.name,
          value: channel.id,
          disabled: false,
          _originalData: channel,
        }));

        setAllChannels(transferData);

        // 合并已有 endpoints，避免每次打开弹窗都重置
        setChannelEndpoints((prev) => {
          const merged = { ...prev };
          transferData.forEach((channel) => {
            const id = channel.key;
            const base = channel._originalData?.base_url || '';
            const name = channel.label || '';
            const channelType = channel._originalData?.type;
            const isOfficialRatioPreset =
              id === OFFICIAL_RATIO_PRESET_ID ||
              base === OFFICIAL_RATIO_PRESET_BASE_URL ||
              name === OFFICIAL_RATIO_PRESET_NAME;
            const isModelsDevPreset =
              id === MODELS_DEV_PRESET_ID ||
              base === MODELS_DEV_PRESET_BASE_URL ||
              name === MODELS_DEV_PRESET_NAME;
            const isOpenRouter = channelType === 20;
            if (!merged[id]) {
              if (isModelsDevPreset) {
                merged[id] = MODELS_DEV_PRESET_ENDPOINT;
              } else if (isOfficialRatioPreset) {
                merged[id] = OFFICIAL_RATIO_PRESET_ENDPOINT;
              } else if (isOpenRouter) {
                merged[id] = 'openrouter';
              } else {
                merged[id] = DEFAULT_ENDPOINT;
              }
            }
          });
          return merged;
        });
      } else {
        showError(res.data.message);
      }
    } catch (error) {
      showError(
        t('获取渠道失败：') +
          (error instanceof Error ? error.message : String(error)),
      );
    } finally {
      setLoading(false);
    }
  };

  const confirmChannelSelection = () => {
    const selected = allChannels
      .filter((ch) => selectedChannelIds.includes(ch.value))
      .map((ch) => ch._originalData);

    if (selected.length === 0) {
      showWarning(t('请至少选择一个渠道'));
      return;
    }

    setModalVisible(false);
    void fetchRatiosFromChannels(selected);
  };

  const fetchRatiosFromChannels = async (channelList: RatioSyncChannel[]) => {
    setSyncLoading(true);

    const upstreams = channelList.map((ch) => ({
      id: ch.id,
      name: ch.name,
      base_url: ch.base_url,
      endpoint: channelEndpoints[ch.id] || DEFAULT_ENDPOINT,
    }));

    const payload = {
      upstreams: upstreams,
      timeout: 10,
    };

    try {
      const res = await API.post<{
        success: boolean;
        message?: string;
        data: RatioSyncResult;
      }>('/api/ratio_sync/fetch', payload);

      if (!res.data.success) {
        showError(res.data.message || t('后端请求失败'));
        setSyncLoading(false);
        return;
      }

      const { differences = {}, test_results = [] } = res.data.data;

      const errorResults = test_results.filter((r) => r.status === 'error');
      if (errorResults.length > 0) {
        showWarning(
          t('部分渠道测试失败：') +
            errorResults.map((r) => `${r.name}: ${r.error}`).join(', '),
        );
      }

      setDifferences(differences);
      setResolutions({});
      setHasSynced(true);

      if (Object.keys(differences).length === 0) {
        showSuccess(t('未找到差异化价格，无需同步'));
      }
    } catch (e) {
      showError(
        t('请求后端接口失败：') + (e instanceof Error ? e.message : String(e)),
      );
    } finally {
      setSyncLoading(false);
    }
  };

  const ratioSyncFields = [
    'model_ratio',
    'completion_ratio',
    'cache_ratio',
    'create_cache_ratio',
    'image_ratio',
    'audio_ratio',
    'audio_completion_ratio',
  ];

  const numericSyncFields = new Set([...ratioSyncFields, 'model_price']);
  const syncFieldOrder = [
    ...ratioSyncFields,
    'model_price',
    'billing_mode',
    'billing_expr',
  ];

  function getSyncFieldLabel(ratioType: string) {
    const typeMap: Record<string, string> = {
      model_ratio: t('模型倍率'),
      completion_ratio: t('补全倍率'),
      cache_ratio: t('缓存倍率'),
      create_cache_ratio: t('缓存创建倍率'),
      image_ratio: t('图片倍率'),
      audio_ratio: t('音频倍率'),
      audio_completion_ratio: t('音频补全倍率'),
      model_price: t('固定价格'),
      billing_mode: t('计费模式'),
      billing_expr: t('表达式计费'),
    };
    return typeMap[ratioType] || ratioType;
  }

  function getOrderedRatioTypes(ratioTypes: Record<string, RatioDifference>) {
    const keys = Object.keys(ratioTypes || {});
    const ordered = [
      ...syncFieldOrder.filter((field) => keys.includes(field)),
      ...keys.filter((field) => !syncFieldOrder.includes(field)),
    ];
    return ratioTypeFilter
      ? ordered.filter((field) => field === ratioTypeFilter)
      : ordered;
  }

  function deleteResolutionField(
    newRes: RatioResolutions,
    model: string,
    ratioType: string,
  ) {
    if (!newRes[model]) return;
    delete newRes[model][ratioType];
    if (ratioType === 'billing_expr') {
      delete newRes[model].billing_mode;
    }
    if (ratioType === 'billing_mode') {
      delete newRes[model].billing_expr;
    }
    if (Object.keys(newRes[model]).length === 0) {
      delete newRes[model];
    }
  }

  function getBillingCategory(ratioType: string) {
    if (ratioType === 'model_price') return 'price';
    if (ratioType === 'billing_mode' || ratioType === 'billing_expr') {
      return 'tiered';
    }
    return 'ratio';
  }

  function optionKeyBySyncField(ratioType: string) {
    const explicit: Record<string, string> = {
      billing_mode: 'billing_setting.billing_mode',
      billing_expr: 'billing_setting.billing_expr',
    };
    if (explicit[ratioType]) return explicit[ratioType];
    return ratioType
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join('');
  }

  function getUpstreamValue(
    model: string,
    ratioType: string,
    sourceName: string | undefined,
  ) {
    return differences[model]?.[ratioType]?.upstreams?.[sourceName || ''];
  }

  function isSelectableUpstreamValue(value: RatioSyncValue) {
    return value !== null && value !== undefined && value !== 'same';
  }

  function getPreferredSyncField(
    model: string,
    ratioType: string,
    sourceName: string | undefined,
  ) {
    const exprValue = getUpstreamValue(model, 'billing_expr', sourceName);
    if (ratioType !== 'billing_expr' && isSelectableUpstreamValue(exprValue)) {
      return 'billing_expr';
    }
    return ratioType;
  }

  function shouldShowSyncField(
    model: string,
    ratioType: string,
    sourceName: string | undefined,
  ) {
    if (!sourceName) return true;
    return getPreferredSyncField(model, ratioType, sourceName) === ratioType;
  }

  const selectValue = useCallback(
    (
      model: string,
      ratioType: string,
      value: RatioSyncValue,
      sourceName?: string,
    ) => {
      const preferredRatioType = sourceName
        ? getPreferredSyncField(model, ratioType, sourceName)
        : ratioType;
      const preferredValue =
        preferredRatioType === ratioType
          ? value
          : getUpstreamValue(model, preferredRatioType, sourceName);
      ratioType = preferredRatioType;
      value = preferredValue;

      const category = getBillingCategory(ratioType);

      setResolutions((prev) => {
        const newModelRes = { ...(prev[model] || {}) };

        Object.keys(newModelRes).forEach((rt) => {
          if (
            category !== 'tiered' &&
            getBillingCategory(rt) !== 'tiered' &&
            getBillingCategory(rt) !== category
          ) {
            delete newModelRes[rt];
          }
        });

        newModelRes[ratioType] = value;

        if (category === 'tiered' && sourceName) {
          const modeValue =
            differences[model]?.billing_mode?.upstreams?.[sourceName];
          const exprValue =
            differences[model]?.billing_expr?.upstreams?.[sourceName];
          if (
            modeValue !== undefined &&
            modeValue !== null &&
            modeValue !== 'same'
          ) {
            newModelRes.billing_mode = modeValue;
          } else if (ratioType === 'billing_expr') {
            newModelRes.billing_mode = 'tiered_expr';
          }
          if (
            exprValue !== undefined &&
            exprValue !== null &&
            exprValue !== 'same'
          ) {
            newModelRes.billing_expr = exprValue;
          }
        }

        return {
          ...prev,
          [model]: newModelRes,
        };
      });
    },
    [setResolutions, differences],
  );

  const applySync = async () => {
    const currentRatios: RatioSyncMaps = {
      ModelRatio: parseSyncPrices(props.options.ModelRatio || '{}'),
      CompletionRatio: parseSyncPrices(props.options.CompletionRatio || '{}'),
      CacheRatio: parseSyncPrices(props.options.CacheRatio || '{}'),
      CreateCacheRatio: parseSyncPrices(props.options.CreateCacheRatio || '{}'),
      ImageRatio: parseSyncPrices(props.options.ImageRatio || '{}'),
      AudioRatio: parseSyncPrices(props.options.AudioRatio || '{}'),
      AudioCompletionRatio: parseSyncPrices(
        props.options.AudioCompletionRatio || '{}',
      ),
      ModelPrice: parseSyncPrices(props.options.ModelPrice || '{}'),
      'billing_setting.billing_mode': parseSyncPrices(
        props.options['billing_setting.billing_mode'] || '{}',
      ),
      'billing_setting.billing_expr': parseSyncPrices(
        props.options['billing_setting.billing_expr'] || '{}',
      ),
    };

    const conflicts: RatioSyncConflict[] = [];

    const getLocalBillingCategory = (model: string) => {
      if (currentRatios.ModelPrice[model] !== undefined) return 'price';
      if (
        currentRatios.ModelRatio[model] !== undefined ||
        currentRatios.CompletionRatio[model] !== undefined ||
        currentRatios.CacheRatio[model] !== undefined ||
        currentRatios.CreateCacheRatio[model] !== undefined ||
        currentRatios.ImageRatio[model] !== undefined ||
        currentRatios.AudioRatio[model] !== undefined ||
        currentRatios.AudioCompletionRatio[model] !== undefined
      )
        return 'ratio';
      return null;
    };

    const findSourceChannel = (
      model: string,
      ratioType: string,
      value: RatioSyncValue,
    ) => {
      if (differences[model] && differences[model][ratioType]) {
        const upMap = differences[model][ratioType].upstreams || {};
        const entry = Object.entries(upMap).find(([_, v]) => v === value);
        if (entry) return entry[0];
      }
      return t('未知');
    };

    Object.entries(resolutions).forEach(([model, ratios]) => {
      const localCat = getLocalBillingCategory(model);
      const newCat =
        'model_price' in ratios
          ? 'price'
          : ratioSyncFields.some((rt) => rt in ratios)
            ? 'ratio'
            : 'tiered';

      if (localCat && newCat !== 'tiered' && localCat !== newCat) {
        const currentDesc =
          localCat === 'price'
            ? `${t('固定价格')} : ${currentRatios.ModelPrice[model]}`
            : `${t('模型倍率')} : ${currentRatios.ModelRatio[model] ?? '-'}\n${t('补全倍率')} : ${currentRatios.CompletionRatio[model] ?? '-'}`;

        let newDesc = '';
        if (newCat === 'price') {
          newDesc = `${t('固定价格')} : ${ratios['model_price']}`;
        } else {
          const newModelRatio = ratios['model_ratio'] ?? '-';
          const newCompRatio = ratios['completion_ratio'] ?? '-';
          newDesc = `${t('模型倍率')} : ${newModelRatio}\n${t('补全倍率')} : ${newCompRatio}`;
        }

        const channels = Object.entries(ratios)
          .map(([rt, val]) => findSourceChannel(model, rt, val))
          .filter((v, idx, arr) => arr.indexOf(v) === idx)
          .join(', ');

        conflicts.push({
          channel: channels,
          model,
          current: currentDesc,
          newVal: newDesc,
        });
      }
    });

    if (conflicts.length > 0) {
      setConflictItems(conflicts);
      setConfirmVisible(true);
      return;
    }

    await performSync(currentRatios);
  };

  const performSync = useCallback(
    async (currentRatios: RatioSyncMaps) => {
      const finalRatios: RatioSyncMaps = {
        ModelRatio: { ...currentRatios.ModelRatio },
        CompletionRatio: { ...currentRatios.CompletionRatio },
        CacheRatio: { ...currentRatios.CacheRatio },
        CreateCacheRatio: { ...currentRatios.CreateCacheRatio },
        ImageRatio: { ...currentRatios.ImageRatio },
        AudioRatio: { ...currentRatios.AudioRatio },
        AudioCompletionRatio: { ...currentRatios.AudioCompletionRatio },
        ModelPrice: { ...currentRatios.ModelPrice },
        'billing_setting.billing_mode': {
          ...currentRatios['billing_setting.billing_mode'],
        },
        'billing_setting.billing_expr': {
          ...currentRatios['billing_setting.billing_expr'],
        },
      };

      Object.entries(resolutions).forEach(([model, ratios]) => {
        const selectedTypes = Object.keys(ratios);
        const hasPrice = selectedTypes.includes('model_price');
        const hasRatio = selectedTypes.some((rt) =>
          ratioSyncFields.includes(rt),
        );

        if (hasPrice) {
          delete finalRatios.ModelRatio[model];
          delete finalRatios.CompletionRatio[model];
          delete finalRatios.CacheRatio[model];
          delete finalRatios.CreateCacheRatio[model];
          delete finalRatios.ImageRatio[model];
          delete finalRatios.AudioRatio[model];
          delete finalRatios.AudioCompletionRatio[model];
        }
        if (hasRatio) {
          delete finalRatios.ModelPrice[model];
        }

        Object.entries(ratios).forEach(([ratioType, value]) => {
          const optionKey = optionKeyBySyncField(ratioType);
          finalRatios[optionKey][model] = numericSyncFields.has(ratioType)
            ? parseFloat(String(value))
            : value;
        });
      });

      setLoading(true);
      showInfo(t('正在同步价格，请稍候'));
      let success = false;
      try {
        const updates = Object.entries(finalRatios).map(([key, value]) =>
          API.put<SettingsMutationResponse>('/api/option/', {
            key,
            value: JSON.stringify(value, null, 2),
          }),
        );

        const results = await Promise.all(updates);

        if (results.every((res) => res.data.success)) {
          showSuccess(t('同步成功'));
          void props.refresh?.();

          setDifferences((prevDifferences) => {
            const newDifferences = { ...prevDifferences };

            Object.entries(resolutions).forEach(([model, ratios]) => {
              Object.keys(ratios).forEach((ratioType) => {
                if (newDifferences[model] && newDifferences[model][ratioType]) {
                  delete newDifferences[model][ratioType];

                  if (Object.keys(newDifferences[model]).length === 0) {
                    delete newDifferences[model];
                  }
                }
              });
            });

            return newDifferences;
          });

          setResolutions({});
          success = true;
        } else {
          showError(t('部分保存失败'));
        }
      } catch (_error) {
        showError(t('保存失败'));
      } finally {
        setLoading(false);
      }
      return success;
    },
    [resolutions, props.options, props.refresh],
  );

  const getCurrentPageData = (dataSource: RatioSyncRow[]) => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return dataSource.slice(startIndex, endIndex);
  };

  const renderHeader = () => (
    <div className='flex flex-col w-full'>
      <div className='flex flex-col md:flex-row justify-between items-center gap-4 w-full'>
        <div className='flex flex-col md:flex-row gap-2 w-full md:w-auto order-2 md:order-1'>
          <Button
            icon={<RefreshCcw size={14} />}
            className='w-full md:w-auto mt-2'
            disabled={loading || syncLoading || confirmLoading}
            onClick={() => {
              setModalVisible(true);
              if (allChannels.length === 0) {
                void fetchAllChannels();
              }
            }}
          >
            {t('选择同步渠道')}
          </Button>

          {(() => {
            const hasSelections = Object.keys(resolutions).length > 0;

            return (
              <Button
                icon={<CheckSquare size={14} />}
                type='secondary'
                onClick={() => {
                  void applySync();
                }}
                loading={loading || confirmLoading}
                disabled={
                  !hasSelections || loading || syncLoading || confirmLoading
                }
                className='w-full md:w-auto mt-2'
              >
                {t('应用同步')}
              </Button>
            );
          })()}

          <div className='flex flex-col sm:flex-row gap-2 w-full md:w-auto mt-2'>
            <Input
              prefix={<IconSearch size='small' />}
              placeholder={t('搜索模型名称')}
              value={searchKeyword}
              onChange={setSearchKeyword}
              className='w-full sm:w-64'
              disabled={loading || syncLoading || confirmLoading}
              showClear
            />

            <Select
              placeholder={t('按价格字段筛选')}
              value={ratioTypeFilter}
              onChange={(value: unknown) =>
                setRatioTypeFilter(
                  typeof value === 'string' || typeof value === 'number'
                    ? String(value)
                    : '',
                )
              }
              className='w-full sm:w-48'
              disabled={loading || syncLoading || confirmLoading}
              showClear
              onClear={() => setRatioTypeFilter('')}
            >
              <Select.Option value='model_ratio'>{t('模型倍率')}</Select.Option>
              <Select.Option value='completion_ratio'>
                {t('补全倍率')}
              </Select.Option>
              <Select.Option value='cache_ratio'>{t('缓存倍率')}</Select.Option>
              <Select.Option value='create_cache_ratio'>
                {t('缓存创建倍率')}
              </Select.Option>
              <Select.Option value='image_ratio'>{t('图片倍率')}</Select.Option>
              <Select.Option value='audio_ratio'>{t('音频倍率')}</Select.Option>
              <Select.Option value='audio_completion_ratio'>
                {t('音频补全倍率')}
              </Select.Option>
              <Select.Option value='model_price'>{t('固定价格')}</Select.Option>
              <Select.Option value='billing_expr'>
                {t('表达式计费')}
              </Select.Option>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );

  const renderDifferenceTable = () => {
    const dataSource = (() => {
      return Object.entries(differences).map(([model, ratioTypes]) => {
        const hasPrice = 'model_price' in ratioTypes;
        const hasOtherRatio = ratioSyncFields.some((rt) => rt in ratioTypes);

        return {
          key: model,
          model,
          ratioTypes,
          billingConflict: hasPrice && hasOtherRatio,
        };
      });
    })();

    const filteredDataSource = (() => {
      if (!searchKeyword.trim() && !ratioTypeFilter) {
        return dataSource;
      }

      return dataSource.filter((item) => {
        const matchesKeyword =
          !searchKeyword.trim() ||
          item.model.toLowerCase().includes(searchKeyword.toLowerCase().trim());

        const matchesRatioType =
          !ratioTypeFilter || ratioTypeFilter in item.ratioTypes;

        return matchesKeyword && matchesRatioType;
      });
    })();

    const upstreamNames = (() => {
      const set = new Set<string>();
      filteredDataSource.forEach((row) => {
        getOrderedRatioTypes(row.ratioTypes).forEach((ratioType) => {
          Object.keys(row.ratioTypes[ratioType]?.upstreams || {}).forEach(
            (name) => set.add(name),
          );
        });
      });
      return Array.from(set);
    })();

    const renderValueTag = (
      value: RatioSyncValue,
      color: React.ComponentProps<typeof Tag>['color'] = 'grey',
    ) => {
      if (value === null || value === undefined) {
        return (
          <Tag color='grey' shape='circle'>
            {t('未设置')}
          </Tag>
        );
      }

      const text = String(value);
      return (
        <Tooltip content={text}>
          <Tag color={color} shape='circle'>
            <span className='inline-block max-w-[360px] truncate align-bottom'>
              {text}
            </span>
          </Tag>
        </Tooltip>
      );
    };

    const renderCurrentFields = (record: RatioSyncRow) => {
      const fields = getOrderedRatioTypes(record.ratioTypes);
      return (
        <div className='flex min-w-[260px] flex-col gap-2'>
          {fields.map((ratioType) => (
            <div
              key={ratioType}
              className='flex min-w-0 flex-wrap items-center gap-2'
            >
              <Tag color={stringToColor(ratioType)} shape='circle'>
                {getSyncFieldLabel(ratioType)}
              </Tag>
              {renderValueTag(record.ratioTypes[ratioType]?.current, 'blue')}
            </div>
          ))}
        </div>
      );
    };

    const renderUpstreamField = (
      record: RatioSyncRow,
      ratioType: string,
      upName: string,
    ) => {
      const diff = record.ratioTypes[ratioType] || {};
      const upstreamVal = diff.upstreams?.[upName];
      const isConfident = diff.confidence?.[upName] !== false;
      const isPreferredField =
        getPreferredSyncField(record.model, ratioType, upName) === ratioType;

      if (upstreamVal === null || upstreamVal === undefined) {
        return renderValueTag(undefined);
      }

      if (upstreamVal === 'same') {
        return (
          <Tag color='blue' shape='circle'>
            {t('与本地相同')}
          </Tag>
        );
      }

      const text = String(upstreamVal);
      const isSelected =
        isPreferredField &&
        resolutions[record.model]?.[ratioType] === upstreamVal;
      const valueNode = isPreferredField ? (
        <Checkbox
          checked={isSelected}
          disabled={loading || syncLoading || confirmLoading}
          onChange={(e) => {
            const isChecked = e.target.checked;
            if (isChecked) {
              selectValue(record.model, ratioType, upstreamVal, upName);
            } else {
              setResolutions((prev) => {
                const newRes = { ...prev };
                deleteResolutionField(newRes, record.model, ratioType);
                return newRes;
              });
            }
          }}
        >
          <Tooltip content={text}>
            <span className='inline-block max-w-[360px] truncate align-bottom'>
              {text}
            </span>
          </Tooltip>
        </Checkbox>
      ) : (
        <Tooltip content={text}>
          <Tag color='grey' shape='circle' type='light'>
            <span className='inline-block max-w-[360px] truncate align-bottom'>
              {text}
            </span>
          </Tag>
        </Tooltip>
      );

      return (
        <div className='flex min-w-0 items-center gap-2'>
          {valueNode}
          {!isConfident && (
            <Tooltip
              position='left'
              content={t('该数据可能不可信，请谨慎使用')}
            >
              <AlertTriangle size={16} className='shrink-0 text-yellow-500' />
            </Tooltip>
          )}
        </div>
      );
    };

    const renderUpstreamFields = (record: RatioSyncRow, upName: string) => {
      const fields = getOrderedRatioTypes(record.ratioTypes).filter(
        (ratioType) => shouldShowSyncField(record.model, ratioType, upName),
      );
      return (
        <div className='flex min-w-[280px] flex-col gap-2'>
          {fields.map((ratioType) => (
            <div key={ratioType} className='flex min-w-0 items-start gap-2'>
              <Tag
                color={stringToColor(ratioType)}
                shape='circle'
                className='shrink-0'
              >
                {getSyncFieldLabel(ratioType)}
              </Tag>
              <div className='min-w-0 flex-1'>
                {renderUpstreamField(record, ratioType, upName)}
              </div>
            </div>
          ))}
        </div>
      );
    };

    if (filteredDataSource.length === 0) {
      if (syncLoading) {
        return (
          <div className='flex min-h-[260px] flex-col items-center justify-center gap-3'>
            <Spin size='large' />
            <div className='text-sm text-gray-500'>
              {t('正在同步上游价格，请稍候')}
            </div>
          </div>
        );
      }

      return (
        <Empty
          image={<IllustrationNoResult style={{ width: 150, height: 150 }} />}
          darkModeImage={
            <IllustrationNoResultDark style={{ width: 150, height: 150 }} />
          }
          description={
            searchKeyword.trim()
              ? t('未找到匹配的模型')
              : Object.keys(differences).length === 0
                ? hasSynced
                  ? t('暂无差异化价格显示')
                  : t('请先选择同步渠道')
                : t('请先选择同步渠道')
          }
          style={{ padding: 30 }}
        />
      );
    }

    const columns: ColumnProps<RatioSyncRow>[] = [
      {
        title: t('模型'),
        dataIndex: 'model',
        fixed: 'left',
        render: (text: string, record) => (
          <div className='flex min-w-[180px] items-center gap-2'>
            <span className='font-medium'>{text}</span>
            {record.billingConflict && (
              <Tooltip
                position='top'
                content={t('该模型存在固定价格与倍率计费方式冲突，请确认选择')}
              >
                <AlertTriangle size={14} className='shrink-0 text-yellow-500' />
              </Tooltip>
            )}
          </div>
        ),
      },
      {
        title: t('当前价格'),
        dataIndex: 'current',
        render: (_: unknown, record: RatioSyncRow) =>
          renderCurrentFields(record),
      },
      ...upstreamNames.map((upName) => {
        const channelStats = (() => {
          let selectableCount = 0;
          let selectedCount = 0;

          filteredDataSource.forEach((row) => {
            getOrderedRatioTypes(row.ratioTypes).forEach((ratioType) => {
              const upstreamVal =
                row.ratioTypes[ratioType]?.upstreams?.[upName];
              if (
                getPreferredSyncField(row.model, ratioType, upName) ===
                  ratioType &&
                isSelectableUpstreamValue(upstreamVal)
              ) {
                selectableCount++;
                if (resolutions[row.model]?.[ratioType] === upstreamVal) {
                  selectedCount++;
                }
              }
            });
          });

          return {
            selectableCount,
            selectedCount,
            allSelected:
              selectableCount > 0 && selectedCount === selectableCount,
            partiallySelected:
              selectedCount > 0 && selectedCount < selectableCount,
            hasSelectableItems: selectableCount > 0,
          };
        })();

        const handleBulkSelect = (checked: boolean | undefined) => {
          if (checked) {
            filteredDataSource.forEach((row) => {
              getOrderedRatioTypes(row.ratioTypes).forEach((ratioType) => {
                const upstreamVal =
                  row.ratioTypes[ratioType]?.upstreams?.[upName];
                if (
                  getPreferredSyncField(row.model, ratioType, upName) ===
                    ratioType &&
                  isSelectableUpstreamValue(upstreamVal)
                ) {
                  selectValue(row.model, ratioType, upstreamVal, upName);
                }
              });
            });
          } else {
            setResolutions((prev) => {
              const newRes = { ...prev };
              filteredDataSource.forEach((row) => {
                getOrderedRatioTypes(row.ratioTypes).forEach((ratioType) => {
                  if (
                    row.ratioTypes[ratioType]?.upstreams?.[upName] !== undefined
                  ) {
                    deleteResolutionField(newRes, row.model, ratioType);
                  }
                });
              });
              return newRes;
            });
          }
        };

        return {
          title: channelStats.hasSelectableItems ? (
            <Checkbox
              checked={channelStats.allSelected}
              indeterminate={channelStats.partiallySelected}
              disabled={loading || syncLoading || confirmLoading}
              onChange={(e) => handleBulkSelect(e.target.checked)}
            >
              {upName}
            </Checkbox>
          ) : (
            <span>{upName}</span>
          ),
          dataIndex: upName,
          render: (_: unknown, record: RatioSyncRow) =>
            renderUpstreamFields(record, upName),
        };
      }),
    ];

    return (
      <Table
        columns={columns}
        dataSource={getCurrentPageData(filteredDataSource)}
        pagination={{
          currentPage: currentPage,
          pageSize: pageSize,
          total: filteredDataSource.length,
          showSizeChanger: true,
          showQuickJumper: true,
          // Legacy pageSizeOptions was ignored; preserve Semi's runtime defaults.
          onChange: (page, size) => {
            setCurrentPage(page);
            setPageSize(size);
          },
          onPageSizeChange: (size: number) => {
            setCurrentPage(1);
            setPageSize(size);
          },
        }}
        scroll={{ x: 'max-content' }}
        size='middle'
        loading={loading || syncLoading}
      />
    );
  };

  const updateChannelEndpoint = useCallback(
    (channelId: number, endpoint: string) => {
      setChannelEndpoints((prev) => ({ ...prev, [channelId]: endpoint }));
    },
    [],
  );

  const handleModalClose = () => {
    setModalVisible(false);
    if (channelSelectorRef.current) {
      channelSelectorRef.current.resetPagination();
    }
  };

  return (
    <>
      <Form.Section text={renderHeader()}>
        {renderDifferenceTable()}
      </Form.Section>

      <ChannelSelectorModal
        ref={channelSelectorRef}
        t={t}
        visible={modalVisible}
        onCancel={handleModalClose}
        onOk={confirmChannelSelection}
        allChannels={allChannels}
        selectedChannelIds={selectedChannelIds}
        setSelectedChannelIds={setSelectedChannelIds}
        channelEndpoints={channelEndpoints}
        updateChannelEndpoint={updateChannelEndpoint}
      />

      <ConflictConfirmModal
        t={t}
        visible={confirmVisible}
        items={conflictItems}
        loading={confirmLoading}
        onOk={async () => {
          setConfirmLoading(true);
          const curRatios: RatioSyncMaps = {
            ModelRatio: parseSyncPrices(props.options.ModelRatio || '{}'),
            CompletionRatio: parseSyncPrices(
              props.options.CompletionRatio || '{}',
            ),
            CacheRatio: parseSyncPrices(props.options.CacheRatio || '{}'),
            CreateCacheRatio: parseSyncPrices(
              props.options.CreateCacheRatio || '{}',
            ),
            ImageRatio: parseSyncPrices(props.options.ImageRatio || '{}'),
            AudioRatio: parseSyncPrices(props.options.AudioRatio || '{}'),
            AudioCompletionRatio: parseSyncPrices(
              props.options.AudioCompletionRatio || '{}',
            ),
            ModelPrice: parseSyncPrices(props.options.ModelPrice || '{}'),
            'billing_setting.billing_mode': parseSyncPrices(
              props.options['billing_setting.billing_mode'] || '{}',
            ),
            'billing_setting.billing_expr': parseSyncPrices(
              props.options['billing_setting.billing_expr'] || '{}',
            ),
          };
          try {
            const success = await performSync(curRatios);
            if (success) {
              setConfirmVisible(false);
            }
          } finally {
            setConfirmLoading(false);
          }
        }}
        onCancel={() => setConfirmVisible(false)}
      />
    </>
  );
}
