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

/** The installed react-telegram-login@1.1.2 widget's public properties. */
declare module 'react-telegram-login' {
  import type { ComponentType, ReactNode } from 'react';

  export interface TelegramLoginUser {
    id: number;
    first_name: string;
    auth_date: number;
    hash: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
    lang?: string;
  }

  export interface TelegramLoginButtonProps {
    botName: string;
    dataOnauth?: (user: TelegramLoginUser) => void;
    dataAuthUrl?: string;
    buttonSize?: 'large' | 'medium' | 'small';
    cornerRadius?: number;
    requestAccess?: string;
    usePic?: boolean;
    lang?: string;
    className?: string;
    children?: ReactNode;
  }

  const TelegramLoginButton: ComponentType<TelegramLoginButtonProps>;
  export default TelegramLoginButton;
}

declare module 'react-telegram-login/src' {
  export { default } from 'react-telegram-login';
  export type {
    TelegramLoginButtonProps,
    TelegramLoginUser,
  } from 'react-telegram-login';
}

/** Options and methods read by react-fireworks@1.0.4's singleton controller. */
declare module 'react-fireworks' {
  export interface FireworksOptions {
    frequency?: number;
    launch_speed?: number;
    launch_particles_size?: number;
    debris_num?: number;
    explode_particles_resistance?: number;
    width?: string | number;
    height?: string | number;
    top?: string | number;
    bottom?: string | number;
    left?: string | number;
    right?: string | number;
    zIndex?: number;
  }

  interface FireworksController {
    init(elementId: string, options: FireworksOptions): void;
    reload(): void;
    loop(): void;
    start(): void;
    stop(): void;
  }

  const fireworks: FireworksController;
  export default fireworks;
}
