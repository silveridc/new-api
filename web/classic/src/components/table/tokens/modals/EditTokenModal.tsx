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

import React, { useEffect, useState, useContext, useRef, useMemo } from 'react';
import {
  API,
  showError,
  showSuccess,
  timestamp2string,
  renderGroupOption,
  getCurrencyConfig,
  getModelCategories,
  selectFilter,
} from '../../../../helpers';
import {
  quotaToDisplayAmount,
  displayAmountToQuota,
} from '../../../../helpers/quota';
import { useIsMobile } from '../../../../hooks/common/useIsMobile';
import {
  Button,
  SideSheet,
  Space,
  Spin,
  Typography,
  Card,
  Tag,
  Avatar,
  Form,
  Col,
  Row,
} from '@douyinfe/semi-ui';
import {
  IconCreditCard,
  IconLink,
  IconSave,
  IconClose,
  IconKey,
} from '@douyinfe/semi-icons';
import { useTranslation } from 'react-i18next';
import { StatusContext } from '../../../../context/Status';
import TokenAutoGroupEditor from './TokenAutoGroupEditor';
import {
  getTokenAutoGroups,
  deriveTokenAutoGroupsForm,
  buildTokenAutoGroupsPayload,
  DEFAULT_MAX_TOKEN_AUTO_GROUPS,
} from '../../../../services/tokenAutoGroups';

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type {
  EditingToken,
  TokenFormValues,
  TokenMutationDTO,
  TokenGroupOption,
  TokenModelOption,
  TokenAutoGroupValue,
} from '../../../../types/models-tokens';
import {
  readDomainResponse,
  isTokenDTO,
  readTokenGroups,
} from '../../../../types/models-tokens';
import { readStringList } from '../../../../types/users-payments';
interface EditTokenModalProps {
  editingToken: EditingToken;
  visiable: boolean;
  handleClose: () => void;
  refresh: () => void | Promise<void>;
}

const { Text, Title } = Typography;

