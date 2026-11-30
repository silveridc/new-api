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

/** A legacy/profile record has not necessarily passed the authentication guard. */
export interface Profile extends Record<string, unknown> {
  id?: unknown;
  username?: unknown;
  role?: unknown;
  setting?: unknown;
}

/** Only the integer id is checked by the existing authentication bundle guard. */
export interface AuthUser extends Profile {
  id: number;
}

export interface CheckedAuthSession extends Record<string, unknown> {
  sid: string;
}

/** The checked core, not a claim that all server profile/session fields are valid. */
export interface CheckedAuthBundle extends Record<string, unknown> {
  access_token: string;
  user: AuthUser;
  session: CheckedAuthSession;
  token_type?: unknown;
  access_expires_at?: unknown;
}

export interface CheckedAuthRotation extends Record<string, unknown> {
  access_token: string;
  session: CheckedAuthSession;
  token_type?: unknown;
  access_expires_at?: unknown;
}

export type AuthHeaders = Record<string, string>;

/** Protocol DTOs are declarations; receiving one still requires runtime checks. */
export interface AuthBundle {
  access_token: string;
  token_type: string;
  access_expires_at: number;
  user: AuthUser;
  session: CheckedAuthSession;
}

export interface LoginVerificationMethod {
  method: string;
  available: boolean;
  reason?: string;
}

/** service/login_verification.go's challenge, not a checked authentication bundle. */
export interface LoginChallenge {
  require_verification: true;
  flow_token: string;
  expires_at: number;
  methods: LoginVerificationMethod[];
}

export type AuthLoginResult =
  LoginChallenge | (AuthBundle & { require_verification?: false });
