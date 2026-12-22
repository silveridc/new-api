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
