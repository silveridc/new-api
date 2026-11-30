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

import { useContext, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar, Button, Card, Typography } from '@douyinfe/semi-ui';
import { UserContext } from '../../../../context/User';
import {
  API,
  setUserData,
  showError,
  showSuccess,
  stringToColor,
} from '../../../../helpers';
import {
  getUserAvatarSource,
  prepareAvatarUpload,
} from '../../../../helpers/avatar';
import {
  isSettingsRecord,
  readSettingsResponse,
  settingsErrorMessage,
} from '../../settingsData';

export default function AvatarSetting() {
  const { t } = useTranslation();
  const [userState, dispatch] = useContext(UserContext);
  const latestUser = useRef(userState.user);
  latestUser.current = userState.user;
  const inputId = useId();
  const helpId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const userId = userState.user?.id;
  const username =
    typeof userState.user?.username === 'string' ? userState.user.username : '';
  const avatar = getUserAvatarSource(userState.user?.avatar);

  useEffect(() => {
    setFile(null);
    setError('');
  }, [userId]);

  useEffect(() => {
    if (!file) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const save = async (reset: boolean) => {
    if (saving || (!reset && !file)) return;
    setSaving(true);
    setError('');
    const requestedUserId = userId;
    try {
      const upload = !reset && file ? await prepareAvatarUpload(file) : null;
      if (latestUser.current?.id !== requestedUserId) return;
      const response = upload
        ? await API.put('/api/user/self/avatar', upload, {
            headers: {
              'Content-Type': upload.type || 'application/octet-stream',
            },
          })
        : await API.delete('/api/user/self/avatar');
      const result = readSettingsResponse(
        response.data,
        (value): value is { avatar: string } =>
          isSettingsRecord(value) &&
          typeof value.avatar === 'string' &&
          (value.avatar === '' ||
            getUserAvatarSource(value.avatar) !== undefined),
      );
      if (!result.success)
        throw new Error(result.message || 'Failed to save avatar.');
      const current = latestUser.current;
      if (current?.id !== requestedUserId || !current) return;
      const updated = { ...current, avatar: result.data.avatar };
      dispatch({ type: 'login', payload: updated });
      setUserData(updated);
      setFile(null);
      showSuccess(t('Avatar updated.'));
    } catch (cause) {
      if (latestUser.current?.id !== requestedUserId) return;
      const message = t(
        settingsErrorMessage(cause, 'Failed to save avatar.', true),
      );
      setError(message);
      showError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className='!rounded-2xl mt-4' title={t('Profile photo')}>
      <div className='flex flex-col gap-4 sm:flex-row sm:items-center'>
        <Avatar
          size='large'
          src={preview || avatar}
          alt={t('Avatar preview')}
          color={stringToColor(username)}
        >
          {username.slice(0, 2).toUpperCase() || '?'}
        </Avatar>
        <div className='min-w-0 space-y-3'>
          <Typography.Text id={helpId} type='tertiary'>
            {t(
              'JPG, PNG or WebP. Images over 10 MB are compressed before upload. Avatars are cropped to a square.',
            )}
          </Typography.Text>
          <label htmlFor={inputId} className='sr-only'>
            {t('Choose avatar')}
          </label>
          <input
            ref={input}
            id={inputId}
            type='file'
            accept='image/jpeg,image/png,image/webp'
            className='sr-only'
            aria-describedby={helpId}
            disabled={saving}
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!selected) return;
              setError('');
              if (
                !['image/jpeg', 'image/png', 'image/webp'].includes(
                  selected.type,
                )
              ) {
                setError(t('Please choose a valid JPG, PNG or WebP image.'));
                return;
              }
              setFile(selected);
            }}
          />
          <div className='flex flex-wrap gap-2'>
            <Button disabled={saving} onClick={() => input.current?.click()}>
              {t('Choose avatar')}
            </Button>
            {file && (
              <>
                <Button
                  theme='solid'
                  disabled={saving}
                  loading={saving}
                  onClick={() => void save(false)}
                >
                  {t('Save avatar')}
                </Button>
                <Button
                  disabled={saving}
                  onClick={() => {
                    setFile(null);
                    setError('');
                  }}
                >
                  {t('Cancel')}
                </Button>
              </>
            )}
            <Button
              disabled={saving || !avatar}
              onClick={() => void save(true)}
            >
              {t('Restore default avatar')}
            </Button>
          </div>
          {error && (
            <p role='alert' className='text-red-600'>
              {error}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
