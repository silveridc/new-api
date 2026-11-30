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

import React, { useEffect } from 'react';
import type { Dispatch, ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { reducer, initialState } from './reducer';
import type { UserAction, UserState } from './reducer';
import { normalizeLanguage } from '../../i18n/language';

export type UserContextValue = [
  state: UserState,
  dispatch: Dispatch<UserAction>,
];

type UserProviderProps = { children?: ReactNode };

// All application consumers are nested under UserProvider in src/index.jsx.
// Keep the default dispatch inert, but match the tuple exposed by the Provider.
export const UserContext = React.createContext<UserContextValue>([
  initialState,
  () => null,
]);

export const UserProvider = (props: UserProviderProps): ReactElement => {
  const [state, dispatch] = React.useReducer(reducer, initialState);
  const { i18n } = useTranslation();

  // Sync language preference when user data is loaded
  useEffect(() => {
    if (state.user?.setting) {
      try {
        // The assertion only admits JSON.parse's existing runtime coercion;
        // neither the legacy setting nor the parsed data is trusted as a DTO.
        const settings: unknown = JSON.parse(state.user.setting as string);
        if (
          settings === null ||
          typeof settings !== 'object' ||
          !('language' in settings)
        ) {
          return;
        }
        const language = settings.language;
        // Falsy legacy settings were returned unchanged by normalizeLanguage;
        // truthy non-strings threw and were ignored by this surrounding catch.
        if (typeof language !== 'string') return;
        const normalizedLanguage = normalizeLanguage(language);
        if (typeof normalizedLanguage !== 'string' || !normalizedLanguage) {
          return;
        }
        if (normalizedLanguage !== i18n.language) {
          void i18n.changeLanguage(normalizedLanguage);
        }
        localStorage.setItem('i18nextLng', normalizedLanguage);
      } catch {
        // Ignore parse errors
      }
    }
  }, [state.user?.setting, i18n]);

  return (
    <UserContext.Provider value={[state, dispatch]}>
      {props.children}
    </UserContext.Provider>
  );
};
