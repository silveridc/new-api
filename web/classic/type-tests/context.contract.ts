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

import { expectTypeOf } from 'vitest';
import type { ComponentProps, ContextType, Dispatch, ReactNode } from 'react';
import { UserContext, UserProvider } from '../src/context/User';
import type { UserContextValue } from '../src/context/User';
import {
  initialState as initialUserState,
  reducer as userReducer,
} from '../src/context/User/reducer';
import type { UserAction, UserState } from '../src/context/User/reducer';
import { StatusContext, StatusProvider } from '../src/context/Status';
import type { StatusContextValue } from '../src/context/Status';
import {
  initialState as initialStatusState,
  reducer as statusReducer,
} from '../src/context/Status/reducer';
import type { StatusAction, StatusState } from '../src/context/Status/reducer';
import type { Profile } from '../src/types/auth';
import type { Status } from '../src/types/status';

expectTypeOf<
  ContextType<typeof UserContext>
>().toEqualTypeOf<UserContextValue>();
expectTypeOf<UserContextValue>().toEqualTypeOf<
  [state: UserState, dispatch: Dispatch<UserAction>]
>();
expectTypeOf<
  ContextType<typeof StatusContext>
>().toEqualTypeOf<StatusContextValue>();
expectTypeOf<StatusContextValue>().toEqualTypeOf<
  [state: StatusState, dispatch: Dispatch<StatusAction>]
>();
expectTypeOf<
  ComponentProps<typeof UserProvider>['children']
>().toEqualTypeOf<ReactNode>();
expectTypeOf<
  ComponentProps<typeof StatusProvider>['children']
>().toEqualTypeOf<ReactNode>();
expectTypeOf<UserState['user']>().toEqualTypeOf<Profile | undefined>();
expectTypeOf<StatusState['status']>().toEqualTypeOf<Status | undefined>();
expectTypeOf<Profile['setting']>().toBeUnknown();
expectTypeOf<Status['future_server_extension']>().toBeUnknown();

// Minimal legacy records do not become claims that authentication was validated.
userReducer(initialUserState, { type: 'login', payload: {} });
userReducer(initialUserState, { type: 'login', payload: { id: 7 } });
userReducer(initialUserState, { type: 'logout' });
statusReducer(initialStatusState, { type: 'set', payload: { version: 'v1' } });
statusReducer(initialStatusState, { type: 'unset' });

// @ts-expect-error Login requires a profile payload, not only a discriminator.
userReducer(initialUserState, { type: 'login' });
// @ts-expect-error Login payload must be a profile record, not a primitive.
userReducer(initialUserState, { type: 'login', payload: 'guest' });
// @ts-expect-error User actions do not permit arbitrary strings from typed callers.
userReducer(initialUserState, { type: 'refresh' });
// @ts-expect-error Logout has no payload in the Context action union.
userReducer(initialUserState, { type: 'logout', payload: { id: 7 } });
// @ts-expect-error Cleared user state is undefined rather than null.
userReducer({ user: null }, { type: 'logout' });
// @ts-expect-error Status set actions require a status snapshot payload.
statusReducer(initialStatusState, { type: 'set' });
// @ts-expect-error Known status fields keep their declared primitive types.
statusReducer(initialStatusState, { type: 'set', payload: { version: 123 } });
// @ts-expect-error Status actions reject unsupported typed discriminators.
statusReducer(initialStatusState, { type: 'login' });
// @ts-expect-error Cleared status state is undefined rather than null.
statusReducer({ status: null }, { type: 'unset' });
// @ts-expect-error User Provider children must be renderable React nodes.
UserProvider({ children: { unsupported: true } });
// @ts-expect-error Status Provider children must be renderable React nodes.
StatusProvider({ children: { unsupported: true } });
