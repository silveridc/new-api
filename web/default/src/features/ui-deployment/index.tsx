/*
Copyright (C) 2023-2026 QuantumNous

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
import { useMutation, useQuery } from '@tanstack/react-query'
import { Download, MonitorCog, ServerCog } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { TitledCard } from '@/components/ui/titled-card'
import { api } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

type UIDeploymentSettings = {
  default_ui_variant: string
  saved_ui_variant: string
  next_ui_available: boolean
  use_nginx: boolean
  nginx_config_download_path: string
}

function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function UIDeployment() {
  const { t } = useTranslation()
  // nginx selections are template targets only; Go changes take effect after a full reload.
  const [pendingVariant, setPendingVariant] = useState<string | null>(null)

  const settingsQuery = useQuery({
    queryKey: ['ui-deployment'],
    queryFn: async () => {
      const res = await api.get('/api/ui-deployment')
      return requireServerSuccess(res.data)?.data as UIDeploymentSettings
    },
  })

  const saveMutation = useMutation({
    mutationFn: async (variant: string) => {
      const res = await api.put('/api/ui-deployment', {
        default_ui_variant: variant,
      })
      return requireServerSuccess(res.data)?.data as UIDeploymentSettings
    },
    onSuccess: () => {
      toast.success(t('Default interface saved'))
      // A client-side navigation would keep the old application and its assets alive.
      window.location.assign('/')
    },
    onError: (error: Error) => {
      handleServerError(error, t('Failed to save the default interface'))
    },
  })

  const downloadMutation = useMutation({
    mutationFn: async (variant: string) => {
      const res = await api.get('/api/ui-deployment/nginx-config', {
        params: { variant },
        responseType: 'text',
        transformResponse: [(data) => data],
      })
      return res.data as string
    },
    onSuccess: (text) => {
      if (typeof text !== 'string' || text.trim() === '') {
        toast.error(t('Failed to download the nginx configuration'))
        return
      }
      downloadText(text, 'new-api-nginx.conf')
      toast.success(t('nginx configuration downloaded'))
    },
    onError: (error: Error) => {
      handleServerError(error, t('Failed to download the nginx configuration'))
    },
  })

  const settings = settingsQuery.data
  const selectedVariant = pendingVariant ?? settings?.saved_ui_variant ?? ''
  const saveDisabled =
    settings?.use_nginx === true ||
    saveMutation.isPending ||
    selectedVariant === '' ||
    selectedVariant === settings?.saved_ui_variant ||
    (selectedVariant === 'next' && !settings?.next_ui_available)

  let settingsBody
  if (settingsQuery.isLoading) {
    settingsBody = (
      <p className='text-muted-foreground text-sm'>
        {t('Loading interface settings...')}
      </p>
    )
  } else if (settingsQuery.isError || !settings) {
    settingsBody = (
      <p className='text-destructive text-sm'>
        {t('Failed to load interface settings')}
      </p>
    )
  } else {
    settingsBody = (
      <>
        <div className='flex flex-wrap items-center gap-2 text-sm'>
          <span className='text-muted-foreground'>
            {t('Bundled new interface:')}
          </span>
          <Badge variant={settings.next_ui_available ? 'secondary' : 'outline'}>
            {settings.next_ui_available
              ? t('Included in this build')
              : t('Not included in this build')}
          </Badge>
          <Badge variant={settings.use_nginx ? 'secondary' : 'outline'}>
            {settings.use_nginx
              ? t('Served by nginx (USE_NGINX=true)')
              : t('Served by new-api')}
          </Badge>
        </div>
        <RadioGroup
          value={selectedVariant}
          onValueChange={(value) => setPendingVariant(value)}
          disabled={saveMutation.isPending}
          aria-label={
            settings.use_nginx
              ? t('Nginx template target')
              : t('Default interface')
          }
        >
          <div className='flex items-center gap-2'>
            <RadioGroupItem value='classic' id='ui-variant-classic' />
            <Label htmlFor='ui-variant-classic'>{t('Classic interface')}</Label>
          </div>
          <div className='flex items-center gap-2'>
            <RadioGroupItem
              value='next'
              id='ui-variant-next'
              disabled={!settings.use_nginx && !settings.next_ui_available}
            />
            <Label htmlFor='ui-variant-next'>{t('New interface')}</Label>
          </div>
        </RadioGroup>
        {settings.use_nginx && (
          <p className='text-muted-foreground text-sm'>
            {t(
              'With USE_NGINX=true, this selection only chooses the template target, even if the new interface is not bundled. It does not save or switch the live site; apply the downloaded configuration and reload nginx to take effect.'
            )}
          </p>
        )}
        {!settings.use_nginx && !settings.next_ui_available && (
          <p className='text-muted-foreground text-sm'>
            {t(
              'This binary does not bundle web/default/dist, so only the classic interface can be served. Run build-both-frontends.sh and rebuild to enable the new interface.'
            )}
          </p>
        )}
        <Button
          type='button'
          onClick={() => saveMutation.mutate(selectedVariant)}
          disabled={saveDisabled}
        >
          {saveMutation.isPending
            ? t('Saving...')
            : t('Save default interface')}
        </Button>
      </>
    )
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        <span className='inline-flex min-w-0 items-center gap-2'>
          <span className='truncate'>{t('UI & Deployment')}</span>
          <Badge variant='outline' className='shrink-0'>
            {t('Admin')}
          </Badge>
        </span>
      </SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='space-y-4'>
          <TitledCard
            title={t('Site-wide interface')}
            description={t(
              'The interface is a site-wide deployment decision. Both interfaces run at /; saving in Go mode reloads the selected application at /. Refresh other open tabs after switching.'
            )}
            icon={<MonitorCog />}
            iconTone='info'
          >
            <div className='space-y-4'>{settingsBody}</div>
          </TitledCard>

          <TitledCard
            title={t('Nginx deployment')}
            description={t(
              'With USE_NGINX=true, nginx serves the selected interface at / and Go handles the gateway. The template proxies /api, /v1, /v1beta, /pg and /mj, including SSE and WebSockets.'
            )}
            icon={<ServerCog />}
            iconTone='neutral'
          >
            <div className='space-y-4'>
              <p className='text-muted-foreground text-sm'>
                {t(
                  'Choose a template target above, then download its configuration. Replace server_name, root, the listen port and the backend address; apply it and reload nginx to switch the live interface.'
                )}
              </p>
              <p className='text-muted-foreground text-sm'>
                {t(
                  'Serve HTML and non-hashed public files with Cache-Control: no-store. Clear old CDN entry caches when deploying; refresh open tabs after switching.'
                )}
              </p>
              <Button
                type='button'
                variant='outline'
                onClick={() => downloadMutation.mutate(selectedVariant)}
                disabled={downloadMutation.isPending || selectedVariant === ''}
              >
                <Download className='size-4' />
                {downloadMutation.isPending
                  ? t('Preparing...')
                  : t('Download nginx configuration')}
              </Button>
              <ol className='text-muted-foreground list-decimal space-y-1 pl-5 text-sm'>
                <li>
                  {t('Run ./build-both-frontends.sh to build both interfaces.')}
                </li>
                <li>
                  {t(
                    'Set nginx root to web/default/dist for the new interface or web/classic/dist for classic; both serve at /.'
                  )}
                </li>
                <li>
                  {t(
                    'Start new-api with USE_NGINX=true. Point the upstream at UNIX_SOCKET_PATH when the process listens on a unix socket.'
                  )}
                </li>
                <li>
                  {t(
                    'Save the download under the nginx conf.d directory, run nginx -t, then reload.'
                  )}
                </li>
                <li>
                  {t(
                    'When nginx is not on a trusted private network, set TRUSTED_PROXIES to the nginx address.'
                  )}
                </li>
              </ol>
            </div>
          </TitledCard>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
