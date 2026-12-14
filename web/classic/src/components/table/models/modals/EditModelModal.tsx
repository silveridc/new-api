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

import { useState, useEffect, useRef, useMemo } from 'react';
import JSONEditor from '../../../common/ui/JSONEditor';
import {
  Banner,
  SideSheet,
  Form,
  Button,
  Space,
  Spin,
  Typography,
  Card,
  Tag,
  Avatar,
  Col,
  Row,
} from '@douyinfe/semi-ui';
import { Save, X, FileText } from 'lucide-react';
import { IconAlertTriangle, IconLink } from '@douyinfe/semi-icons';
import { API, showError, showSuccess } from '../../../../helpers';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '../../../../hooks/common/useIsMobile';
import {
  buildModelRequestPolicy,
  getModelRequestPolicyFormValues,
  validateUserAgentKeywords,
} from './modelRequestPolicy';

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { Vendor } from '../../../../services/vendors';
import type {
  EditingModel,
  ModelFormValues,
  ModelMutationDTO,
  PrefillGroupDTO,
} from '../../../../types/models-tokens';
import {
  readDomainResponse,
  isModelMetadataDTO,
  isVendorDTO,
  isPrefillGroupDTO,
  isDomainRecord,
  isStringArray,
  domainErrorMessage,
} from '../../../../types/models-tokens';
import { readDomainList } from '../../../../types/users-payments';
interface EditModelModalProps {
  editingModel: EditingModel;
  visiable: boolean;
  handleClose: () => void;
  refresh: () => void | Promise<void>;
}

const { Text, Title } = Typography;

const getInitValues = (modelName: string): ModelFormValues => ({
  model_name: modelName,
  description: '',
  icon: '',
  tags: [],
  vendor_id: undefined,
  vendor: '',
  vendor_icon: '',
  endpoints: '',
  name_rule: modelName ? 0 : undefined, // 通过未配置模型过来的固定为精确匹配
  status: true,
  sync_official: true,
  ...getModelRequestPolicyFormValues(),
});

// Example endpoint template for quick fill
const ENDPOINT_TEMPLATE = {
  openai: { path: '/v1/chat/completions', method: 'POST' },
  'openai-response': { path: '/v1/responses', method: 'POST' },
  'openai-response-compact': { path: '/v1/responses/compact', method: 'POST' },
  anthropic: { path: '/v1/messages', method: 'POST' },
  gemini: { path: '/v1beta/models/{model}:generateContent', method: 'POST' },
  'jina-rerank': { path: '/v1/rerank', method: 'POST' },
  'image-generation': { path: '/v1/images/generations', method: 'POST' },
};

const nameRuleOptions = [
  { label: '精确名称匹配', value: 0 },
  { label: '前缀名称匹配', value: 1 },
  { label: '包含名称匹配', value: 2 },
  { label: '后缀名称匹配', value: 3 },
];

