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

import type { ReactNode } from 'react';
import type { AuthHeaders } from '../types/auth';

interface AuthRouteProps {
  children: ReactNode;
}
import { Navigate } from 'react-router-dom';
import { history } from './history';
import { useAdminCapabilities } from '../hooks/common/useAdminCapabilities';
import type { AdminPage } from '../lib/admin-permissions';
import {
  getAuthBundle,
  getAuthUser,
  getCommonAuthHeaders,
} from './authSession';

export function authHeader(): AuthHeaders {
  return getCommonAuthHeaders();
}

export const AuthRedirect = ({ children }: AuthRouteProps): ReactNode => {
  if (getAuthBundle()) {
    return <Navigate to='/console' replace />;
  }

  return children;
};

function PrivateRoute({ children }: AuthRouteProps): ReactNode {
  if (!getAuthBundle()) {
    return <Navigate to='/login' state={{ from: history.location }} />;
  }
  return children;
}

export function AdminRoute({
  children,
  page,
}: AuthRouteProps & { page?: AdminPage }): ReactNode {
  const { canAccessPage } = useAdminCapabilities();
  const user = getAuthUser(getAuthBundle());
  if (!user) {
    return <Navigate to='/login' state={{ from: history.location }} />;
  }
  if (
    typeof user.role === 'number' &&
    user.role >= 10 &&
    (!page || canAccessPage(page))
  )
    return children;
  return <Navigate to='/forbidden' replace />;
}

export { PrivateRoute };
