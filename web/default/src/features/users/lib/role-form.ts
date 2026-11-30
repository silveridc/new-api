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
import { z } from 'zod'

export const roleFormSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_-]{0,63}$/, 'Invalid role key')
    .refine((key) => key !== 'admin' && key !== 'root', 'Invalid role key'),
  name: z
    .string()
    .trim()
    .min(1, 'Name is required')
    .refine((name) => [...name].length <= 100, 'Name is too long'),
  description: z
    .string()
    .trim()
    .refine((value) => [...value].length <= 1000, 'Description is too long'),
  enabled: z.boolean(),
  grants: z.record(z.string(), z.record(z.string(), z.boolean())),
})
export type RoleFormValues = z.infer<typeof roleFormSchema>
