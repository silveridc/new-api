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

import React, { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  API,
  downloadTextAsFile,
  showError,
  showSuccess,
  renderQuota,
  getCurrencyConfig,
} from '../../../../helpers';
import {
  quotaToDisplayAmount,
  displayAmountToQuota,
} from '../../../../helpers/quota';
import { useIsMobile } from '../../../../hooks/common/useIsMobile';
import {
  Button,
  Modal,
  SideSheet,
  Space,
  Spin,
  Typography,
  Card,
  Tag,
  Form,
  Avatar,
  Row,
  Col,
} from '@douyinfe/semi-ui';
import {
  IconCreditCard,
  IconSave,
  IconClose,
  IconGift,
} from '@douyinfe/semi-icons';

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type {
  EditingRedemption,
  RedemptionFormValues,
} from '../../../../types/users-payments';
import {
  isRedemptionDTO,
  readStringList,
} from '../../../../types/users-payments';
import { readDomainResponse } from '../../../../types/models-tokens';
interface EditRedemptionModalProps {
  editingRedemption: EditingRedemption;
  visiable: boolean;
  handleClose: () => void;
  refresh: () => void | Promise<void>;
}

const { Text, Title } = Typography;

const EditRedemptionModal = (props: EditRedemptionModalProps) => {
  const { t } = useTranslation();
  const isEdit = props.editingRedemption.id !== undefined;
  const [loading, setLoading] = useState(isEdit);
  const isMobile = useIsMobile();
  const formApiRef = useRef<FormApi<RedemptionFormValues> | null>(null);
  const [showQuotaInput, setShowQuotaInput] = useState(false);

  const getInitValues = (): RedemptionFormValues => ({
    name: '',
    quota: 100000,
    amount: Number(quotaToDisplayAmount(100000).toFixed(6)),
    count: 1,
    expired_time: null,
  });

  const handleCancel = () => {
    props.handleClose();
  };

  const loadRedemption = async () => {
    setLoading(true);
    const res = await API.get(`/api/redemption/${props.editingRedemption.id}`);
    const { success, message, data } = readDomainResponse(res.data);
    if (success) {
      if (!isRedemptionDTO(data)) throw new Error('Invalid redemption');
      const formValues: RedemptionFormValues = {
        ...getInitValues(),
        ...data,
        expired_time:
          data.expired_time === 0 ? null : new Date(data.expired_time * 1000),
        amount: Number(quotaToDisplayAmount(data.quota || 0).toFixed(6)),
      };
      formApiRef.current?.setValues(formValues);
    } else {
      showError(message);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (formApiRef.current) {
      if (isEdit) {
        void loadRedemption();
      } else {
        formApiRef.current.setValues(getInitValues());
      }
    }
  }, [props.editingRedemption.id]);

  const submit = async (values: RedemptionFormValues) => {
    let name = values.name;
    if (!isEdit && (!name || name === '')) {
      name = String(renderQuota(values.quota));
    }
    setLoading(true);
    const quota = displayAmountToQuota(values.amount);
    if (quota <= 0) {
      showError(t('请输入金额'));
      setLoading(false);
      return;
    }
    const localInputs = {
      ...values,
      name,
      count: parseInt(String(values.count)) || 0,
      quota,
      expired_time: values.expired_time
        ? Math.floor(new Date(values.expired_time).getTime() / 1000)
        : 0,
    };
    let res;
    if (isEdit) {
      res = await API.put(`/api/redemption/`, {
        ...localInputs,
        id: Number(props.editingRedemption.id),
      });
    } else {
      res = await API.post(`/api/redemption/`, {
        ...localInputs,
      });
    }
    const { success, message, data } = readDomainResponse(res.data);
    if (success) {
      if (isEdit) {
        showSuccess(t('兑换码更新成功！'));
        void props.refresh();
        props.handleClose();
      } else {
        showSuccess(t('兑换码创建成功！'));
        void props.refresh();
        formApiRef.current?.setValues(getInitValues());
        props.handleClose();
      }
    } else {
      showError(message);
    }
    if (!isEdit && data) {
      const keys = readStringList(data);
      let text = '';
      for (let i = 0; i < keys.length; i++) {
        text += keys[i] + '\n';
      }
      Modal.confirm({
        title: t('兑换码创建成功'),
        content: (
          <div>
            <p>{t('兑换码创建成功，是否下载兑换码？')}</p>
            <p>{t('兑换码将以文本文件的形式下载，文件名为兑换码的名称。')}</p>
          </div>
        ),
        onOk: () => {
          downloadTextAsFile(text, `${localInputs.name}.txt`);
        },
      });
    }
    setLoading(false);
  };

  return (
    <>
      <SideSheet
        placement={isEdit ? 'right' : 'left'}
        title={
          <Space>
            {isEdit ? (
              <Tag color='blue' shape='circle'>
                {t('更新')}
              </Tag>
            ) : (
              <Tag color='green' shape='circle'>
                {t('新建')}
              </Tag>
            )}
            <Title heading={4} className='m-0'>
              {isEdit ? t('更新兑换码信息') : t('创建新的兑换码')}
            </Title>
          </Space>
        }
        bodyStyle={{ padding: '0' }}
        visible={props.visiable}
        width={isMobile ? '100%' : 600}
        footer={
          <div className='flex justify-end bg-white'>
            <Space>
              <Button
                theme='solid'
                onClick={() => formApiRef.current?.submitForm()}
                icon={<IconSave />}
                loading={loading}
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
            </Space>
          </div>
        }
        closeIcon={null}
        onCancel={() => handleCancel()}
      >
        <Spin spinning={loading}>
          <Form<RedemptionFormValues>
            initValues={getInitValues()}
            getFormApi={(api) => (formApiRef.current = api)}
            onSubmit={(values) => {
              void submit(values);
            }}
          >
            {({ values: _values }) => (
              <div className='p-2'>
                <Card className='!rounded-2xl shadow-sm border-0 mb-6'>
                  {/* Header: Basic Info */}
                  <div className='flex items-center mb-2'>
                    <Avatar
                      size='small'
                      color='blue'
                      className='mr-2 shadow-md'
                    >
                      <IconGift size='default' />
                    </Avatar>
                    <div>
                      <Text className='text-lg font-medium'>
                        {t('基本信息')}
                      </Text>
                      <div className='text-xs text-gray-600'>
                        {t('设置兑换码的基本信息')}
                      </div>
                    </div>
                  </div>

                  <Row gutter={12}>
                    <Col span={24}>
                      <Form.Input
                        field='name'
                        label={t('名称')}
                        placeholder={t('请输入名称')}
                        style={{ width: '100%' }}
                        rules={
                          !isEdit
                            ? []
                            : [{ required: true, message: t('请输入名称') }]
                        }
                        showClear
                      />
                    </Col>
                    <Col span={24}>
                      <Form.DatePicker
                        field='expired_time'
                        label={t('过期时间')}
                        type='dateTime'
                        placeholder={t('选择过期时间（可选，留空为永久）')}
                        style={{ width: '100%' }}
                        showClear
                      />
                    </Col>
                  </Row>
                </Card>

                <Card className='!rounded-2xl shadow-sm border-0'>
                  {/* Header: Quota Settings */}
                  <div className='flex items-center mb-2'>
                    <Avatar
                      size='small'
                      color='green'
                      className='mr-2 shadow-md'
                    >
                      <IconCreditCard size='default' />
                    </Avatar>
                    <div>
                      <Text className='text-lg font-medium'>
                        {t('额度设置')}
                      </Text>
                      <div className='text-xs text-gray-600'>
                        {t('设置兑换码的额度和数量')}
                      </div>
                    </div>
                  </div>

                  <Row gutter={12}>
                    <Col span={24}>
                      <Form.InputNumber
                        field='amount'
                        label={t('金额')}
                        prefix={getCurrencyConfig().symbol}
                        placeholder={t('输入金额')}
                        precision={6}
                        min={0}
                        step={0.000001}
                        style={{ width: '100%' }}
                        onChange={(val) => {
                          const amount =
                            val === '' || val == null ? 0 : Number(val);
                          formApiRef.current?.setValue('amount', amount);
                          formApiRef.current?.setValue(
                            'quota',
                            displayAmountToQuota(amount),
                          );
                        }}
                        showClear
                      />
                      <div
                        className='text-xs cursor-pointer mt-1'
                        style={{ color: 'var(--semi-color-text-2)' }}
                        onClick={() => setShowQuotaInput((v) => !v)}
                      >
                        {showQuotaInput
                          ? `▾ ${t('收起原生额度输入')}`
                          : `▸ ${t('使用原生额度输入')}`}
                      </div>
                      <div
                        style={{ display: showQuotaInput ? 'block' : 'none' }}
                        className='mt-2'
                      >
                        <Form.InputNumber
                          field='quota'
                          label={t('额度')}
                          placeholder={t('输入额度')}
                          rules={[
                            { required: true, message: t('请输入额度') },
                            {
                              asyncValidator: (_rule, v: unknown) => {
                                const num = parseInt(String(v), 10);
                                return num > 0
                                  ? Promise.resolve()
                                  : Promise.reject(
                                      new Error(t('额度必须大于0')),
                                    );
                              },
                            },
                          ]}
                          onChange={(val) => {
                            const quota =
                              val === '' || val == null ? 0 : Number(val);
                            formApiRef.current?.setValue('quota', quota);
                            formApiRef.current?.setValue(
                              'amount',
                              Number(quotaToDisplayAmount(quota).toFixed(6)),
                            );
                          }}
                          style={{ width: '100%' }}
                          showClear
                        />
                      </div>
                    </Col>
                    {!isEdit && (
                      <Col span={12}>
                        <Form.InputNumber
                          field='count'
                          label={t('生成数量')}
                          min={1}
                          rules={[
                            { required: true, message: t('请输入生成数量') },
                            {
                              asyncValidator: (_rule, v: unknown) => {
                                const num = parseInt(String(v), 10);
                                return num > 0
                                  ? Promise.resolve()
                                  : Promise.reject(
                                      new Error(t('生成数量必须大于0')),
                                    );
                              },
                            },
                          ]}
                          style={{ width: '100%' }}
                          showClear
                        />
                      </Col>
                    )}
                  </Row>
                </Card>
              </div>
            )}
          </Form>
        </Spin>
      </SideSheet>
    </>
  );
};

export default EditRedemptionModal;
