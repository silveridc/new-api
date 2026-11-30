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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { PermissionMatrix } from '@/components/permission-matrix'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  permissionMatrixToScopes,
  type PermissionResourceDef,
} from '@/lib/admin-permissions'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'

import { roleFormSchema, type RoleFormValues } from '../lib/role-form'
import {
  CATALOG_QUERY_KEY,
  EMPTY_ROLE_GRANTS,
  ROLE_QUERY_KEY,
  saveAdminRole,
  type ManagedRole,
} from '../roles-api'
import { useUsers } from './users-provider'

interface RoleEditorDialogProps {
  role: ManagedRole | null
  resources: PermissionResourceDef[]
  onClose: () => void
}

export function RoleEditorDialog(props: RoleEditorDialogProps) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { requestVerification, verificationActive, triggerRefresh } = useUsers()
  const readOnly = props.role?.built_in === true
  const form = useForm<RoleFormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: props.role ?? {
      key: '',
      name: '',
      description: '',
      enabled: true,
      grants: EMPTY_ROLE_GRANTS,
    },
  })
  const mutation = useMutation({
    mutationFn: async (values: RoleFormValues) => {
      const proof = await requestVerification({
        scope: 'admin.authz.role.manage',
        context: {
          action: props.role ? 'update' : 'create',
          role_key: values.key,
          name: values.name,
          description: values.description,
          enabled: values.enabled,
          permissions: permissionMatrixToScopes(values.grants),
        },
        title: t('Verify to manage administrator roles'),
      })
      if (!proof) return false
      await saveAdminRole(values, !props.role, proof.proof_token)
      return true
    },
    onSuccess: async (saved) => {
      if (!saved) return
      await Promise.all([
        client.invalidateQueries({ queryKey: ROLE_QUERY_KEY }),
        client.invalidateQueries({ queryKey: CATALOG_QUERY_KEY }),
      ])
      triggerRefresh()
      toast.success(t('Role saved successfully'))
      props.onClose()
    },
    onError: (error) => handleServerError(AuthOperationError.from(error)),
  })
  let title = t('Create role')
  if (props.role) title = readOnly ? t('View role') : t('Edit role')
  // Full channel keys are reserved to root; the server also rejects this grant.
  const resources = props.resources
    .map((resource) => ({
      ...resource,
      actions: resource.actions.filter(
        (action) =>
          !(resource.resource === 'channel' && action.action === 'secret_view')
      ),
    }))
    .filter((resource) => resource.actions.length > 0)

  return (
    <Dialog
      open={!verificationActive}
      onOpenChange={(open) => !open && !mutation.isPending && props.onClose()}
      title={title}
      description={t(
        'Only the super administrator can view full channel keys.'
      )}
      footer={
        <>
          <Button
            variant='outline'
            disabled={mutation.isPending}
            onClick={props.onClose}
          >
            {t('Close')}
          </Button>
          {!readOnly && (
            <Button
              type='submit'
              form='admin-role-form'
              disabled={mutation.isPending || resources.length === 0}
            >
              {mutation.isPending ? t('Saving...') : t('Save changes')}
            </Button>
          )}
        </>
      }
    >
      <Form {...form}>
        <form
          id='admin-role-form'
          className='space-y-4'
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          <FormField
            control={form.control}
            name='key'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Role key')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    disabled={!!props.role || mutation.isPending}
                    autoComplete='off'
                    maxLength={64}
                  />
                </FormControl>
                <FormMessage>
                  {form.formState.errors.key && t('Invalid role key')}
                </FormMessage>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='name'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Name')}</FormLabel>
                <FormControl>
                  <Input {...field} disabled={readOnly || mutation.isPending} />
                </FormControl>
                <FormMessage>
                  {form.formState.errors.name &&
                    t('Role name must contain 1 to 100 characters.')}
                </FormMessage>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name='description'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Description')}</FormLabel>
                <FormControl>
                  <Textarea
                    {...field}
                    disabled={readOnly || mutation.isPending}
                  />
                </FormControl>
                <FormMessage>
                  {form.formState.errors.description &&
                    t('Role description cannot exceed 1000 characters.')}
                </FormMessage>
              </FormItem>
            )}
          />
          {!!props.role && (
            <FormField
              control={form.control}
              name='enabled'
              render={({ field }) => (
                <FormItem className='flex items-center justify-between'>
                  <FormLabel>{t('Enabled')}</FormLabel>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={readOnly || mutation.isPending}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
          )}
          <FormField
            control={form.control}
            name='grants'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Admin Permissions')}</FormLabel>
                <PermissionMatrix
                  resources={resources}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={readOnly || mutation.isPending}
                />
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>
    </Dialog>
  )
}
