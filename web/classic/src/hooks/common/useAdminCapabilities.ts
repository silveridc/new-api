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
import { UserContext } from '../../context/User';
import { getAuthBundle, getAuthUser } from '../../helpers/authSession';
import {
  hasPermission,
  canAccessAdminPage,
  type AdminPage,
} from '../../lib/admin-permissions';
import { ROLE } from '../../lib/roles';

export function useAdminCapabilities() {
  const [state] = useContext(UserContext);
  const user = state.user ?? getAuthUser(getAuthBundle());
  return {
    user,
    isRoot: user?.role === ROLE.SUPER_ADMIN,
    can: (resource: string, action: string) =>
      hasPermission(user, resource, action),
    canAccessPage: (page: AdminPage) => canAccessAdminPage(user, page),
  };
}
