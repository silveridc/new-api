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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { StaticDataTable } from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { handleServerError } from '@/lib/handle-server-error'
import { ROLE } from '@/lib/roles'
import { AuthOperationError } from '@/lib/secure-verification'
import { useAuthStore } from '@/stores/auth-store'

import { getPermissionCatalog } from '../api'
import {
  CATALOG_QUERY_KEY,
  ROLE_QUERY_KEY,
  deleteAdminRole,
  getAdminRoles,
  type ManagedRole,
} from '../roles-api'
import { RoleEditorDialog } from './role-editor-dialog'
import { useUsers } from './users-provider'

export function AdminRolesDialog() {
  const viewer = useAuthStore((s) => s.auth.user)
  const { open } = useUsers()
  if (viewer?.role !== ROLE.SUPER_ADMIN || open !== 'roles') return null
  return <AdminRolesContent />
}

function AdminRolesContent() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { setOpen, requestVerification, verificationActive, triggerRefresh } =
    useUsers()
  const [editing, setEditing] = useState<ManagedRole | null | undefined>(
    undefined
  )
  const [deleting, setDeleting] = useState<ManagedRole | null>(null)
  const roles = useQuery({ queryKey: ROLE_QUERY_KEY, queryFn: getAdminRoles })
  const catalog = useQuery({
    queryKey: CATALOG_QUERY_KEY,
    queryFn: getPermissionCatalog,
  })
  const mutation = useMutation({
    mutationFn: async (role: ManagedRole) => {
      const proof = await requestVerification({
        scope: 'admin.authz.role.manage',
        context: { action: 'delete', role_key: role.key },
        title: t('Verify to manage administrator roles'),
      })
      if (!proof) return false
      await deleteAdminRole(role.key, proof.proof_token)
      return true
    },
    onSuccess: async (deleted) => {
      if (!deleted) return
      await Promise.all([
        client.invalidateQueries({ queryKey: ROLE_QUERY_KEY }),
        client.invalidateQueries({ queryKey: CATALOG_QUERY_KEY }),
        client.invalidateQueries({ queryKey: ['admin-role-assignment'] }),
      ])
      triggerRefresh()
      toast.success(t('Role deleted successfully'))
      setDeleting(null)
    },
    onError: (error) => handleServerError(AuthOperationError.from(error)),
  })
  const failed = roles.isError || catalog.isError
  const ready = roles.isSuccess && catalog.isSuccess && !failed

  return (
    <>
      <Dialog
        open={editing === undefined && !deleting && !verificationActive}
        onOpenChange={(open) => !open && setOpen(null)}
        title={t('Administrator roles')}
        description={t(
          'Create reusable permission sets and assign multiple roles to administrators.'
        )}
        contentClassName='sm:max-w-4xl'
        bodyClassName='space-y-4'
        footer={
          <Button variant='outline' onClick={() => setOpen(null)}>
            {t('Close')}
          </Button>
        }
      >
        <Button onClick={() => setEditing(null)} disabled={!ready}>
          {t('Create role')}
        </Button>
        {failed && (
          <ErrorState
            onRetry={() => {
              void roles.refetch()
              void catalog.refetch()
            }}
          />
        )}
        {!failed && !ready && <LoadingState />}
        {ready && (
          <StaticDataTable
            data={roles.data}
            getRowKey={(role) => role.key}
            columns={[
              {
                id: 'name',
                header: t('Name'),
                cell: (role) => (
                  <div className='space-y-1'>
                    <p className='font-medium break-words'>{role.name}</p>
                    <p className='text-muted-foreground text-xs break-all'>
                      {role.key}
                    </p>
                    {role.description && (
                      <p className='text-muted-foreground max-w-sm text-xs break-words whitespace-normal'>
                        {role.description}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                id: 'status',
                header: t('Status'),
                cell: (role) => (
                  <div className='flex flex-wrap gap-1'>
                    {role.built_in && (
                      <Badge variant='secondary'>{t('Built-in role')}</Badge>
                    )}
                    <Badge variant={role.enabled ? 'outline' : 'secondary'}>
                      {role.enabled ? t('Enabled') : t('Disabled')}
                    </Badge>
                  </div>
                ),
              },
              {
                id: 'actions',
                header: t('Actions'),
                cell: (role) => (
                  <div className='flex flex-wrap gap-2'>
                    <Button
                      size='sm'
                      variant='outline'
                      onClick={() => setEditing(role)}
                    >
                      {role.built_in ? t('View role') : t('Edit')}
                    </Button>
                    {!role.built_in && (
                      <Button
                        size='sm'
                        variant='destructive'
                        onClick={() => setDeleting(role)}
                      >
                        {t('Delete')}
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Dialog>
      {editing !== undefined && ready && (
        <RoleEditorDialog
          role={editing}
          resources={catalog.data.resources}
          onClose={() => setEditing(undefined)}
        />
      )}
      <ConfirmDialog
        open={!!deleting && !verificationActive}
        onOpenChange={(open) =>
          !open && !mutation.isPending && setDeleting(null)
        }
        title={t('Delete role {{name}}?', { name: deleting?.name })}
        desc={t(
          'Deleting a role removes its assignments. Managed administrators without roles keep only individual overrides.'
        )}
        confirmText={t('Delete')}
        destructive
        isLoading={mutation.isPending}
        handleConfirm={() => deleting && mutation.mutate(deleting)}
      />
    </>
  )
}