const EditModelModal = (props: EditModelModalProps) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [loadedModelId, setLoadedModelId] = useState<number | undefined>(
    undefined,
  );
  const isMobile = useIsMobile();
  const formApiRef = useRef<FormApi<ModelFormValues> | null>(null);
  const initialPolicyRef = useRef('{}');
  const clearPolicyRef = useRef(false);
  const modelId = props.editingModel?.id;
  const modelName = props.editingModel?.model_name || '';
  const isEdit = modelId !== undefined;
  const placement = useMemo(() => (isEdit ? 'right' : 'left'), [isEdit]);
  const canSubmit = !loading && (!isEdit || loadedModelId === modelId);

  // 供应商列表
  const [vendors, setVendors] = useState<Vendor[]>([]);

  // 预填组（标签、端点）
  const [tagGroups, setTagGroups] = useState<PrefillGroupDTO[]>([]);
  const [endpointGroups, setEndpointGroups] = useState<PrefillGroupDTO[]>([]);

  // 获取供应商列表
  const fetchVendors = async () => {
    try {
      const res = await API.get('/api/vendors/?page_size=1000'); // 获取全部供应商
      const body = readDomainResponse(res.data);
      if (body.success) {
        setVendors(
          readDomainList(
            isDomainRecord(body.data) ? body.data.items : body.data,
            isVendorDTO,
          ),
        );
      }
    } catch (_error) {
      // ignore
    }
  };

  // 获取预填组（标签、端点）
  const fetchPrefillGroups = async () => {
    try {
      const [tagRes, endpointRes] = await Promise.all([
        API.get('/api/prefill_group?type=tag'),
        API.get('/api/prefill_group?type=endpoint'),
      ]);
      const tagBody = readDomainResponse(tagRes.data);
      const endpointBody = readDomainResponse(endpointRes.data);
      if (tagBody.success) {
        setTagGroups(readDomainList(tagBody.data, isPrefillGroupDTO));
      }
      if (endpointBody.success) {
        setEndpointGroups(readDomainList(endpointBody.data, isPrefillGroupDTO));
      }
    } catch (_error) {
      // ignore
    }
  };

  useEffect(() => {
    if (props.visiable) {
      void fetchVendors();
      void fetchPrefillGroups();
    }
  }, [props.visiable]);

  const handleCancel = () => {
    props.handleClose();
  };

  useEffect(() => {
    let cancelled = false;
    const formApi = formApiRef.current;
    const defaults = getInitValues(modelName);
    formApi?.reset();
    formApi?.setValues(defaults);
    initialPolicyRef.current = '{}';
    clearPolicyRef.current = false;
    setLoadedModelId(undefined);
    setLoading(Boolean(props.visiable && isEdit));
    if (!props.visiable || !isEdit) {
      return undefined;
    }
    const loadModel = async () => {
      try {
        const res = await API.get(`/api/models/${modelId}`);
        if (cancelled) return;
        const { success, message, data } = readDomainResponse(res.data);
        if (!success) {
          showError(message);
          return;
        }
        if (!isModelMetadataDTO(data))
          throw new Error('Invalid model metadata');
        const { request_policy: storedPolicy, ...modelData } = data;
        const policyValues = getModelRequestPolicyFormValues(storedPolicy);
        initialPolicyRef.current = JSON.stringify(
          buildModelRequestPolicy(
            policyValues.request_policy_mode,
            policyValues.request_policy_keywords,
            policyValues.request_policy_blocked_protocols,
            policyValues.request_policy_pseudo_non_stream,
          ),
        );
        formApi?.setValues({
          ...defaults,
          ...modelData,
          tags: (data.tags || '').split(',').filter(Boolean),
          endpoints: data.endpoints || '',
          status: data.status === 1,
          sync_official: (data.sync_official ?? 1) === 1,
          ...policyValues,
        });
        setLoadedModelId(modelId);
      } catch {
        if (!cancelled) showError(t('加载模型信息失败'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadModel();
    return () => {
      cancelled = true;
    };
  }, [props.visiable, isEdit, modelId, modelName]);

  const clearRequestPolicy = () => {
    const formApi = formApiRef.current;
    const defaults = getModelRequestPolicyFormValues();
    formApi?.setValue('request_policy_mode', defaults.request_policy_mode);
    formApi?.setValue(
      'request_policy_keywords',
      defaults.request_policy_keywords,
    );
    formApi?.setValue(
      'request_policy_blocked_protocols',
      defaults.request_policy_blocked_protocols,
    );
    formApi?.setValue(
      'request_policy_pseudo_non_stream',
      defaults.request_policy_pseudo_non_stream,
    );
    for (const field of [
      'request_policy_mode',
      'request_policy_keywords',
      'request_policy_blocked_protocols',
      'request_policy_pseudo_non_stream',
    ] as const)
      formApi?.setError(field, undefined);
    clearPolicyRef.current = true;
  };

  const submit = async (values: ModelFormValues) => {
    if (!canSubmit) return;
    const {
      request_policy: _storedPolicy,
      request_policy_mode: mode,
      request_policy_keywords: keywordText,
      request_policy_blocked_protocols: blockedProtocols,
      request_policy_pseudo_non_stream: pseudoNonStream,
      ...modelValues
    } = values;
    const requestPolicy = buildModelRequestPolicy(
      mode,
      keywordText,
      blockedProtocols,
      pseudoNonStream,
    );
    const updatePolicy =
      clearPolicyRef.current ||
      JSON.stringify(requestPolicy) !== initialPolicyRef.current;

    setLoading(true);
    try {
      const submitData: ModelMutationDTO = {
        ...modelValues,
        tags: Array.isArray(values.tags) ? values.tags.join(',') : values.tags,
        endpoints: values.endpoints || '',
        status: values.status ? 1 : 0,
        sync_official: values.sync_official ? 1 : 0,
      };
      if (updatePolicy) {
        submitData.request_policy = requestPolicy;
      }

      if (isEdit) {
        submitData.id = modelId;
        const res = await API.put('/api/models/', submitData);
        const { success, message } = readDomainResponse(res.data);
        if (success) {
          showSuccess(t('模型更新成功！'));
          void props.refresh();
          props.handleClose();
        } else {
          showError(t(message));
        }
      } else {
        const res = await API.post('/api/models/', submitData);
        const { success, message } = readDomainResponse(res.data);
        if (success) {
          showSuccess(t('模型创建成功！'));
          void props.refresh();
          props.handleClose();
        } else {
          showError(t(message));
        }
      }
    } catch (error) {
      const message = domainErrorMessage(error);
      showError(message ? t(message) : t('操作失败'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SideSheet
      placement={placement}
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
            {isEdit ? t('更新模型信息') : t('创建新的模型')}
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
              icon={<Save size={16} />}
              loading={loading}
              disabled={!canSubmit}
            >
              {t('提交')}
            </Button>
            <Button
              theme='light'
              className='!rounded-lg'
              type='primary'
              onClick={handleCancel}
              icon={<X size={16} />}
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
        <Form<ModelFormValues>
          key={modelId ?? 'new'}
          initValues={getInitValues(modelName)}
          getFormApi={(api) => (formApiRef.current = api)}
          onSubmit={(values) => {
            void submit(values);
          }}
        >
          {({ values }) => (
            <div className='p-2 space-y-3'>
              {/* 基本信息 */}
              <Card className='!rounded-2xl shadow-sm border-0'>
                <div className='flex items-center mb-2'>
                  <Avatar size='small' color='green' className='mr-2 shadow-md'>
                    <FileText size={16} />
                  </Avatar>
                  <div>
                    <Text className='text-lg font-medium'>{t('基本信息')}</Text>
                    <div className='text-xs text-gray-600'>
                      {t('设置模型的基本信息')}
                    </div>
                  </div>
                </div>
                <Row gutter={12}>
                  <Col span={24}>
                    <Form.Input
                      field='model_name'
                      label={t('模型名称')}
                      placeholder={t('请输入模型名称，如：gpt-4')}
                      rules={[{ required: true, message: t('请输入模型名称') }]}
                      showClear
                    />
                  </Col>

                  <Col span={24}>
                    <Form.Select
                      field='name_rule'
                      label={t('名称匹配类型')}
                      placeholder={t('请选择名称匹配类型')}
                      optionList={nameRuleOptions.map((o) => ({
                        label: t(o.label),
                        value: o.value,
                      }))}
                      rules={[
                        { required: true, message: t('请选择名称匹配类型') },
                      ]}
                      extraText={t(
                        '根据模型名称和匹配规则查找模型元数据，优先级：精确 > 前缀 > 后缀 > 包含',
                      )}
                      style={{ width: '100%' }}
                    />
                  </Col>

                  <Col span={24}>
                    <Form.Input
                      field='icon'
                      label={t('模型图标')}
                      placeholder={t('请输入图标名称')}
                      extraText={
                        <span>
                          {t(
                            "图标使用@lobehub/icons库，如：OpenAI、Claude.Color，支持链式参数：OpenAI.Avatar.type={'platform'}、OpenRouter.Avatar.shape={'square'}，查询所有可用图标请 ",
                          )}
                          <Typography.Text
                            link={{
                              href: 'https://icons.lobehub.com/components/lobe-hub',
                              target: '_blank',
                            }}
                            icon={<IconLink />}
                            underline
                          >
                            {t('请点击我')}
                          </Typography.Text>
                        </span>
                      }
                      showClear
                    />
                  </Col>

                  <Col span={24}>
                    <Form.TextArea
                      field='description'
                      label={t('描述')}
                      placeholder={t('请输入模型描述')}
                      rows={3}
                      showClear
                    />
                  </Col>
                  <Col span={24}>
                    <Form.TagInput
                      field='tags'
                      label={t('标签')}
                      placeholder={t('输入标签或使用","分隔多个标签')}
                      addOnBlur
                      showClear
                      onChange={(newTags) => {
                        if (!formApiRef.current) return;
                        const normalize = (tags: string[]) => {
                          if (!Array.isArray(tags)) return [];
                          return [
                            ...new Set(
                              tags.flatMap((tag) =>
                                tag
                                  .split(',')
                                  .map((t) => t.trim())
                                  .filter(Boolean),
                              ),
                            ),
                          ];
                        };
                        const normalized = normalize(newTags);
                        formApiRef.current.setValue('tags', normalized);
                      }}
                      style={{ width: '100%' }}
                      {...(tagGroups.length > 0 && {
                        extraText: (
                          <Space wrap>
                            {tagGroups.map((group) => (
                              <Button
                                key={group.id}
                                size='small'
                                type='primary'
                                onClick={() => {
                                  if (formApiRef.current) {
                                    const currentTags =
                                      formApiRef.current.getValue('tags') || [];
                                    const newTags = [
                                      ...currentTags,
                                      ...(isStringArray(group.items)
                                        ? group.items
                                        : []),
                                    ];
                                    const uniqueTags = [...new Set(newTags)];
                                    formApiRef.current.setValue(
                                      'tags',
                                      uniqueTags,
                                    );
                                  }
                                }}
                              >
                                {group.name}
                              </Button>
                            ))}
                          </Space>
                        ),
                      })}
                    />
                  </Col>
                  <Col span={24}>
                    <Form.Select
                      field='vendor_id'
                      label={t('供应商')}
                      placeholder={t('选择模型供应商')}
                      optionList={vendors.map((v) => ({
                        label: v.name,
                        value: v.id,
                      }))}
                      filter
                      showClear
                      onChange={(value) => {
                        const vendorInfo = vendors.find((v) => v.id === value);
                        if (vendorInfo && formApiRef.current) {
                          formApiRef.current.setValue(
                            'vendor',
                            vendorInfo.name,
                          );
                        }
                      }}
                      style={{ width: '100%' }}
                    />
                  </Col>
                  <Col span={24}>
                    <Banner
                      type='warning'
                      closeIcon={null}
                      icon={
                        <IconAlertTriangle
                          size='large'
                          style={{ color: 'var(--semi-color-warning)' }}
                        />
                      }
                      description={t(
                        '模型广场的目录字段仅用于展示，不影响实际调用或路由；模型请求限制适用于所有渠道中该模型的入站请求。',
                      )}
                      style={{ marginBottom: 12 }}
                    />
                    <JSONEditor
                      field='endpoints'
                      label={t('在模型广场向用户展示的端点')}
                      placeholder={
                        '{\n  "openai": {"path": "/v1/chat/completions", "method": "POST"}\n}'
                      }
                      value={values.endpoints}
                      onChange={(val) =>
                        formApiRef.current?.setValue('endpoints', val)
                      }
                      formApi={formApiRef.current}
                      editorType='object'
                      template={ENDPOINT_TEMPLATE}
                      templateLabel={t('填入模板')}
                      extraText={t('留空则使用默认端点；支持 {path, method}')}
                      extraFooter={
                        endpointGroups.length > 0 && (
                          <Space wrap>
                            {endpointGroups.map((group) => (
                              <Button
                                key={group.id}
                                size='small'
                                type='primary'
                                onClick={() => {
                                  try {
                                    const current =
                                      formApiRef.current?.getValue(
                                        'endpoints',
                                      ) || '';
                                    let base: Record<string, unknown> = {};
                                    if (current && current.trim()) {
                                      const parsed: unknown =
                                        JSON.parse(current);
                                      if (isDomainRecord(parsed)) base = parsed;
                                    }
                                    const groupObj: unknown =
                                      typeof group.items === 'string'
                                        ? (JSON.parse(
                                            group.items || '{}',
                                          ) as unknown)
                                        : group.items;
                                    const merged = {
                                      ...base,
                                      ...(isDomainRecord(groupObj)
                                        ? groupObj
                                        : {}),
                                    };
                                    formApiRef.current?.setValue(
                                      'endpoints',
                                      JSON.stringify(merged, null, 2),
                                    );
                                  } catch (_e) {
                                    try {
                                      const groupObj: unknown =
                                        typeof group.items === 'string'
                                          ? JSON.parse(group.items || '{}')
                                          : group.items || {};
                                      formApiRef.current?.setValue(
                                        'endpoints',
                                        JSON.stringify(groupObj, null, 2),
                                      );
                                    } catch {}
                                  }
                                }}
                              >
                                {group.name}
                              </Button>
                            ))}
                          </Space>
                        )
                      }
                    />
                  </Col>
                  <Col span={24}>
                    <Form.Switch
                      field='sync_official'
                      label={t('参与官方同步')}
                      extraText={t(
                        '关闭后，此模型将不会被“同步官方”自动覆盖或创建',
                      )}
                    />
                  </Col>
                  <Col span={24}>
                    <Form.Switch field='status' label={t('状态')} />
                  </Col>
                </Row>
              </Card>

              <Card className='!rounded-2xl shadow-sm border-0'>
                <Title heading={5}>{t('模型请求限制')}</Title>
                <Text type='tertiary' size='small'>
                  {t('此处的限制对所有渠道生效，按模型名称匹配规则应用。')}
                </Text>
                <Form.Select
                  field='request_policy_mode'
                  label={t('User-Agent 匹配模式')}
                  optionList={[
                    { value: 'off', label: t('不限制') },
                    { value: 'allowlist', label: t('白名单') },
                    { value: 'denylist', label: t('黑名单') },
                  ]}
                  style={{ width: '100%' }}
                  extraText={t(
                    '白名单仅允许匹配的请求（空 User-Agent 也会被拒绝），黑名单仅拒绝匹配的请求。',
                  )}
                />
                <Form.TextArea
                  field='request_policy_keywords'
                  label={t('User-Agent 关键词（每行一个）')}
                  rows={3}
                  disabled={values.request_policy_mode === 'off'}
                  showClear
                  validate={(
                    text: unknown,
                    formValues: Record<string, unknown>,
                  ) => {
                    const mode = formValues.request_policy_mode;
                    return (
                      validateUserAgentKeywords(
                        mode === 'allowlist' || mode === 'denylist'
                          ? mode
                          : 'off',
                        typeof text === 'string' ? text : '',
                        t,
                      ) ?? ''
                    );
                  }}
                  extraText={t(
                    '任意关键词作为子串命中即匹配，不区分大小写。最多 32 个关键词，每个最多 256 个字符。',
                  )}
                />
                <Form.Select
                  field='request_policy_blocked_protocols'
                  label={t('禁止的请求协议')}
                  placeholder={t('选择需要禁止的协议')}
                  optionList={[
                    { value: 'completions', label: t('Chat Completions') },
                    { value: 'messages', label: t('Messages') },
                    { value: 'responses', label: t('Responses') },
                  ]}
                  multiple
                  showClear
                  style={{ width: '100%' }}
                  extraText={t('仅拒绝选中的入口协议，其他协议不受此项限制。')}
                />
                <Form.Switch
                  field='request_policy_pseudo_non_stream'
                  label={t('Pseudo non-streaming')}
                  aria-label={t('Pseudo non-streaming')}
                  extraText={t(
                    'For non-streaming HTTP requests to Chat Completions, Responses, or Claude Messages, the gateway requests a stream from the upstream provider and returns a single JSON response once complete. Client streaming requests and raw passthrough are unaffected.',
                  )}
                />
                <Button
                  htmlType='button'
                  theme='borderless'
                  type='tertiary'
                  onClick={clearRequestPolicy}
                >
                  {t('清除模型请求限制')}
                </Button>
              </Card>
            </div>
          )}
        </Form>
      </Spin>
    </SideSheet>
  );
};

export default EditModelModal;
