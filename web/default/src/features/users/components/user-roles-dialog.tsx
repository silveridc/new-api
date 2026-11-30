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

import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { handleServerError } from '@/lib/handle-server-error'
import { ROLE } from '@/lib/roles'
import { AuthOperationError } from '@/lib/secure-verification'
import { useAuthStore } from '@/stores/auth-store'

import {
  ROLE_QUERY_KEY,
  getAdminRoles,
  getRoleAssignment,
  saveRoleAssignment,
  type ManagedRole,
  type RoleAssignment,
} from '../roles-api'
import { useUsers } from './users-provider'

export function UserRolesDialog() {
  const viewer = useAuthStore((s) => s.auth.user)
  const { open, currentRow } = useUsers()
  if (
    viewer?.role !== ROLE.SUPER_ADMIN ||
    open !== 'assignment' ||
    currentRow?.role !== ROLE.ADMIN
  ) {
    return null
  }
  return (
    <UserRolesContent
      key={currentRow.id}
      userId={currentRow.id}
      username={currentRow.username}
    />
  )
}

function UserRolesContent(props: { userId: number; username: string }) {
  const { t } = useTranslation()
  const { setOpen, verificationActive } = useUsers()
  const roles = useQuery({ queryKey: ROLE_QUERY_KEY, queryFn: getAdminRoles })
  const assignment = useQuery({
    queryKey: ['admin-role-assignment', props.userId],
    queryFn: () => getRoleAssignment(props.userId),
    staleTime: 0,
  })
  const [busy, setBusy] = useState(false)
  const failed = roles.isError || assignment.isError
  const ready = roles.isSuccess && assignment.isSuccess && !failed

  return (
    <Dialog
      open={!verificationActive}
      onOpenChange={(open) => !open && !busy && setOpen(null)}
      title={t('Assign administrator roles')}
      description={props.username}
      bodyClassName='space-y-4'
      footer={
        <>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() => setOpen(null)}
          >
            {t('Close')}
          </Button>
          {ready && (
            <Button type='submit' form='admin-role-assignment' disabled={busy}>
              {busy ? t('Saving...') : t('Save changes')}
            </Button>
          )}
        </>
      }
    >
      {failed && (
        <ErrorState
          onRetry={() => {
            void roles.refetch()
            void assignment.refetch()
          }}
        />
      )}
      {!failed && !ready && <LoadingState />}
      {ready && (
        <RoleAssignmentForm
          userId={props.userId}
          roles={roles.data}
          assignment={assignment.data}
          busy={busy}
          setBusy={setBusy}
        />
      )}
    </Dialog>
  )
}

function RoleAssignmentForm(props: {
  userId: number
  roles: ManagedRole[]
  assignment: RoleAssignment
  busy: boolean
  setBusy: (value: boolean) => void
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { requestVerification, setOpen, triggerRefresh } = useUsers()
  const [managed, setManaged] = useState(props.assignment.managed)
  const [selected, setSelected] = useState(props.assignment.role_keys)
  const choices = props.roles.filter(
    (role) => !role.built_in && !role.superuser
  )
  const invalid =
    managed &&
    selected.some(
      (key) => !choices.some((role) => role.key === key && role.enabled)
    )
  const mutation = useMutation({
    mutationFn: async (assignment: RoleAssignment) => {
      const proof = await requestVerification({
        scope: 'admin.authz.assignment.manage',
        context: { user_id: props.userId, ...assignment },
        title: t('Verify to assign administrator roles'),
      })
      if (!proof) return false
      await saveRoleAssignment(props.userId, assignment, proof.proof_token)
      return true
    },
    onSuccess: async (saved) => {
      if (!saved) return
      await client.invalidateQueries({
        queryKey: ['admin-role-assignment', props.userId],
      })
      triggerRefresh()
      toast.success(t('Administrator roles updated'))
      setOpen(null)
    },
    onError: (error) => handleServerError(AuthOperationError.from(error)),
    onSettled: () => props.setBusy(false),
  })

  return (
    <form
      id='admin-role-assignment'
      className='space-y-4'
      onSubmit={(event) => {
        event.preventDefault()
        if (props.busy || invalid) return
        props.setBusy(true)
        mutation.mutate({
          managed,
          role_keys: managed ? [...selected].sort() : [],
        })
      }}
    >
      <div className='flex items-center justify-between gap-3'>
        <Label htmlFor='managed-admin-roles'>{t('Use custom roles')}</Label>
        <Switch
          id='managed-admin-roles'
          checked={managed}
          onCheckedChange={setManaged}
          disabled={props.busy}
        />
      </div>
      <p className='text-muted-foreground text-sm'>
        {managed
          ? t(
              'Without assigned roles, only individual permission overrides apply.'
            )
          : t(
              'Legacy administrator permissions apply. Individual overrides are preserved.'
            )}
      </p>
      {managed && choices.length === 0 && (
        <EmptyState
          title={t('No custom roles')}
          description={t('Create a role in Administrator roles first.')}
        />
      )}
      {managed &&
        choices.map((role) => (
          <div
            key={role.key}
            className='flex items-start gap-3 rounded-md border p-3'
          >
            <Checkbox
              id={'assigned-role-'.concat(role.key)}
              checked={selected.includes(role.key)}
              disabled={
                props.busy || (!role.enabled && !selected.includes(role.key))
              }
              onCheckedChange={(checked) =>
                setSelected((current) =>
                  checked
                    ? [...current, role.key]
                    : current.filter((key) => key !== role.key)
                )
              }
            />
            <div className='min-w-0 space-y-1'>
              <Label
                htmlFor={'assigned-role-'.concat(role.key)}
                className='break-words'
              >
                {role.name}
              </Label>
              {!role.enabled && (
                <Badge variant='secondary'>{t('Disabled')}</Badge>
              )}
              {role.description && (
                <p className='text-muted-foreground text-xs break-words'>
                  {role.description}
                </p>
              )}
            </div>
          </div>
        ))}
      {invalid && (
        <Alert variant='destructive'>
          <AlertDescription>
            {t('Disabled or unavailable roles must be removed before saving.')}
          </AlertDescription>
        </Alert>
      )}
      {managed &&
        selected
          .filter((key) => !choices.some((role) => role.key === key))
          .map((key) => (
            <Button
              key={key}
              type='button'
              variant='outline'
              disabled={props.busy}
              onClick={() =>
                setSelected((current) =>
                  current.filter((value) => value !== key)
                )
              }
            >
              {t('Remove')} {key}
            </Button>
          ))}
    </form>
  )
}
