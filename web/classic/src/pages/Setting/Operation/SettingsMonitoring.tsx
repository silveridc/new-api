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

import { Button, Col, Form, Row, Spin, Typography } from '@douyinfe/semi-ui';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import HttpStatusCodeRulesInput from '../../../components/settings/HttpStatusCodeRulesInput';
import {
  API,
  compareObjects,
  parseHttpStatusCodeRules,
  showError,
  showSuccess,
  showWarning,
} from '../../../helpers';
import {
  CHANNEL_TEST_MODES,
  isChannelTestMode,
  normalizeChannelTestConcurrency,
  partitionOptionChanges,
  saveRequestPolicyOptions,
} from '../../../services/requestPolicy';
import type {
  SettingsFormValues,
  SettingsMutationResponse,
  SettingsPageProps,
} from '../../../types/settings-pages';
import { isSettingsField } from '../../../types/settings-pages';

const KEY_TEST_MODE = 'monitor_setting.channel_test_mode';
const KEY_TEST_CONCURRENCY = 'monitor_setting.channel_test_concurrency';

const DEFAULT_MONITORING_INPUTS = {
  ChannelDisableThreshold: '',
  QuotaRemindThreshold: '',
  AutomaticDisableChannelEnabled: false,
  AutomaticEnableChannelEnabled: false,
  AutomaticDisableKeywords: '',
  AutomaticDisableStatusCodes: '401',
  AutomaticRetryStatusCodes:
    '100-199,300-399,401-407,409-499,500-503,505-523,525-599',
  'monitor_setting.auto_test_channel_enabled': false,
  'monitor_setting.auto_test_channel_minutes': 10,
  [KEY_TEST_MODE]: 'scheduled_all',
  [KEY_TEST_CONCURRENCY]: 1,
};
type MonitoringFormValues = SettingsFormValues<
  typeof DEFAULT_MONITORING_INPUTS
>;

