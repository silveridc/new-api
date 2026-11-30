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
*/

import 'axios';

declare module 'axios' {
  // Keep both current Axios generic parameters and their upstream defaults.
  // Omitting defaults here inherits them without introducing a local unsafe type.
  interface AxiosRequestConfig<D, P> {
    // Re-state the upstream fields to keep the augmentation's D/P parameters
    // tied to their actual request body and query parameter roles.
    data?: D;
    params?: P;
    singleUseAuthorization?: boolean;
    skipAuthRefresh?: boolean;
    authRetry?: boolean;
    disableDuplicate?: boolean;
    skipErrorHandler?: boolean;
    acceptAuthRotation?: boolean;
  }
}
