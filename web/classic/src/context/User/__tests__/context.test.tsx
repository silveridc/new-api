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

import { useContext } from 'react';
import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createInstance } from 'i18next';
import {
  I18nextProvider,
  initReactI18next,
  useTranslation,
} from 'react-i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import { UserContext, UserProvider } from '..';
import { initialState, reducer } from '../reducer';
import type { UserState } from '../reducer';
import type { Profile } from '../../../types/auth';

const i18n = createInstance();

function UserConsumer(props: { profile: Profile }): ReactElement {
  const [state, dispatch] = useContext(UserContext);
  const { i18n: instance } = useTranslation();

  return (
    <>
      <output aria-label='user'>{String(state.user?.id)}</output>
      <output aria-label='language'>{instance.language}</output>
      <button
        onClick={() => dispatch({ type: 'login', payload: props.profile })}
      >
        Login
      </button>
      <button onClick={() => dispatch({ type: 'logout' })}>Logout</button>
    </>
  );
}

function renderUser(profile: Profile): ReturnType<typeof render> {
  return render(
    <I18nextProvider i18n={i18n}>
      <UserProvider>
        <UserConsumer profile={profile} />
      </UserProvider>
    </I18nextProvider>,
  );
}

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: {
      en: { translation: {} },
      'zh-CN': { translation: {} },
      'zh-TW': { translation: {} },
      fr: { translation: {} },
      ru: { translation: {} },
      ja: { translation: {} },
      vi: { translation: {} },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
});

describe('User reducer', () => {
  it('replaces the profile on login while preserving unrelated state', () => {
    const profile: Profile = { id: 7, setting: '{"language":"fr"}' };
    const state = { user: { id: 1 }, marker: 'retained' };

    const next = reducer(state, { type: 'login', payload: profile });

    expect(next).toEqual({ user: profile, marker: 'retained' });
    expect(next.user).toBe(profile);
    expect(state.user.id).toBe(1);
  });

  it('clears the profile to undefined on logout, not null', () => {
    const state = { user: { id: 7 }, marker: 'retained' };

    const next = reducer(state, { type: 'logout' });

    expect(next).toEqual({ user: undefined, marker: 'retained' });
    expect(initialState.user).toBeUndefined();
  });

  it('returns the same state when an untyped JavaScript caller sends an unknown action', () => {
    const state: UserState = { user: { id: 7 } };

    const next: unknown = Reflect.apply(reducer, undefined, [
      state,
      { type: 'unknown' },
    ]);

    expect(next).toBe(state);
  });
});

describe('UserProvider', () => {
  it('updates a tuple consumer on login and clears it to undefined on logout', () => {
    renderUser({ id: 7 });
    expect(screen.getByLabelText('user')).toHaveTextContent('undefined');

    fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    expect(screen.getByLabelText('user')).toHaveTextContent('7');

    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    expect(screen.getByLabelText('user')).toHaveTextContent('undefined');
  });

  it.each([
    ['zh_CN', 'zh-CN'],
    ['zh_Hant', 'zh-TW'],
    ['en', 'en'],
    ['fr', 'fr'],
    ['ru', 'ru'],
    ['ja', 'ja'],
    ['vi', 'vi'],
  ])(
    'normalizes %s on login, persists %s and retains language on logout',
    async (language, expected) => {
      renderUser({ id: 7, setting: JSON.stringify({ language }) });

      fireEvent.click(screen.getByRole('button', { name: 'Login' }));

      await waitFor(() => {
        expect(screen.getByLabelText('language')).toHaveTextContent(expected);
      });
      expect(localStorage.getItem('i18nextLng')).toBe(expected);

      fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
      expect(screen.getByLabelText('user')).toHaveTextContent('undefined');
      expect(screen.getByLabelText('language')).toHaveTextContent(expected);
      expect(localStorage.getItem('i18nextLng')).toBe(expected);
    },
  );

  it.each([
    undefined,
    '',
    '{invalid json',
    'null',
    '{}',
    '{"language":12}',
    '{"language":false}',
    { language: 'fr' },
    42,
  ])(
    'keeps the active language when the setting cannot supply a preference (%j)',
    (setting: unknown) => {
      localStorage.setItem('i18nextLng', 'en');
      renderUser({ id: 7, setting });

      fireEvent.click(screen.getByRole('button', { name: 'Login' }));

      expect(screen.getByLabelText('user')).toHaveTextContent('7');
      expect(screen.getByLabelText('language')).toHaveTextContent('en');
      expect(localStorage.getItem('i18nextLng')).toBe('en');
    },
  );

  it('retains JSON.parse coercion for legacy setting values', async () => {
    renderUser({
      setting: { toString: () => '{"language":"fr"}' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => {
      expect(screen.getByLabelText('language')).toHaveTextContent('fr');
    });
    expect(localStorage.getItem('i18nextLng')).toBe('fr');
  });

  it('applies an updated profile preference without remounting the Provider', async () => {
    const view = renderUser({ id: 7, setting: '{"language":"fr"}' });
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    await waitFor(() => {
      expect(screen.getByLabelText('language')).toHaveTextContent('fr');
    });

    view.rerender(
      <I18nextProvider i18n={i18n}>
        <UserProvider>
          <UserConsumer profile={{ id: 7, setting: '{"language":"ja"}' }} />
        </UserProvider>
      </I18nextProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => {
      expect(screen.getByLabelText('language')).toHaveTextContent('ja');
    });
    expect(localStorage.getItem('i18nextLng')).toBe('ja');
  });
});