export default function SettingsMonitoring(props: SettingsPageProps) {
  const { t } = useTranslation();
  const { Text } = Typography;
  const [loading, setLoading] = useState(false);
  const [inputs, setInputs] = useState<MonitoringFormValues>(
    DEFAULT_MONITORING_INPUTS,
  );
  const refForm = useRef<FormApi<MonitoringFormValues> | null>(null);
  const [inputsRow, setInputsRow] = useState<MonitoringFormValues>(inputs);
  const parsedAutoDisableStatusCodes = parseHttpStatusCodeRules(
    String(inputs.AutomaticDisableStatusCodes || ''),
  );
  const parsedAutoRetryStatusCodes = parseHttpStatusCodeRules(
    String(inputs.AutomaticRetryStatusCodes || ''),
  );

  function onSubmit() {
    const updateArray = compareObjects(inputs, inputsRow);
    if (!updateArray.length) return showWarning(t('你似乎并没有修改什么'));
    if (!parsedAutoDisableStatusCodes.ok) {
      const details =
        parsedAutoDisableStatusCodes.invalidTokens &&
        parsedAutoDisableStatusCodes.invalidTokens.length > 0
          ? `: ${parsedAutoDisableStatusCodes.invalidTokens.join(', ')}`
          : '';
      return showError(`${t('自动禁用状态码格式不正确')}${details}`);
    }
    if (!parsedAutoRetryStatusCodes.ok) {
      const details =
        parsedAutoRetryStatusCodes.invalidTokens &&
        parsedAutoRetryStatusCodes.invalidTokens.length > 0
          ? `: ${parsedAutoRetryStatusCodes.invalidTokens.join(', ')}`
          : '';
      return showError(`${t('自动重试状态码格式不正确')}${details}`);
    }
    if (
      updateArray.some((item) => item.key === KEY_TEST_MODE) &&
      !isChannelTestMode(inputs[KEY_TEST_MODE])
    ) {
      return showError(t('渠道测试模式不正确'));
    }

    const optionEntries: Record<string, string> = {};
    for (const item of updateArray) {
      if (item.key === KEY_TEST_CONCURRENCY) {
        optionEntries[item.key] = String(
          normalizeChannelTestConcurrency(inputs[item.key]),
        );
      } else if (typeof inputs[item.key] === 'boolean') {
        optionEntries[item.key] = String(inputs[item.key]);
      } else {
        const normalizedMap: Partial<
          Record<keyof MonitoringFormValues, string>
        > = {
          AutomaticDisableStatusCodes: parsedAutoDisableStatusCodes.normalized,
          AutomaticRetryStatusCodes: parsedAutoRetryStatusCodes.normalized,
        };
        optionEntries[item.key] =
          normalizedMap[item.key] ?? String(inputs[item.key]);
      }
    }

    // 保存契约：请求策略 key（含 monitor_setting.*、自动禁用/重试标量，
    // 见 model/request_policy.go IsRequestPolicyOption）走原子 PATCH
    // /api/option/request_policy（router/api-router.go:217）；其余
    // （如 QuotaRemindThreshold）保持 PUT /api/option/。
    const { policy, legacy } = partitionOptionChanges(optionEntries);

    const tasks = [];
    if (Object.keys(policy).length > 0) {
      tasks.push(() => saveRequestPolicyOptions(policy));
    }
    for (const [key, value] of Object.entries(legacy)) {
      tasks.push(() =>
        API.put<SettingsMutationResponse>('/api/option/', { key, value }),
      );
    }

    setLoading(true);
    Promise.all(tasks.map((task) => task()))
      .then((res) => {
        if (tasks.length === 1) {
          if (res.some((response) => response === undefined)) return;
        } else if (tasks.length > 1) {
          if (res.some((response) => response === undefined))
            return showError(t('部分保存失败，请重试'));
        }
        showSuccess(t('保存成功'));
        void props.refresh?.();
      })
      .catch((error) => {
        showError(
          (error instanceof Error ? error.message : '') ||
            t('保存失败，请重试'),
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }

  useEffect(() => {
    const currentInputs: MonitoringFormValues = {};
    for (const key in props.options) {
      if (isSettingsField(inputs, key)) {
        currentInputs[key] = props.options[key];
      }
    }
    // 数值型字段需要转成 number 供 InputNumber 展示
    if (KEY_TEST_CONCURRENCY in currentInputs) {
      currentInputs[KEY_TEST_CONCURRENCY] =
        Number(currentInputs[KEY_TEST_CONCURRENCY]) || 1;
    }
    setInputs(currentInputs);
    setInputsRow(structuredClone(currentInputs));
    refForm.current?.setValues(currentInputs);
  }, [props.options]);

  return (
    <>
      <Spin spinning={loading}>
        <Form<MonitoringFormValues>
          initValues={inputs}
          getFormApi={(formAPI) => (refForm.current = formAPI)}
          style={{ marginBottom: 15 }}
        >
          <Form.Section text={t('监控设置')}>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Switch
                  field={'monitor_setting.auto_test_channel_enabled'}
                  label={t('定时测试所有通道')}
                  size='default'
                  checkedText='｜'
                  uncheckedText='〇'
                  onChange={(value: boolean) =>
                    setInputs({
                      ...inputs,
                      'monitor_setting.auto_test_channel_enabled': value,
                    })
                  }
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.InputNumber
                  label={t('自动测试所有通道间隔时间')}
                  step={1}
                  min={1}
                  suffix={t('分钟')}
                  extraText={t('每隔多少分钟测试一次所有通道')}
                  placeholder={''}
                  field={'monitor_setting.auto_test_channel_minutes'}
                  onChange={(value: string | number) =>
                    setInputs({
                      ...inputs,
                      'monitor_setting.auto_test_channel_minutes': parseInt(
                        String(value),
                      ),
                    })
                  }
                />
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Select
                  field={KEY_TEST_MODE}
                  label={t('渠道测试模式')}
                  optionList={CHANNEL_TEST_MODES}
                  style={{ width: '100%' }}
                  extraText={
                    <Text type='tertiary' size='small'>
                      {t(
                        'scheduled_all：定时测试全部渠道；auto_ban_only：仅在自动禁用流程中测试；passive_recovery：被动恢复（仅在渠道被请求失败时测试）。',
                      )}
                    </Text>
                  }
                  onChange={(value: unknown) =>
                    setInputs({ ...inputs, [KEY_TEST_MODE]: String(value) })
                  }
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.InputNumber
                  field={KEY_TEST_CONCURRENCY}
                  label={t('渠道测试并发数')}
                  step={1}
                  min={1}
                  max={32}
                  extraText={t('并发测试渠道时的最大并发数（1-32）。')}
                  onChange={(value: string | number) =>
                    setInputs({
                      ...inputs,
                      [KEY_TEST_CONCURRENCY]: parseInt(String(value)) || 1,
                    })
                  }
                />
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.InputNumber
                  label={t('测试所有渠道的最长响应时间')}
                  step={1}
                  min={0}
                  suffix={t('秒')}
                  extraText={t(
                    '当运行通道全部测试时，超过此时间将自动禁用通道',
                  )}
                  placeholder={''}
                  field={'ChannelDisableThreshold'}
                  onChange={(value: string | number) =>
                    setInputs({
                      ...inputs,
                      ChannelDisableThreshold: String(value),
                    })
                  }
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.InputNumber
                  label={t('额度提醒阈值')}
                  step={1}
                  min={0}
                  suffix={'Token'}
                  extraText={t('低于此额度时将发送邮件提醒用户')}
                  placeholder={''}
                  field={'QuotaRemindThreshold'}
                  onChange={(value: string | number) =>
                    setInputs({
                      ...inputs,
                      QuotaRemindThreshold: String(value),
                    })
                  }
                />
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Switch
                  field={'AutomaticDisableChannelEnabled'}
                  label={t('失败时自动禁用通道')}
                  size='default'
                  checkedText='｜'
                  uncheckedText='〇'
                  onChange={(value: boolean) => {
                    setInputs({
                      ...inputs,
                      AutomaticDisableChannelEnabled: value,
                    });
                  }}
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Switch
                  field={'AutomaticEnableChannelEnabled'}
                  label={t('成功时自动启用通道')}
                  size='default'
                  checkedText='｜'
                  uncheckedText='〇'
                  onChange={(value: boolean) =>
                    setInputs({
                      ...inputs,
                      AutomaticEnableChannelEnabled: value,
                    })
                  }
                />
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} sm={16}>
                <HttpStatusCodeRulesInput
                  label={t('自动禁用状态码')}
                  placeholder={t('例如：401, 403, 429, 500-599')}
                  extraText={t(
                    '支持填写单个状态码或范围（含首尾），使用逗号分隔',
                  )}
                  field={'AutomaticDisableStatusCodes'}
                  onChange={(value: string) =>
                    setInputs({ ...inputs, AutomaticDisableStatusCodes: value })
                  }
                  parsed={parsedAutoDisableStatusCodes}
                  invalidText={t('自动禁用状态码格式不正确')}
                />
                <HttpStatusCodeRulesInput
                  label={t('自动重试状态码')}
                  placeholder={t('例如：401, 403, 429, 500-599')}
                  extraText={t(
                    '支持填写单个状态码或范围（含首尾），使用逗号分隔；504 和 524 始终不重试，不受此处配置影响',
                  )}
                  field={'AutomaticRetryStatusCodes'}
                  onChange={(value: string) =>
                    setInputs({ ...inputs, AutomaticRetryStatusCodes: value })
                  }
                  parsed={parsedAutoRetryStatusCodes}
                  invalidText={t('自动重试状态码格式不正确')}
                />
                <Form.TextArea
                  label={t('自动禁用关键词')}
                  placeholder={t('一行一个，不区分大小写')}
                  extraText={t(
                    '当上游通道返回错误中包含这些关键词时（不区分大小写），自动禁用通道',
                  )}
                  field={'AutomaticDisableKeywords'}
                  autosize={{ minRows: 6, maxRows: 12 }}
                  onChange={(value: string) =>
                    setInputs({ ...inputs, AutomaticDisableKeywords: value })
                  }
                />
              </Col>
            </Row>
            <Row>
              <Button size='default' onClick={onSubmit}>
                {t('保存监控设置')}
              </Button>
            </Row>
          </Form.Section>
        </Form>
      </Spin>
    </>
  );
}
