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

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { get, put, verify, originalCanvas } = vi.hoisted(() => {
  const originalCanvas = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext',
  );
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),
    }),
  });
  return { get: vi.fn(), put: vi.fn(), verify: vi.fn(), originalCanvas };
});
afterAll(() => {
  if (originalCanvas)
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      'getContext',
      originalCanvas,
    );
});

vi.mock('../../../../../helpers', () => ({
  API: { get, put },
  requestVerification: verify,
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
}));

import TwoFASetting from '../TwoFASetting';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { beforeAll } from 'vitest';
beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'zh-CN',
    fallbackLng: 'zh-CN',
    resources: { 'zh-CN': { translation: {} } },
  });
});
const translate = i18next.t;

describe('login verification switches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue({
      data: {
        success: true,
        data: {
          enabled: true,
          locked: false,
          backup_codes_remaining: 8,
          login_methods: ['password', 'oauth:github'],
          skip_methods: ['oauth:github'],
        },
      },
    });
    put.mockResolvedValue({
      data: { success: true, data: { skip_methods: ['password'] } },
    });
  });

  it('shows on/off switches and saves the selected methods through the existing security proof', async () => {
    verify.mockResolvedValueOnce({ proof_token: 'operation-proof' });
    render(<TwoFASetting t={translate} />);
    const password = await screen.findByRole('switch', { name: '密码登录' });
    const github = screen.getByRole('switch', { name: 'github 登录' });
    expect(password).toBeChecked();
    expect(github).not.toBeChecked();
    fireEvent.click(password);
    fireEvent.click(github);
    expect(password).not.toBeChecked();
    expect(github).toBeChecked();
    expect(put).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '保存登录验证方式' }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/api/user/2fa/login_methods',
        { skip_methods: ['password'] },
        {
          headers: { 'X-Security-Proof': 'operation-proof' },
          singleUseAuthorization: true,
        },
      ),
    );
    expect(verify).toHaveBeenCalledWith({ scope: '2fa.login_methods' });
  });

  it('does not submit a policy change when verification is cancelled', async () => {
    verify.mockResolvedValueOnce(null);
    render(<TwoFASetting t={translate} />);
    fireEvent.click(await screen.findByRole('switch', { name: '密码登录' }));
    fireEvent.click(screen.getByRole('button', { name: '保存登录验证方式' }));
    await waitFor(() => expect(verify).toHaveBeenCalled());
    expect(put).not.toHaveBeenCalled();
  });
});
