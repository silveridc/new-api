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
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusContext, StatusProvider } from '..';
import { initialState, reducer } from '../reducer';
import type { StatusState } from '../reducer';
import type { Status } from '../../../types/status';

function StatusConsumer(props: { status: Status }): ReactElement {
  const [state, dispatch] = useContext(StatusContext);

  return (
    <>
      <output aria-label='version'>{String(state.status?.version)}</output>
      <button onClick={() => dispatch({ type: 'set', payload: props.status })}>
        Set status
      </button>
      <button onClick={() => dispatch({ type: 'unset' })}>Unset status</button>
    </>
  );
}

describe('Status reducer', () => {
  it('replaces status on set while preserving unrelated state', () => {
    const status: Status = {
      version: 'v2',
      future_extension: { enabled: true },
    };
    const state = { status: { version: 'v1' }, marker: 'retained' };

    const next = reducer(state, { type: 'set', payload: status });

    expect(next).toEqual({ status, marker: 'retained' });
    expect(next.status).toBe(status);
    expect(state.status.version).toBe('v1');
  });

  it('clears status to undefined on unset, not null', () => {
    const state = { status: { version: 'v1' }, marker: 'retained' };

    const next = reducer(state, { type: 'unset' });

    expect(next).toEqual({ status: undefined, marker: 'retained' });
    expect(initialState.status).toBeUndefined();
  });

  it('returns the same state for an unknown action from an untyped caller', () => {
    const state: StatusState = { status: { version: 'v1' } };

    const next: unknown = Reflect.apply(reducer, undefined, [
      state,
      { type: 'unknown' },
    ]);

    expect(next).toBe(state);
  });
});

describe('StatusProvider', () => {
  it('updates tuple consumers on set and unset and accepts new status snapshots', () => {
    const view = render(
      <StatusProvider>
        <StatusConsumer status={{ version: 'v1' }} />
      </StatusProvider>,
    );
    expect(screen.getByLabelText('version')).toHaveTextContent('undefined');

    fireEvent.click(screen.getByRole('button', { name: 'Set status' }));
    expect(screen.getByLabelText('version')).toHaveTextContent('v1');

    view.rerender(
      <StatusProvider>
        <StatusConsumer status={{ version: 'v2' }} />
      </StatusProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set status' }));
    expect(screen.getByLabelText('version')).toHaveTextContent('v2');

    fireEvent.click(screen.getByRole('button', { name: 'Unset status' }));
    expect(screen.getByLabelText('version')).toHaveTextContent('undefined');
  });
});
