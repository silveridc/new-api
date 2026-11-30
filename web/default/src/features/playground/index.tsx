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
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/use-media-query'

import { PlaygroundChat } from './components/chat/playground-chat'
import { PlaygroundInput } from './components/input/playground-input'
import { PlaygroundDebugPanel } from './components/playground-debug-panel'
import {
  useChatHandler,
  usePlaygroundConversation,
  usePlaygroundOptions,
  usePlaygroundState,
} from './hooks'
import { usePlaygroundDebug } from './hooks/use-playground-debug'
import { buildChatCompletionPayload } from './lib'

export function Playground() {
  const { t } = useTranslation()
  const wide = useMediaQuery('(min-width: 1024px)')
  const debug = usePlaygroundDebug()
  const {
    config,
    parameterEnabled,
    messages,
    isLoadingMessages,
    models,
    groups,
    updateMessages,
    setModels,
    setGroups,
    updateConfig,
    updateParameterEnabled,
    clearMessages,
  } = usePlaygroundState()

  const { sendChat, stopGeneration, isGenerating } = useChatHandler({
    config,
    parameterEnabled,
    onMessageUpdate: updateMessages,
    onRequest: debug.onRequest,
    onResponse: debug.onResponse,
    onFrame: debug.onFrame,
  })

  const {
    editingMessageKey,
    handleSendMessage,
    handleRegenerateMessage,
    handleEditMessage,
    handleEditOpenChange,
    applyEdit,
    handleDeleteMessage,
  } = usePlaygroundConversation({
    messages,
    updateMessages,
    sendChat,
  })

  const handleClearMessages = () => {
    handleEditOpenChange(false)
    clearMessages()
  }

  const { isLoadingModels } = usePlaygroundOptions({
    currentGroup: config.group,
    currentModel: config.model,
    setGroups,
    setModels,
    updateConfig,
  })

  const preview = useMemo(
    () =>
      debug.open
        ? JSON.stringify(
            buildChatCompletionPayload(messages, config, parameterEnabled),
            null,
            2
          )
        : '',
    [debug.open, messages, config, parameterEnabled]
  )
  const panel = (
    <PlaygroundDebugPanel
      debug={debug}
      chatBusy={isGenerating}
      getPreview={() => preview}
    />
  )

  return (
    <div className='flex size-full min-h-0 overflow-hidden'>
      <div className='relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
        <div className='flex shrink-0 justify-end px-3 py-1'>
          {wide ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              aria-expanded={debug.open}
              aria-controls={debug.open ? 'playground-debug-panel' : undefined}
              onClick={() => debug.changeOpen(!debug.open)}
            >
              {t('Debug panel')}
            </Button>
          ) : (
            <Sheet open={debug.open} onOpenChange={debug.changeOpen}>
              <SheetTrigger
                render={<Button type='button' size='sm' variant='outline' />}
              >
                {t('Debug panel')}
              </SheetTrigger>
              <SheetContent className='w-full sm:max-w-lg'>
                <SheetHeader>
                  <SheetTitle>{t('Debug panel')}</SheetTitle>
                </SheetHeader>
                {debug.open && panel}
              </SheetContent>
            </Sheet>
          )}
        </div>
        {/* Full-width scroll container: scrolling works even over side whitespace */}
        <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
          <PlaygroundChat
            messages={messages}
            isLoadingMessages={isLoadingMessages}
            onRegenerateMessage={(message) => {
              if (!debug.busy) handleRegenerateMessage(message)
            }}
            onEditMessage={handleEditMessage}
            onDeleteMessage={handleDeleteMessage}
            onSelectPrompt={(...args) => {
              if (!debug.busy) handleSendMessage(...args)
            }}
            isGenerating={isGenerating || debug.busy}
            editingKey={editingMessageKey}
            onCancelEdit={handleEditOpenChange}
            onSaveEdit={(newContent) => applyEdit(newContent, false)}
            onSaveEditAndSubmit={(newContent) => {
              if (!debug.busy) applyEdit(newContent, true)
            }}
          />
        </div>

        {/* Input area: center content and constrain to the same container width */}
        <div className='mx-auto w-full max-w-4xl'>
          <PlaygroundInput
            config={config}
            disabled={isGenerating || debug.busy}
            groups={groups}
            groupValue={config.group}
            isGenerating={isGenerating}
            isModelLoading={isLoadingModels}
            modelValue={config.model}
            models={models}
            onGroupChange={(value) => updateConfig('group', value)}
            onConfigChange={updateConfig}
            onClearMessages={handleClearMessages}
            onModelChange={(value) => updateConfig('model', value)}
            onParameterEnabledChange={updateParameterEnabled}
            onStop={stopGeneration}
            onSubmit={(...args) => {
              if (!debug.busy) handleSendMessage(...args)
            }}
            parameterEnabled={parameterEnabled}
            hasMessages={messages.length > 0}
          />
        </div>
      </div>
      {wide && debug.open && (
        <aside
          id='playground-debug-panel'
          aria-label={t('Debug panel')}
          className='flex w-[min(42%,33rem)] shrink-0 flex-col border-l'
        >
          <h2 className='p-4 text-sm font-semibold'>{t('Debug panel')}</h2>
          {panel}
        </aside>
      )}
    </div>
  )
}
