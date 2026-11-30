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

import React, { useEffect, useState } from 'react';
import {
  Banner,
  Button,
  Card,
  Descriptions,
  Form,
  Radio,
  Spin,
  Typography,
} from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import { API, downloadTextAsFile, showError, showSuccess } from '../../helpers';

import { readSettingsResponse, isUIDeploymentSettings } from './settingsData';
import type {
  UIDeploymentSettings,
  UIVariant,
} from '../../types/settings-components';

const { Paragraph, Text } = Typography;

// 站点级界面部署：仅管理员（role >= 10）可见，接口自身也挂 AdminAuth。
// 用户不再保存个人界面偏好；Go 根路径分发所选应用，nginx 选择只用于生成模板。
const UIDeploymentSetting = () => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [settings, setSettings] = useState<UIDeploymentSettings>({
    default_ui_variant: 'classic',
    saved_ui_variant: 'classic',
    next_ui_available: false,
    use_nginx: false,
  });
  const [selectedVariant, setSelectedVariant] = useState<UIVariant>('classic');

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await API.get('/api/ui-deployment');
      const { success, message, data } = readSettingsResponse(
        res.data,
        isUIDeploymentSettings,
      );
      if (!success) {
        showError(message);
        return;
      }
      setSettings(data);
      setSelectedVariant(data.saved_ui_variant || 'classic');
    } catch {
      showError(t('加载界面部署设置失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const saveVariant = async () => {
    if (
      loading ||
      saving ||
      settings.use_nginx ||
      selectedVariant === settings.saved_ui_variant ||
      (selectedVariant === 'next' && !settings.next_ui_available)
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await API.put('/api/ui-deployment', {
        default_ui_variant: selectedVariant,
      });
      const { success, message } = readSettingsResponse(res.data);
      if (!success) {
        showError(message);
        return;
      }
      showSuccess(t('保存成功'));
      // 必须重载整套应用，不能只更新当前旧应用中的选择态。
      window.location.assign('/');
    } catch {
      showError(t('保存失败，请重试'));
    } finally {
      setSaving(false);
    }
  };

  const downloadNginxConfig = async () => {
    setDownloading(true);
    try {
      const res = await API.get('/api/ui-deployment/nginx-config', {
        params: { variant: selectedVariant },
        responseType: 'text',
        transformResponse: [(data: unknown) => data],
        skipErrorHandler: true,
      });
      if (typeof res.data !== 'string' || res.data.trim() === '') {
        showError(t('下载失败，请重试'));
        return;
      }
      downloadTextAsFile(res.data, 'new-api-nginx.conf');
      showSuccess(t('已下载 nginx 配置文件'));
    } catch {
      showError(t('下载失败，请重试'));
    } finally {
      setDownloading(false);
    }
  };

  const variantLabel = (variant: UIVariant) =>
    variant === 'next' ? t('新版界面') : t('旧版界面');

  return (
    <Spin spinning={loading} size='large'>
      <Card style={{ marginTop: '10px' }}>
        <Form.Section text={t('界面部署')}>
          <Paragraph type='tertiary'>
            {t(
              '界面是站点级部署决策。两套界面都从 / 运行；Go 模式保存后会整页回到 / 加载所选应用。切换后请刷新其他已打开的标签页。',
            )}
          </Paragraph>
          <Descriptions
            row
            data={[
              {
                key: settings.use_nginx
                  ? t('Go 模式默认界面')
                  : t('当前生效界面'),
                value: variantLabel(settings.default_ui_variant),
              },
              {
                key: t('新版界面产物'),
                value: settings.next_ui_available
                  ? t('已打入当前二进制')
                  : t('未打入当前二进制'),
              },
              {
                key: t('前端分发方式'),
                value: settings.use_nginx
                  ? t('外部 nginx（USE_NGINX=true）')
                  : t('由 new-api 进程内置分发'),
              },
            ]}
          />
          <Radio.Group
            type='button'
            value={selectedVariant}
            onChange={(event) => {
              const value: unknown = event.target.value;
              if (value === 'classic' || value === 'next')
                setSelectedVariant(value);
            }}
            disabled={loading || saving}
            aria-label={
              settings.use_nginx ? t('Nginx 模板目标界面') : t('保存默认界面')
            }
            style={{ marginTop: '12px' }}
          >
            <Radio value='classic'>{t('旧版界面')}</Radio>
            <Radio
              value='next'
              disabled={!settings.use_nginx && !settings.next_ui_available}
            >
              {t('新版界面')}
            </Radio>
          </Radio.Group>
          {settings.use_nginx && (
            <Banner
              type='warning'
              closeIcon={null}
              description={t(
                'USE_NGINX=true 时，此处选择只决定模板目标界面，即使新版未打入二进制也可选择。不会保存或切换线上界面；应用下载的配置并 reload nginx 后才生效。',
              )}
              style={{ marginTop: '12px' }}
            />
          )}
          {!settings.use_nginx && !settings.next_ui_available && (
            <Banner
              type='info'
              closeIcon={null}
              description={t(
                '当前二进制没有打包新版界面（web/default/dist），只能使用旧版界面。请用 build-both-frontends.sh 重新构建后再切换。',
              )}
              style={{ marginTop: '12px' }}
            />
          )}
          <div style={{ marginTop: '12px' }}>
            <Button
              type='primary'
              theme='solid'
              loading={saving}
              disabled={
                loading ||
                saving ||
                settings.use_nginx ||
                selectedVariant === settings.saved_ui_variant ||
                (selectedVariant === 'next' && !settings.next_ui_available)
              }
              onClick={() => {
                void saveVariant();
              }}
            >
              {t('保存默认界面')}
            </Button>
          </div>
        </Form.Section>
      </Card>

      <Card style={{ marginTop: '10px' }}>
        <Form.Section text={t('Nginx 部署')}>
          <Paragraph type='tertiary'>
            {t(
              'USE_NGINX=true 时，nginx 从 / 提供所选界面，Go 处理网关接口。模板包含 /api、/v1、/v1beta、/pg、/mj 反代及 SSE/WebSocket 透传。',
            )}
          </Paragraph>
          <Banner
            type='warning'
            closeIcon={null}
            description={t(
              '先在上方选择模板目标界面再下载配置。替换 server_name、root、监听端口和后端地址；应用配置并 reload nginx 才会切换线上界面。',
            )}
          />
          <Paragraph type='tertiary' style={{ marginTop: '12px' }}>
            {t(
              'HTML 和无哈希的 public 文件应使用 Cache-Control: no-store。部署时清除旧 CDN 入口缓存；切换后刷新已打开的标签页。',
            )}
          </Paragraph>
          <Button
            loading={downloading}
            disabled={loading}
            onClick={() => {
              void downloadNginxConfig();
            }}
            style={{ marginTop: '12px' }}
          >
            {t('下载 nginx 配置')}
          </Button>
          <Paragraph type='tertiary' style={{ marginTop: '12px' }}>
            <Text strong>{t('部署步骤')}</Text>
          </Paragraph>
          <Paragraph type='tertiary'>
            1. {t('在仓库根目录执行 ./build-both-frontends.sh 构建两套界面。')}
            <br />
            2.{' '}
            {t(
              'nginx 的 root 指向新版 web/default/dist 或旧版 web/classic/dist；两套界面都从 / 访问。',
            )}
            <br />
            3.{' '}
            {t(
              '以 USE_NGINX=true 启动 new-api；如使用 UNIX_SOCKET_PATH，请把 upstream 指向该 socket。',
            )}
            <br />
            4.{' '}
            {t('保存下载的配置到 nginx 的 conf.d，执行 nginx -t 后 reload。')}
            <br />
            5.{' '}
            {t(
              'nginx 不在可信私网时，把 TRUSTED_PROXIES 设为 nginx 的实际地址。',
            )}
          </Paragraph>
        </Form.Section>
      </Card>
    </Spin>
  );
};

export default UIDeploymentSetting;
