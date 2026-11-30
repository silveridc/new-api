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
  Button,
  Col,
  Form,
  Modal,
  Progress,
  Row,
  Spin,
  Typography,
} from '@douyinfe/semi-ui';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  API,
  compareObjects,
  showError,
  showSuccess,
  showWarning,
} from '../../../helpers';
import type {
  LogCleanupTask,
  SettingsDataResponse,
  SettingsMutationResponse,
  SettingsPageProps,
} from '../../../types/settings-pages';
import { isSettingsField } from '../../../types/settings-pages';

const { Text } = Typography;

const LOG_CLEANUP_TASK_TYPE = 'log_cleanup';
const LOG_CLEANUP_ACTIVE_STATUSES = ['pending', 'running'];

function isActiveLogCleanupTask(
  task: LogCleanupTask | null | undefined,
): boolean {
  return (
    !!task && LOG_CLEANUP_ACTIVE_STATUSES.includes(String(task.status || ''))
  );
}

interface LogSettingsFormValues {
  LogConsumeEnabled?: boolean | string;
  RecordIpLogEnabled?: boolean | string;
  SentryChannelErrorsEnabled?: boolean | string;
  historyTimestamp: Date | string | null;
}

export default function SettingsLog(props: SettingsPageProps) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [loadingCleanHistoryLog, setLoadingCleanHistoryLog] = useState(false);
  const [cleanupTask, setCleanupTask] = useState<LogCleanupTask | null>(null);
  const [inputs, setInputs] = useState<LogSettingsFormValues>({
    LogConsumeEnabled: false,
    RecordIpLogEnabled: false,
    SentryChannelErrorsEnabled: false,
    historyTimestamp: dayjs().subtract(1, 'month').toDate(),
  });
  const refForm = useRef<FormApi<LogSettingsFormValues> | null>(null);
  const [inputsRow, setInputsRow] = useState(inputs);

  // 挂载时检查是否已有进行中的清理任务，恢复进度条
  useEffect(() => {
    let cancelled = false;
    API.get<SettingsDataResponse<LogCleanupTask>>('/api/system-task/current', {
      params: { type: LOG_CLEANUP_TASK_TYPE },
    })
      .then((res) => {
        if (cancelled) return;
        if (res.data?.success && res.data?.data) {
          setCleanupTask(res.data.data);
        }
      })
      .catch(() => {
        // 后端不可用或无任务，忽略
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 有活动任务时每秒轮询进度，结束后展示结果
  useEffect(() => {
    if (!cleanupTask || !isActiveLogCleanupTask(cleanupTask)) return undefined;
    const taskId = cleanupTask.task_id;
    const interval = setInterval(() => {
      void (async () => {
        try {
          const res = await API.get<SettingsDataResponse<LogCleanupTask>>(
            `/api/system-task/${taskId}`,
          );
          if (!res.data?.success || !res.data?.data) return;
          const task = res.data.data;
          setCleanupTask(task);
          if (!isActiveLogCleanupTask(task)) {
            if (task.status === 'succeeded') {
              const count =
                task.result?.deleted_count ?? task.state?.processed ?? 0;
              showSuccess(
                count > 0
                  ? `${count} ${t('条日志已清理！')}`
                  : t('没有匹配所选时间的日志'),
              );
            } else if (task.status === 'failed') {
              showError(t('日志清理失败：') + (task.error || ''));
            }
          }
        } catch {
          // 保持轮询，网络抖动时忽略
        }
      })();
    }, 1000);
    return () => clearInterval(interval);
  }, [cleanupTask, t]);

  const cleanupProgress = cleanupTask
    ? Math.min(100, Math.max(0, cleanupTask.state?.progress ?? 0))
    : 0;
  const cleanupProcessed = cleanupTask?.state?.processed ?? 0;
  const cleanupTotal = cleanupTask?.state?.total ?? 0;
  const cleanupActive = isActiveLogCleanupTask(cleanupTask);

  function onSubmit() {
    const updateArray = compareObjects(inputs, inputsRow).filter(
      (item) => item.key !== 'historyTimestamp',
    );

    if (!updateArray.length) return showWarning(t('你似乎并没有修改什么'));
    const requestQueue = updateArray.map((item) => {
      const value = inputs[item.key];
      const savedValue = typeof value === 'boolean' ? String(value) : value;
      return API.put<SettingsMutationResponse>('/api/option/', {
        key: item.key,
        value: savedValue,
      });
    });
    setLoading(true);
    Promise.all(requestQueue)
      .then((res) => {
        const failed = res.findIndex((response) => !response?.data?.success);
        if (failed !== -1) {
          const message = res[failed]?.data?.message;
          return showError(
            requestQueue.length > 1
              ? t('部分保存失败，请重试')
              : message || t('保存失败，请重试'),
          );
        }
        showSuccess(t('保存成功'));
        void props.refresh?.();
      })
      .catch(() => {
        showError(t('保存失败，请重试'));
      })
      .finally(() => {
        setLoading(false);
      });
  }
  function onCleanHistoryLog() {
    if (!inputs.historyTimestamp) {
      showError(t('请选择日志记录时间'));
      return;
    }

    const now = dayjs();
    const targetDate = dayjs(inputs.historyTimestamp);
    const targetTime = targetDate.format('YYYY-MM-DD HH:mm:ss');
    const currentTime = now.format('YYYY-MM-DD HH:mm:ss');
    const daysDiff = now.diff(targetDate, 'day');

    Modal.confirm({
      title: t('确认清除历史日志'),
      content: (
        <div style={{ lineHeight: '1.8' }}>
          <p>
            <Text>{t('当前时间')}：</Text>
            <Text strong style={{ color: '#52c41a' }}>
              {currentTime}
            </Text>
          </p>
          <p>
            <Text>{t('选择时间')}：</Text>
            <Text strong type='danger'>
              {targetTime}
            </Text>
            {daysDiff > 0 && (
              <Text type='tertiary'>
                {' '}
                ({t('约')} {daysDiff} {t('天前')})
              </Text>
            )}
          </p>
          <div
            style={{
              background: '#fff7e6',
              border: '1px solid #ffd591',
              padding: '12px',
              borderRadius: '4px',
              marginTop: '12px',
              color: '#333',
            }}
          >
            <Text strong style={{ color: '#d46b08' }}>
              ⚠️ {t('注意')}：
            </Text>
            <Text style={{ color: '#333' }}>{t('将删除')} </Text>
            <Text strong style={{ color: '#cf1322' }}>
              {targetTime}
            </Text>
            {daysDiff > 0 && (
              <Text style={{ color: '#8c8c8c' }}>
                {' '}
                ({t('约')} {daysDiff} {t('天前')})
              </Text>
            )}
            <Text style={{ color: '#333' }}> {t('之前的所有日志')}</Text>
          </div>
          <p style={{ marginTop: '12px' }}>
            <Text type='danger'>
              {t('此操作不可恢复，请仔细确认时间后再操作！')}
            </Text>
          </p>
        </div>
      ),
      okText: t('确认删除'),
      cancelText: t('取消'),
      okType: 'danger',
      onOk: async () => {
        try {
          setLoadingCleanHistoryLog(true);
          // 新版改为异步系统任务：提交后轮询 /api/system-task/:task_id 展示进度
          const res = await API.post<SettingsDataResponse<LogCleanupTask>>(
            '/api/system-task/log-cleanup',
            null,
            {
              params: {
                target_timestamp:
                  Date.parse(String(inputs.historyTimestamp)) / 1000,
              },
            },
          );
          const { success, message, data } = res.data;
          if (!success || !data) {
            throw new Error(t('日志清理失败：') + message);
          }
          setCleanupTask(data);
          showSuccess(t('日志清理任务已开始'));
        } catch (error) {
          showError(error instanceof Error ? error.message : String(error));
          throw error;
        } finally {
          setLoadingCleanHistoryLog(false);
        }
      },
    });
  }

  useEffect(() => {
    const currentInputs: LogSettingsFormValues = {
      SentryChannelErrorsEnabled: false,
      historyTimestamp: inputs.historyTimestamp,
    };
    for (const key in props.options) {
      if (isSettingsField(inputs, key) && key !== 'historyTimestamp') {
        const value = props.options[key];
        if (typeof value === 'boolean' || typeof value === 'string')
          currentInputs[key] = value;
      }
    }
    currentInputs['historyTimestamp'] = inputs.historyTimestamp;
    setInputs(Object.assign(inputs, currentInputs));
    setInputsRow(structuredClone(currentInputs));
    refForm.current?.setValues(currentInputs);
  }, [props.options]);
  return (
    <>
      <Spin spinning={loading}>
        <Form<LogSettingsFormValues>
          initValues={inputs}
          getFormApi={(formAPI) => (refForm.current = formAPI)}
          style={{ marginBottom: 15 }}
        >
          <Form.Section text={t('日志设置')}>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Switch
                  field={'LogConsumeEnabled'}
                  label={t('启用额度消费日志记录')}
                  size='default'
                  checkedText='｜'
                  uncheckedText='〇'
                  onChange={(value) => {
                    setInputs({
                      ...inputs,
                      LogConsumeEnabled: value,
                    });
                  }}
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Switch
                  field={'RecordIpLogEnabled'}
                  label={t('全局记录对话日志IP')}
                  extraText={t(
                    '开启后无论用户是否同意，消费与错误日志都会记录客户端IP（合规/风控用途），优先于用户个人设置',
                  )}
                  size='default'
                  checkedText='｜'
                  uncheckedText='〇'
                  onChange={(value) => {
                    setInputs({
                      ...inputs,
                      RecordIpLogEnabled: value,
                    });
                  }}
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Form.Switch
                  field={'SentryChannelErrorsEnabled'}
                  label={t('向 Sentry 报告渠道错误')}
                  extraText={t(
                    '配置 Sentry 后，向其发送渠道和上游错误报告。本地日志不受影响。',
                  )}
                  size='default'
                  checkedText='｜'
                  uncheckedText='〇'
                  onChange={(value) => {
                    setInputs({ ...inputs, SentryChannelErrorsEnabled: value });
                  }}
                />
              </Col>
              <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                <Spin spinning={loadingCleanHistoryLog}>
                  <Form.DatePicker
                    label={t('清除历史日志')}
                    field={'historyTimestamp'}
                    type='dateTime'
                    inputReadOnly={true}
                    onChange={(value) => {
                      setInputs({
                        ...inputs,
                        historyTimestamp: Array.isArray(value)
                          ? (value[0] ?? null)
                          : (value ?? null),
                      });
                    }}
                  />
                  <Text
                    type='tertiary'
                    size='small'
                    style={{ display: 'block', marginTop: 4, marginBottom: 8 }}
                  >
                    {t('将清除选定时间之前的所有日志')}
                  </Text>
                  <Button
                    size='default'
                    type='danger'
                    onClick={() => {
                      void onCleanHistoryLog();
                    }}
                    disabled={cleanupActive}
                  >
                    {t('清除历史日志')}
                  </Button>
                </Spin>
              </Col>
            </Row>

            {cleanupTask && (
              <Row>
                <Col xs={24} sm={12} md={8} lg={8} xl={8}>
                  <Text strong style={{ display: 'block', marginBottom: 4 }}>
                    {cleanupActive
                      ? t('日志清理进行中')
                      : cleanupTask.status === 'succeeded'
                        ? t('日志清理已完成')
                        : t('日志清理失败')}
                  </Text>
                  <Progress
                    percent={cleanupProgress}
                    showInfo
                    stroke={
                      cleanupTask.status === 'failed'
                        ? 'var(--semi-color-danger)'
                        : undefined
                    }
                  />
                  <Text
                    type='tertiary'
                    size='small'
                    style={{ display: 'block', marginTop: 4 }}
                  >
                    {cleanupActive
                      ? `${cleanupProcessed} / ${cleanupTotal}`
                      : cleanupTask.status === 'succeeded'
                        ? `${t('已删除')} ${cleanupTask.result?.deleted_count ?? cleanupProcessed} ${t('条日志')}`
                        : cleanupTask.error || ''}
                  </Text>
                </Col>
              </Row>
            )}

            <Row>
              <Button size='default' onClick={onSubmit}>
                {t('保存日志设置')}
              </Button>
            </Row>
          </Form.Section>
        </Form>
      </Spin>
    </>
  );
}
