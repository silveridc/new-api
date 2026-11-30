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
import { useMutation } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { TitledCard } from '@/components/ui/titled-card'
import {
  getUserAvatarFallback,
  getUserAvatarSource,
  getUserAvatarStyle,
  prepareAvatarUpload,
} from '@/lib/avatar'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import { saveUserAvatar } from '../api'
import type { UserProfile } from '../types'

type AvatarSettingProps = {
  profile: UserProfile
  onAvatarUpdate: (userId: number, avatar: string) => void
}

export function AvatarSetting(props: AvatarSettingProps) {
  const { t } = useTranslation()
  const inputId = useId()
  const helpId = useId()
  const input = useRef<HTMLInputElement>(null)
  const latestUserId = useRef(props.profile.id)
  latestUserId.current = props.profile.id
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState('')
  const avatar = getUserAvatarSource(props.profile.avatar)
  const username = props.profile.username

  useEffect(() => {
    setFile(null)
    setError('')
  }, [props.profile.id])

  useEffect(() => {
    if (!file) {
      setPreview(undefined)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const mutation = useMutation({
    mutationFn: async (variables: { file: File | null; userId: number }) => {
      const upload = variables.file
        ? await prepareAvatarUpload(variables.file)
        : null
      if (useAuthStore.getState().auth.user?.id !== variables.userId) {
        throw new Error('Failed to save avatar.')
      }
      return saveUserAvatar(upload)
    },
    meta: { errorToast: false },
    onSuccess: (savedAvatar, variables) => {
      if (latestUserId.current !== variables.userId) return
      props.onAvatarUpdate(variables.userId, savedAvatar)
      setFile(null)
      setError('')
      toast.success(t('Avatar updated.'))
    },
    onError: (cause, variables) => {
      if (latestUserId.current !== variables.userId) return
      const message = t(
        getServerErrorMessage(cause, t('Failed to save avatar.'))
      )
      setError(message)
      handleServerError(cause, undefined, { title: message })
    },
  })

  return (
    <TitledCard
      title={t('Profile photo')}
      description={t(
        'JPG, PNG or WebP. Images over 10 MB are compressed before upload. Avatars are cropped to a square.'
      )}
      disableHoverEffect
    >
      <div className='flex flex-col gap-4 sm:flex-row sm:items-center'>
        <Avatar className='size-16 shrink-0'>
          <AvatarImage src={preview || avatar} alt={t('Avatar preview')} />
          <AvatarFallback style={getUserAvatarStyle(username)}>
            {getUserAvatarFallback(username)}
          </AvatarFallback>
        </Avatar>
        <div className='min-w-0 space-y-2'>
          <label htmlFor={inputId} className='sr-only'>
            {t('Choose avatar')}
          </label>
          <span id={helpId} className='sr-only'>
            {t(
              'JPG, PNG or WebP. Images over 10 MB are compressed before upload. Avatars are cropped to a square.'
            )}
          </span>
          <input
            ref={input}
            id={inputId}
            type='file'
            accept='image/jpeg,image/png,image/webp'
            className='sr-only'
            aria-describedby={helpId}
            disabled={mutation.isPending}
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!selected) return
              setError('')
              if (
                !['image/jpeg', 'image/png', 'image/webp'].includes(
                  selected.type
                )
              ) {
                setError(t('Please choose a valid JPG, PNG or WebP image.'))
                return
              }
              setFile(selected)
            }}
          />
          <div className='flex flex-wrap gap-2'>
            <Button
              variant='outline'
              disabled={mutation.isPending}
              onClick={() => input.current?.click()}
            >
              {t('Choose avatar')}
            </Button>
            {file && (
              <>
                <Button
                  disabled={mutation.isPending}
                  onClick={() =>
                    mutation.mutate({ file, userId: props.profile.id })
                  }
                >
                  {t('Save avatar')}
                </Button>
                <Button
                  variant='outline'
                  disabled={mutation.isPending}
                  onClick={() => {
                    setFile(null)
                    setError('')
                  }}
                >
                  {t('Cancel')}
                </Button>
              </>
            )}
            <Button
              variant='ghost'
              disabled={mutation.isPending || !avatar}
              onClick={() =>
                mutation.mutate({ file: null, userId: props.profile.id })
              }
            >
              {t('Restore default avatar')}
            </Button>
          </div>
          {error && (
            <p role='alert' className='text-destructive text-sm'>
              {error}
            </p>
          )}
        </div>
      </div>
    </TitledCard>
  )
}
