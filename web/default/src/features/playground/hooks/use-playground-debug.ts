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
import { useCallback, useEffect, useRef, useState } from 'react'

import { sendChatCompletion } from '../api'
import { parseRequestErrorDetails } from '../lib'
import {
  appendDebugFrame,
  captureDebugJson,
  emptyDebugStream,
} from '../lib/debug-request'
import type { PlaygroundRequest } from '../types'
import { useStreamRequest } from './use-stream-request'

export function usePlaygroundDebug() {
  const [open, setOpen] = useState(false)
  const [request, setRequest] = useState<ReturnType<typeof captureDebugJson>>()
  const [response, setResponse] =
    useState<ReturnType<typeof captureDebugJson>>()
  const [frames, setFrames] = useState(emptyDebugStream)
  const [busy, setBusy] = useState(false)
  const [collecting, setCollecting] = useState(false)
  const active = useRef(false)
  const custom = useRef<AbortController | null>(null)
  const { sendStreamRequest, stopStream } = useStreamRequest()

  const clear = useCallback(() => {
    active.current = false
    setCollecting(false)
    setRequest(undefined)
    setResponse(undefined)
    setFrames(emptyDebugStream)
  }, [])

  const stop = useCallback(() => {
    custom.current?.abort()
    custom.current = null
    stopStream()
    setBusy(false)
  }, [stopStream])

  const changeOpen = (next: boolean) => {
    if (!next) {
      stop()
      clear()
    }
    setOpen(next)
  }

  useEffect(() => () => custom.current?.abort(), [])

  const onRequest = useCallback(
    (payload: PlaygroundRequest) => {
      active.current = open
      if (!open) return
      setCollecting(true)
      setRequest(captureDebugJson(payload))
      setResponse(undefined)
      setFrames(emptyDebugStream)
    },
    [open]
  )

  const onResponse = useCallback((value: unknown) => {
    if (active.current) setResponse(captureDebugJson(value))
  }, [])

  const onFrame = useCallback((data: string) => {
    if (active.current) {
      setFrames((previous) => appendDebugFrame(previous, data))
    }
  }, [])

  const send = async (payload: PlaygroundRequest) => {
    if (custom.current || !open) return
    const controller = new AbortController()
    custom.current = controller
    setBusy(true)
    onRequest(payload)
    const finish = () => {
      if (custom.current !== controller) return
      custom.current = null
      setBusy(false)
    }
    const fail = (error: string, code?: string) => {
      if (custom.current !== controller) return
      onResponse({ error, code })
      finish()
    }
    try {
      if (payload.stream) {
        await sendStreamRequest(payload, () => undefined, finish, fail, onFrame)
      } else {
        const value = await sendChatCompletion(payload, controller.signal)
        if (custom.current !== controller) return
        onResponse(value)
        finish()
      }
    } catch (error) {
      const { errorMessage, errorCode } = parseRequestErrorDetails(error)
      fail(errorMessage, errorCode)
    }
  }

  return {
    open,
    changeOpen,
    collecting,
    request,
    response,
    frames,
    busy,
    stop,
    send,
    clear,
    onRequest,
    onResponse,
    onFrame,
  }
}
