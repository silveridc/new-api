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
import { createFileRoute, redirect } from '@tanstack/react-router'

import { UIDeployment } from '@/features/ui-deployment'
import { hasPermission } from '@/lib/admin-permissions'
import { useAuthStore } from '@/stores/auth-store'

// 界面部署是管理员（role >= 10）页面，接口同样挂 AdminAuth；
// 不并入 Root 专属的 /system-settings 分支，避免只对 Root 开放。
export const Route = createFileRoute('/_authenticated/ui-deployment/')({
  beforeLoad: () => {
    const { auth } = useAuthStore.getState()

    if (!hasPermission(auth.user, 'ui_deployment', 'read')) {
      throw redirect({
        to: '/403',
      })
    }
  },
  component: UIDeployment,
})
