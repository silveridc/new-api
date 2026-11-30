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
// Message types
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { JsonCodeEditor } from '@/components/json-code-editor'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import type { usePlaygroundDebug } from '../hooks/use-playground-debug'
import { parseDebugRequest } from '../lib/debug-request'

function DebugOutput(props: { text?: string; truncated?: boolean }) {
  const { t } = useTranslation()
  if (!props.text && !props.truncated) {
    return <p className='text-muted-foreground p-3 text-sm'>{t('No data')}</p>
  }
  return (
    <div className='bg-muted/40 min-w-0 rounded-md border'>
      {props.text && (
        <>
          <div className='flex justify-end p-1'>
            <CopyButton value={props.text} />
          </div>
          <pre tabIndex={0} className='max-h-80 overflow-auto p-3 pt-0 text-xs'>
            {props.text}
          </pre>
        </>
      )}
      {props.truncated && (
        <p className='text-muted-foreground px-3 pb-3 text-xs'>
          {t('Debug output truncated')}
        </p>
      )}
    </div>
  )
}

export function PlaygroundDebugPanel(props: {
  debug: ReturnType<typeof usePlaygroundDebug>
  getPreview: () => string
  chatBusy: boolean
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string>()
  const [invalid, setInvalid] = useState(false)
  const [tab, setTab] = useState('request')
  const debug = props.debug

  const sendCustom = () => {
    if (props.chatBusy || debug.busy) return
    const payload = parseDebugRequest(draft ?? props.getPreview())
    setInvalid(!payload)
    if (!payload) return
    setTab(payload.stream ? 'stream' : 'response')
    void debug.send(payload)
  }

  return (
    <div className='min-h-0 flex-1 overflow-auto p-4 pt-0'>
      <div className='mb-3 flex flex-wrap justify-end gap-2'>
        {debug.busy && (
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={debug.stop}
          >
            {t('Stop')}
          </Button>
        )}
        <Button type='button' size='sm' variant='ghost' onClick={debug.clear}>
          {t('Clear')}
        </Button>
      </div>
      <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
        <div className='overflow-x-auto'>
          <TabsList aria-label={t('Debug panel')}>
            <TabsTrigger value='request'>{t('Request')}</TabsTrigger>
            <TabsTrigger value='custom'>{t('Custom')}</TabsTrigger>
            <TabsTrigger value='response'>{t('Response')}</TabsTrigger>
            <TabsTrigger value='stream'>SSE</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value='request' className='space-y-3'>
          <h3 className='font-medium'>{t('Preview')}</h3>
          <DebugOutput text={props.getPreview()} />
          <h3 className='font-medium'>{t('Sent request')}</h3>
          <DebugOutput {...debug.request} />
        </TabsContent>
        <TabsContent value='custom' className='space-y-3'>
          <JsonCodeEditor
            value={draft ?? props.getPreview()}
            onChange={(value) => {
              setDraft(value)
              setInvalid(false)
            }}
            ariaLabel={t('Custom request JSON')}
            aria-invalid={invalid}
          />
          {invalid && (
            <p role='alert' className='text-destructive text-sm'>
              {t(
                'Enter a JSON object with a model, messages with roles, and an optional boolean stream field.'
              )}
            </p>
          )}
          <div className='flex justify-end gap-2'>
            <Button
              type='button'
              variant='outline'
              onClick={() => {
                setDraft(undefined)
                setInvalid(false)
              }}
            >
              {t('Reset')}
            </Button>
            <Button
              type='button'
              onClick={sendCustom}
              disabled={props.chatBusy || debug.busy}
            >
              {t('Send')}
            </Button>
          </div>
        </TabsContent>
        <TabsContent value='response'>
          {debug.busy && debug.collecting && (
            <p role='status' className='mb-2 text-sm'>
              {t('Loading')}
            </p>
          )}
          <DebugOutput {...debug.response} />
        </TabsContent>
        <TabsContent value='stream' className='space-y-2'>
          {debug.busy && debug.collecting && (
            <p role='status' className='text-sm'>
              {t('Loading')}
            </p>
          )}
          <DebugOutput
            text={debug.frames.text}
            truncated={debug.frames.truncated}
          />
          {debug.response && <DebugOutput {...debug.response} />}
        </TabsContent>
      </Tabs>
    </div>
  )
}
