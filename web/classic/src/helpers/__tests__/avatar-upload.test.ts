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
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getUserAvatarSource, prepareAvatarUpload } from '../avatar';

const limit = 10 * 1024 * 1024;

describe('avatar upload preparation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uploads a file at the limit without changing it', async () => {
    const file = new File([new Uint8Array(limit)], 'avatar.png', {
      type: 'image/png',
    });
    await expect(prepareAvatarUpload(file)).resolves.toBe(file);
  });

  it('crops and encodes an oversized image as a smaller JPEG', async () => {
    const file = new File([new Uint8Array(limit + 1)], 'avatar.png', {
      type: 'image/png',
    });
    const image = { width: 1600, height: 1200, close: vi.fn() };
    const drawImage = vi.fn();
    const bitmap = vi.fn().mockResolvedValue(image);
    vi.stubGlobal('createImageBitmap', bitmap);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const jpeg = new Blob(['compressed'], { type: 'image/jpeg' });
    const encode = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((callback) => callback(jpeg));
    await expect(prepareAvatarUpload(file)).resolves.toBe(jpeg);
    expect(bitmap).toHaveBeenCalledWith(file);
    expect(drawImage).toHaveBeenCalledWith(
      image,
      200,
      0,
      1200,
      1200,
      0,
      0,
      512,
      512,
    );
    expect(encode).toHaveBeenCalledWith(
      expect.any(Function),
      'image/jpeg',
      0.88,
    );
    expect(image.close).toHaveBeenCalledOnce();
  });

  it('rejects an oversized image that cannot be decoded', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockRejectedValue(new Error('Invalid image')),
    );
    const file = new File([new Uint8Array(limit + 1)], 'invalid.png', {
      type: 'image/png',
    });
    await expect(prepareAvatarUpload(file)).rejects.toThrow(
      'Could not compress the avatar.',
    );
  });
});

describe('avatar source validation', () => {
  it('accepts same-origin content-addressed avatar paths', () => {
    const source = ['/api/user/avatar/12/', 'a'.repeat(64)].join('');
    expect(getUserAvatarSource(source)).toBe(source);
  });

  it('rejects external URLs and malformed avatar paths', () => {
    expect(
      getUserAvatarSource('https://example.com/avatar.jpg'),
    ).toBeUndefined();
    expect(
      getUserAvatarSource('/api/user/avatar/0/not-a-hash'),
    ).toBeUndefined();
  });
});
