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
import type { CSSProperties } from 'react'

export type UserAvatarStyle = Pick<CSSProperties, 'backgroundColor' | 'color'>

function hashString(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0
  }
  return hash
}

export function getUserAvatarStyle(name: string): UserAvatarStyle {
  const hash = hashString(name)
  const hue = hash % 360
  const saturation = 54 + (hash % 8)
  const lightness = 52 + ((hash >> 4) % 8)

  return {
    backgroundColor: `hsl(${hue} ${saturation}% ${lightness}%)`,
    color: 'white',
  }
}

export function getUserAvatarFallback(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?'
}

/** Only display the bounded raster format or same-origin avatar endpoint. */
export function getUserAvatarSource(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  if (
    value.length <= 60000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  ) {
    return value
  }
  return /^\/api\/user\/avatar\/[1-9]\d*\/[a-f0-9]{64}$/.test(value)
    ? value
    : undefined
}

const MAX_AVATAR_UPLOAD_BYTES = 10 * 1024 * 1024

/** Large originals are resized locally; the server still validates and normalizes the upload. */
export async function prepareAvatarUpload(file: File): Promise<Blob> {
  if (file.size <= MAX_AVATAR_UPLOAD_BYTES) return file

  let image: ImageBitmap | undefined
  try {
    image = await createImageBitmap(file)
    const side = Math.min(image.width, image.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(side, 512)
    const context = canvas.getContext('2d')
    if (!context) throw new Error()
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height
    )
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.88)
    })
    if (
      !blob ||
      blob.type !== 'image/jpeg' ||
      blob.size > MAX_AVATAR_UPLOAD_BYTES
    ) {
      throw new Error()
    }
    return blob
  } catch {
    throw new Error('Could not compress the avatar. Try a smaller image.')
  } finally {
    image?.close()
  }
}