const EditTokenModal = (props: EditTokenModalProps) => {
  const { t } = useTranslation();
  const [statusState, _statusDispatch] = useContext(StatusContext);
  const [loading, setLoading] = useState(false);
  const isMobile = useIsMobile();
  const formApiRef = useRef<FormApi<TokenFormValues> | null>(null);
  const [models, setModels] = useState<TokenModelOption[]>([]);
  const [groups, setGroups] = useState<TokenGroupOption[]>([]);
  // 令牌 Auto 分组：全局顺序（名称）、单令牌上限，以及本令牌的编辑态
  // （mode: inherit 继承全局 / custom 自定义链；groups 为自定义时的有序分组）。
  // 用组件态而非表单字段承载——Semi setValues(isOverride=false) 不会把
  // 未注册为 Form.Field 的键写进 formState，故这两项不走表单。
  const [autoGroupOrder, setAutoGroupOrder] = useState<string[]>([]);
  const [autoGroupMaxCount, setAutoGroupMaxCount] = useState(
    DEFAULT_MAX_TOKEN_AUTO_GROUPS,
  );
  const [autoGroupsForm, setAutoGroupsForm] = useState<TokenAutoGroupValue>({
    mode: 'inherit',
    groups: [],
  });
  const autoGroupCandidates = useMemo(
    () =>
      groups
        .filter((g) => g.value !== 'auto')
        .map((g) => ({ value: g.value, label: g.value, ratio: g.ratio })),
    [groups],
  );
  const [showQuotaInput, setShowQuotaInput] = useState(false);
  const isEdit = props.editingToken.id !== undefined;

  const getInitValues = (): TokenFormValues => ({
    name: '',
    key_format: 'sk-{random}',
    key_length: 51,
    key_charset: 'alphanumeric',
    remain_quota: 0,
    remain_amount: 0,
    expired_time: -1,
    unlimited_quota: true,
    model_limits_enabled: false,
    model_limits: [],
    allow_ips: '',
    group: '',
    cross_group_retry: false,
    tokenCount: 1,
  });

  const handleCancel = () => {
    props.handleClose();
  };

  const setExpiredTime = (
    month: number,
    day: number,
    hour: number,
    minute: number,
  ) => {
    const now = new Date();
    let timestamp = now.getTime() / 1000;
    let seconds = month * 30 * 24 * 60 * 60;
    seconds += day * 24 * 60 * 60;
    seconds += hour * 60 * 60;
    seconds += minute * 60;
    if (!formApiRef.current) return;
    if (seconds !== 0) {
      timestamp += seconds;
      formApiRef.current.setValue('expired_time', timestamp2string(timestamp));
    } else {
      formApiRef.current.setValue('expired_time', -1);
    }
  };

  const loadModels = async () => {
    const res = await API.get(`/api/user/models`);
    const { success, message, data } = readDomainResponse(res.data);
    if (success) {
      const categories = getModelCategories(t);
      const localModelOptions = readStringList(data).map((model) => {
        let icon = null;
        for (const [key, category] of Object.entries(categories)) {
          if (key !== 'all' && category.filter({ model_name: model })) {
            icon = category.icon;
            break;
          }
        }
        return {
          label: (
            <span className='flex items-center gap-1'>
              {icon}
              {model}
            </span>
          ),
          value: model,
        };
      });
      setModels(localModelOptions);
    } else {
      showError(t(message));
    }
  };

  const loadGroups = async () => {
    const res = await API.get(`/api/user/self/groups`);
    const { success, message, data } = readDomainResponse(res.data);
    if (success) {
      const localGroupOptions = Object.entries(readTokenGroups(data)).map(
        ([group, info]) => ({
          label: info.desc,
          value: group,
          ratio: info.ratio,
        }),
      );
      if (statusState?.status?.default_use_auto_group) {
        if (localGroupOptions.some((group) => group.value === 'auto')) {
          localGroupOptions.sort((a, _b) => (a.value === 'auto' ? -1 : 1));
        }
      }
      setGroups(localGroupOptions);
      // if (statusState?.status?.default_use_auto_group && formApiRef.current) {
      //   formApiRef.current.setValue('group', 'auto');
      // }
    } else {
      showError(t(message));
    }
  };

  const loadAutoGroups = async () => {
    try {
      const { groups: order, maxCount } = await getTokenAutoGroups();
      setAutoGroupOrder(order);
      setAutoGroupMaxCount(maxCount);
    } catch (error) {
      // Auto 分组配置拉取失败不应阻塞令牌编辑，退回默认（继承全局）
      console.error('加载 Auto 分组配置失败:', error);
    }
  };

  const loadToken = async () => {
    setLoading(true);
    const res = await API.get(`/api/token/${props.editingToken.id}`);
    const { success, message, data } = readDomainResponse(res.data);
    if (success) {
      if (!isTokenDTO(data)) throw new Error('Invalid token');
      const formData: TokenFormValues = {
        ...getInitValues(),
        ...data,
        expired_time:
          data.expired_time === -1 ? -1 : timestamp2string(data.expired_time),
        model_limits: data.model_limits ? data.model_limits.split(',') : [],
        remain_amount: Number(
          quotaToDisplayAmount(data.remain_quota || 0).toFixed(6),
        ),
      };
      // 由后端 auto_groups 推导本令牌的 Auto 分组编辑态（组件态，非表单字段）。
      // groups 未加载完时 availableNames 为空，deriveTokenAutoGroupsForm 会跳过
      // 可选性过滤、不误删，避免与 loadGroups 的加载竞态。
      const availableNames = groups
        .filter((g) => g.value !== 'auto')
        .map((g) => g.value);
      const derived = deriveTokenAutoGroupsForm(
        data,
        availableNames,
        autoGroupMaxCount,
      );
      setAutoGroupsForm({
        mode: derived.auto_groups_mode,
        groups: derived.auto_groups,
      });
      if (formApiRef.current) {
        formApiRef.current.setValues(formData);
      }
    } else {
      showError(message);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (formApiRef.current) {
      if (!isEdit) {
        formApiRef.current.setValues(getInitValues());
      }
    }
    void loadModels();
    void loadGroups();
    void loadAutoGroups();
  }, [props.editingToken.id]);

  useEffect(() => {
    if (props.visiable) {
      if (isEdit) {
        void loadToken();
      } else {
        setAutoGroupsForm({ mode: 'inherit', groups: [] });
        formApiRef.current?.setValues(getInitValues());
      }
    } else {
      setAutoGroupsForm({ mode: 'inherit', groups: [] });
      formApiRef.current?.reset();
    }
  }, [props.visiable, props.editingToken.id]);

  const generateRandomSuffix = () => {
    const characters =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += characters.charAt(
        Math.floor(Math.random() * characters.length),
      );
    }
    return result;
  };

  const submit = async (values: TokenFormValues) => {
    setLoading(true);
    if (
      values.group === 'auto' &&
      autoGroupsForm.mode === 'custom' &&
      autoGroupsForm.groups.length === 0
    ) {
      showError(t('请至少选择一个 Auto 分组，或恢复为全局 Auto'));
      setLoading(false);
      return;
    }
    const {
      tokenCount,
      expired_time,
      model_limits,
      key_format,
      key_length,
      key_charset,
      ...formValues
    } = values;
    const remainQuota = values.unlimited_quota
      ? 0
      : displayAmountToQuota(values.remain_amount);
    if (!values.unlimited_quota && remainQuota <= 0) {
      showError(t('请输入金额'));
      setLoading(false);
      return;
    }
    let expiredTime = -1;
    if (expired_time !== -1) {
      const time =
        expired_time instanceof Date
          ? expired_time.getTime()
          : Date.parse(String(expired_time));
      if (isNaN(time)) {
        showError(t('过期时间格式错误！'));
        setLoading(false);
        return;
      }
      expiredTime = Math.ceil(time / 1000);
    }
    const payload: TokenMutationDTO = {
      ...formValues,
      ...(!isEdit ? { key_format, key_length, key_charset } : {}),
      auto_groups: buildTokenAutoGroupsPayload({
        group: values.group,
        auto_groups_mode: autoGroupsForm.mode,
        auto_groups: autoGroupsForm.groups,
      }),
      remain_quota: remainQuota,
      expired_time: expiredTime,
      model_limits: model_limits.join(','),
      model_limits_enabled: model_limits.join(',').length > 0,
    };
    if (isEdit) {
      const res = await API.put('/api/token/', {
        ...payload,
        id: Number(props.editingToken.id),
      });
      const { success, message } = readDomainResponse(res.data);
      if (success) {
        showSuccess(t('令牌更新成功！'));
        void props.refresh();
        props.handleClose();
      } else showError(t(message));
    } else {
      const count = parseInt(String(tokenCount), 10) || 1;
      let successCount = 0;
      for (let i = 0; i < count; i++) {
        const baseName =
          values.name.trim() === '' ? 'default' : values.name.trim();
        const name =
          i !== 0 || values.name.trim() === ''
            ? `${baseName}-${generateRandomSuffix()}`
            : baseName;
        const res = await API.post('/api/token/', { ...payload, name });
        const { success, message } = readDomainResponse(res.data);
        if (success) successCount++;
        else {
          showError(t(message));
          break;
        }
      }
      if (successCount > 0) {
        showSuccess(t('令牌创建成功，请在列表页面点击复制获取令牌！'));
        void props.refresh();
        props.handleClose();
      }
    }
    setLoading(false);
    formApiRef.current?.setValues(getInitValues());
  };

  return (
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
            {isEdit ? t('更新令牌信息') : t('创建新的令牌')}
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
              className='!rounded-lg'
              onClick={() => formApiRef.current?.submitForm()}
              icon={<IconSave />}
              loading={loading}
            >
              {t('提交')}
            </Button>
            <Button
              theme='light'
              className='!rounded-lg'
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
        <Form<TokenFormValues>
          key={isEdit ? 'edit' : 'new'}
          initValues={getInitValues()}
          getFormApi={(api) => (formApiRef.current = api)}
          onSubmit={(values) => {
            void submit(values);
          }}
        >
          {({ values }) => (
            <div className='p-2'>
              {/* 基本信息 */}
              <Card className='!rounded-2xl shadow-sm border-0'>
                <div className='flex items-center mb-2'>
                  <Avatar size='small' color='blue' className='mr-2 shadow-md'>
                    <IconKey size='default' />
                  </Avatar>
                  <div>
                    <Text className='text-lg font-medium'>{t('基本信息')}</Text>
                    <div className='text-xs text-gray-600'>
                      {t('设置令牌的基本信息')}
                    </div>
                  </div>
                </div>
                <Row gutter={12}>
                  <Col span={24}>
                    <Form.Input
                      field='name'
                      label={t('名称')}
                      placeholder={t('请输入名称')}
                      rules={[{ required: true, message: t('请输入名称') }]}
                      showClear
                    />
                  </Col>
                  {!isEdit && (
                    <>
                      <Col span={24}>
                        <Form.Input
                          field='key_format'
                          label={t('Key format')}
                          maxLength={128}
                          spellCheck={false}
                          autoCapitalize='none'
                          extraText={t(
                            'Use {random} for the securely generated part, for example sk-team-{random}-prod',
                          )}
                          rules={[
                            {
                              required: true,
                              pattern:
                                /^sk-[A-Za-z0-9_-]*[{]random[}][A-Za-z0-9_-]*$/,
                              message: t(
                                'Use sk- followed by letters, digits, hyphens or underscores and exactly one {random} placeholder',
                              ),
                            },
                          ]}
                        />
                      </Col>
                      <Col span={24}>
                        <Form.InputNumber
                          field='key_length'
                          label={t('Total key length')}
                          min={35}
                          max={128}
                          step={1}
                          style={{ width: '100%' }}
                          extraText={t(
                            'Length includes sk- and fixed text. At least 32 characters must be random.',
                          )}
                          rules={[
                            {
                              validator: (_rule, value: number) =>
                                Number.isInteger(value) &&
                                value >= 35 &&
                                value <= 128,
                              message: t(
                                'Total key length must be an integer between 35 and 128',
                              ),
                            },
                            {
                              validator: (_rule, value: number) =>
                                value -
                                  (values.key_format ?? 'sk-{random}').replace(
                                    '{random}',
                                    '',
                                  ).length >=
                                32,
                              message: t(
                                'The key must contain at least 32 random characters',
                              ),
                            },
                          ]}
                        />
                      </Col>
                      <Col span={24}>
                        <Form.Select
                          field='key_charset'
                          label={t('Random character set')}
                          style={{ width: '100%' }}
                          optionList={[
                            {
                              value: 'alphanumeric',
                              label: t('Letters and digits'),
                            },
                            {
                              value: 'hex',
                              label: t('Hexadecimal (0-9, a-f)'),
                            },
                          ]}
                        />
                      </Col>
                    </>
                  )}
                  <Col span={24}>
                    {groups.length > 0 ? (
                      <Form.Select
                        field='group'
                        label={t('令牌分组')}
                        placeholder={t('令牌分组，默认为用户的分组')}
                        optionList={groups}
                        renderOptionItem={renderGroupOption}
                        filter={(input, option) => {
                          const q = input.toLowerCase();
                          return (
                            (typeof option.value === 'string' &&
                              option.value.toLowerCase().includes(q)) ||
                            (typeof option.label === 'string' &&
                              option.label.toLowerCase().includes(q))
                          );
                        }}
                        showClear
                        style={{ width: '100%' }}
                      />
                    ) : (
                      <Form.Select
                        field='group'
                        placeholder={t('管理员未设置用户可选分组')}
                        disabled
                        label={t('令牌分组')}
                        style={{ width: '100%' }}
                      />
                    )}
                  </Col>
                  <Col
                    span={24}
                    style={{
                      display: values.group === 'auto' ? 'block' : 'none',
                    }}
                  >
                    <Form.Slot label={t('Auto 分组顺序')}>
                      <TokenAutoGroupEditor
                        value={autoGroupsForm.groups}
                        mode={autoGroupsForm.mode}
                        maxCount={autoGroupMaxCount}
                        candidateOptions={autoGroupCandidates}
                        globalOrder={autoGroupOrder}
                        onChange={({ groups: g, mode: m }) =>
                          setAutoGroupsForm({ groups: g, mode: m })
                        }
                        t={t}
                      />
                      <Text
                        type='tertiary'
                        size='small'
                        style={{ display: 'block', marginTop: 4 }}
                      >
                        {t(
                          '选择并排序该令牌依次尝试的分组；留空则继承全局 Auto 顺序',
                        )}
                      </Text>
                    </Form.Slot>
                    <Form.Switch
                      field='cross_group_retry'
                      label={t('跨分组重试')}
                      size='default'
                      extraText={t(
                        '开启后，当前分组渠道失败时会按顺序尝试下一个分组的渠道',
                      )}
                    />
                  </Col>
                  <Col xs={24} sm={24} md={24} lg={10} xl={10}>
                    <Form.DatePicker
                      field='expired_time'
                      label={t('过期时间')}
                      type='dateTime'
                      placeholder={t('请选择过期时间')}
                      rules={[
                        { required: true, message: t('请选择过期时间') },
                        {
                          asyncValidator: (_rule, value: unknown) => {
                            // 允许 -1 表示永不过期，也允许空值在必填校验时被拦截
                            if (value === -1 || !value)
                              return Promise.resolve();
                            const time =
                              value instanceof Date
                                ? value.getTime()
                                : Date.parse(
                                    typeof value === 'string' ||
                                      typeof value === 'number'
                                      ? String(value)
                                      : '',
                                  );
                            if (isNaN(time)) {
                              return Promise.reject(
                                new Error(t('过期时间格式错误！')),
                              );
                            }
                            if (time <= Date.now()) {
                              return Promise.reject(
                                new Error(t('过期时间不能早于当前时间！')),
                              );
                            }
                            return Promise.resolve();
                          },
                        },
                      ]}
                      showClear
                      style={{ width: '100%' }}
                    />
                  </Col>
                  <Col xs={24} sm={24} md={24} lg={14} xl={14}>
                    <Form.Slot label={t('过期时间快捷设置')}>
                      <Space wrap>
                        <Button
                          theme='light'
                          type='primary'
                          onClick={() => setExpiredTime(0, 0, 0, 0)}
                        >
                          {t('永不过期')}
                        </Button>
                        <Button
                          theme='light'
                          type='tertiary'
                          onClick={() => setExpiredTime(1, 0, 0, 0)}
                        >
                          {t('一个月')}
                        </Button>
                        <Button
                          theme='light'
                          type='tertiary'
                          onClick={() => setExpiredTime(0, 1, 0, 0)}
                        >
                          {t('一天')}
                        </Button>
                        <Button
                          theme='light'
                          type='tertiary'
                          onClick={() => setExpiredTime(0, 0, 1, 0)}
                        >
                          {t('一小时')}
                        </Button>
                      </Space>
                    </Form.Slot>
                  </Col>
                  {!isEdit && (
                    <Col span={24}>
                      <Form.InputNumber
                        field='tokenCount'
                        label={t('新建数量')}
                        min={1}
                        extraText={t('批量创建时会在名称后自动添加随机后缀')}
                        rules={[
                          { required: true, message: t('请输入新建数量') },
                        ]}
                        style={{ width: '100%' }}
                      />
                    </Col>
                  )}
                </Row>
              </Card>

              {/* 额度设置 */}
              <Card className='!rounded-2xl shadow-sm border-0'>
                <div className='flex items-center mb-2'>
                  <Avatar size='small' color='green' className='mr-2 shadow-md'>
                    <IconCreditCard size='default' />
                  </Avatar>
                  <div>
                    <Text className='text-lg font-medium'>{t('额度设置')}</Text>
                    <div className='text-xs text-gray-600'>
                      {t('设置令牌可用额度和数量')}
                    </div>
                  </div>
                </div>
                <Row gutter={12}>
                  <Col span={24}>
                    <Form.InputNumber
                      field='remain_amount'
                      label={t('金额')}
                      prefix={getCurrencyConfig().symbol}
                      placeholder={t('输入金额')}
                      precision={6}
                      disabled={values.unlimited_quota}
                      min={0}
                      step={0.000001}
                      onChange={(val) => {
                        const amount = val === '' || val == null ? 0 : val;
                        formApiRef.current?.setValue('remain_amount', amount);
                        formApiRef.current?.setValue(
                          'remain_quota',
                          displayAmountToQuota(amount),
                        );
                      }}
                      style={{ width: '100%' }}
                      showClear
                    />
                  </Col>
                  <Col span={24}>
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
                        field='remain_quota'
                        label={t('额度')}
                        placeholder={t('输入额度')}
                        disabled={values.unlimited_quota}
                        min={0}
                        step={500000}
                        rules={
                          values.unlimited_quota
                            ? []
                            : [{ required: true, message: t('请输入额度') }]
                        }
                        onChange={(val) => {
                          const quota = val === '' || val == null ? 0 : val;
                          formApiRef.current?.setValue('remain_quota', quota);
                          formApiRef.current?.setValue(
                            'remain_amount',
                            Number(quotaToDisplayAmount(quota).toFixed(6)),
                          );
                        }}
                        style={{ width: '100%' }}
                        showClear
                      />
                    </div>
                  </Col>
                  <Col span={24}>
                    <Form.Switch
                      field='unlimited_quota'
                      label={t('无限额度')}
                      size='default'
                      extraText={t(
                        '令牌的额度仅用于限制令牌本身的最大额度使用量，实际的使用受到账户的剩余额度限制',
                      )}
                    />
                  </Col>
                </Row>
              </Card>

              {/* 访问限制 */}
              <Card className='!rounded-2xl shadow-sm border-0'>
                <div className='flex items-center mb-2'>
                  <Avatar
                    size='small'
                    color='purple'
                    className='mr-2 shadow-md'
                  >
                    <IconLink size='default' />
                  </Avatar>
                  <div>
                    <Text className='text-lg font-medium'>{t('访问限制')}</Text>
                    <div className='text-xs text-gray-600'>
                      {t('设置令牌的访问限制')}
                    </div>
                  </div>
                </div>
                <Row gutter={12}>
                  <Col span={24}>
                    <Form.Select
                      field='model_limits'
                      label={t('模型限制列表')}
                      placeholder={t(
                        '请选择该令牌支持的模型，留空支持所有模型',
                      )}
                      multiple
                      optionList={models}
                      extraText={t('非必要，不建议启用模型限制')}
                      filter={(input, option) =>
                        selectFilter(input, {
                          value: option.value,
                          label:
                            typeof option.label === 'string'
                              ? option.label
                              : '',
                        })
                      }
                      autoClearSearchValue={false}
                      searchPosition='dropdown'
                      showClear
                      style={{ width: '100%' }}
                    />
                  </Col>
                  <Col span={24}>
                    <Form.TextArea
                      field='allow_ips'
                      label={t('IP白名单（支持CIDR表达式）')}
                      placeholder={t('允许的IP，一行一个，不填写则不限制')}
                      autosize
                      rows={1}
                      extraText={t(
                        '请勿过度信任此功能，IP可能被伪造，请配合nginx和cdn等网关使用',
                      )}
                      showClear
                      style={{ width: '100%' }}
                    />
                  </Col>
                </Row>
              </Card>
            </div>
          )}
        </Form>
      </Spin>
    </SideSheet>
  );
};

export default EditTokenModal;
