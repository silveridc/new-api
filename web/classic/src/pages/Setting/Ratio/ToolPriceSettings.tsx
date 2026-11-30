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

import type { ColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import { isObject } from '../../../services/dto';
import type {
  SettingsMutationResponse,
  SettingsPageProps,
} from '../../../types/settings-pages';
interface ToolPriceRow {
  id: number;
  key: string;
  price: string | number;
}

import { IconCopy, IconDelete, IconPlus } from '@douyinfe/semi-icons';
import {
  Banner,
  Button,
  Input,
  InputNumber,
  Radio,
  RadioGroup,
  Table,
  TextArea,
  Typography,
} from '@douyinfe/semi-ui';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { API, copy, showError, showSuccess } from '../../../helpers';

const { Text } = Typography;

const OPTION_KEY = 'tool_price_setting.prices';

const DEFAULT_PRICES = {
  web_search: 10.0,
  web_search_preview: 10.0,
  'web_search_preview:gpt-4o*': 25.0,
  'web_search_preview:gpt-4.1*': 25.0,
  'web_search_preview:gpt-4o-mini*': 25.0,
  'web_search_preview:gpt-4.1-mini*': 25.0,
  file_search: 2.5,
  google_search: 14.0,
};

function rowsToObject(rows: ToolPriceRow[]) {
  const prices: Record<string, number> = {};
  for (const row of rows) {
    const k = row.key.trim();
    if (!k) continue;
    prices[k] = Number(row.price) || 0;
  }
  return prices;
}

function objectToRows(prices: Record<string, unknown>): ToolPriceRow[] {
  return Object.entries(prices).map(([key, price], i) => ({
    id: i,
    key,
    price:
      typeof price === 'number' || typeof price === 'string'
        ? price
        : Number(price),
  }));
}

export default function ToolPriceSettings({ options }: SettingsPageProps) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<ToolPriceRow[]>([]);
  const [mode, setMode] = useState('visual');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let prices: Record<string, unknown> = {};
    try {
      const raw = options?.[OPTION_KEY];
      if (raw) {
        const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
        prices = isObject(parsed) ? parsed : {};
      }
    } catch {
      prices = {};
    }

    if (!prices || Object.keys(prices).length === 0) {
      prices = { ...DEFAULT_PRICES };
    }

    setRows(objectToRows(prices));
    setJsonText(JSON.stringify(prices, null, 2));
  }, [options]);

  const syncToJson = (nextRows: ToolPriceRow[]) => {
    setRows(nextRows);
    setJsonText(JSON.stringify(rowsToObject(nextRows), null, 2));
    setJsonError('');
  };

  const syncToVisual = (text: string) => {
    setJsonText(text);
    try {
      const parsed: unknown = JSON.parse(text);
      if (!isObject(parsed)) {
        setJsonError(t('JSON 必须是对象'));
        return;
      }
      setRows(objectToRows(parsed));
      setJsonError('');
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : String(e));
    }
  };

  const updateRow = <Key extends keyof ToolPriceRow>(
    id: number,
    field: Key,
    value: ToolPriceRow[Key],
  ) => {
    syncToJson(rows.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const addRow = () => {
    syncToJson([...rows, { id: Date.now(), key: '', price: 0 }]);
  };

  const removeRow = (id: number) => {
    syncToJson(rows.filter((r) => r.id !== id));
  };

  const resetToDefault = () => {
    syncToJson(objectToRows(DEFAULT_PRICES));
  };

  const currentPrices = useMemo(() => rowsToObject(rows), [rows]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await API.put<SettingsMutationResponse>('/api/option/', {
        key: OPTION_KEY,
        value: JSON.stringify(currentPrices),
      });
      if (res.data.success) {
        showSuccess(t('保存成功'));
      } else {
        showError(res.data.message || t('保存失败'));
      }
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnProps<ToolPriceRow>[] = [
    {
      title: t('工具标识'),
      dataIndex: 'key',
      render: (text: string, record) => (
        <Input
          value={text}
          placeholder='web_search_preview:gpt-4o*'
          onChange={(val) => updateRow(record.id, 'key', val)}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: t('价格') + ' ($/1K' + t('次') + ')',
      dataIndex: 'price',
      width: 160,
      render: (val: number | string, record) => (
        <InputNumber
          value={val}
          min={0}
          step={0.5}
          onChange={(v) => updateRow(record.id, 'price', v ?? 0)}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: t('操作'),
      width: 60,
      render: (_: unknown, record) => (
        <Button
          icon={<IconDelete />}
          type='danger'
          theme='borderless'
          size='small'
          onClick={() => removeRow(record.id)}
        />
      ),
    },
  ];

  return (
    <div style={{ maxWidth: 700 }}>
      <Banner
        type='info'
        description={
          <>
            <div>
              {t(
                '配置各工具的调用价格（$/1K次调用）。按次计费模型不额外收取工具费用。',
              )}
            </div>
            <div style={{ marginTop: 4 }}>
              <Text strong>{t('格式')}：</Text>
              <code>web_search_preview</code> {t('为默认价格')}，
              <code>web_search_preview:gpt-4o*</code> {t('为模型前缀覆盖')}
            </div>
          </>
        }
        style={{ marginBottom: 16 }}
      />

      <RadioGroup
        type='button'
        value={mode}
        onChange={(e) => setMode(e.target.value === 'json' ? 'json' : 'visual')}
        style={{ marginBottom: 12 }}
      >
        <Radio value='visual'>{t('可视化')}</Radio>
        <Radio value='json'>JSON</Radio>
      </RadioGroup>

      {mode === 'visual' ? (
        <>
          <Table
            dataSource={rows}
            columns={columns}
            pagination={false}
            size='small'
            rowKey='id'
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Button icon={<IconPlus />} onClick={addRow}>
              {t('添加')}
            </Button>
            <Button theme='borderless' onClick={resetToDefault}>
              {t('恢复默认')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <TextArea
            value={jsonText}
            onChange={syncToVisual}
            autosize={{ minRows: 8, maxRows: 20 }}
            style={{ fontFamily: 'monospace', fontSize: 13 }}
          />
          {jsonError && (
            <Text
              type='danger'
              size='small'
              style={{ display: 'block', marginTop: 4 }}
            >
              {jsonError}
            </Text>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <Button
              icon={<IconCopy />}
              size='small'
              theme='borderless'
              onClick={() => {
                void copy(jsonText);
              }}
            >
              {t('复制')}
            </Button>
            <Button size='small' theme='borderless' onClick={resetToDefault}>
              {t('恢复默认')}
            </Button>
          </div>
        </>
      )}

      <div
        style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}
      >
        <Button
          theme='solid'
          type='primary'
          loading={saving}
          disabled={mode === 'json' && !!jsonError}
          onClick={() => {
            void handleSave();
          }}
        >
          {t('保存')}
        </Button>
      </div>
    </div>
  );
}
