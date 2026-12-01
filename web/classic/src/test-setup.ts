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
import '@douyinfe/semi-ui/react19-adapter';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, vi } from 'vitest';

declare const jsdom: {
  window: Pick<Window, 'localStorage' | 'sessionStorage'>;
};

// Vitest 3 keeps Node's own Web Storage globals when present. Use this test
// environment's actual browser storage, not Node's process-wide stores.
for (const key of ['localStorage', 'sessionStorage'] as const) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: jsdom.window[key],
  });
  afterAll(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  });
}

// React 19 requires this flag for tests using act directly.
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
  configurable: true,
  writable: true,
  value: true,
});

function installMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => {
      const events = new EventTarget();
      return {
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn<MediaQueryList['addListener']>(),
        removeListener: vi.fn<MediaQueryList['removeListener']>(),
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        dispatchEvent: events.dispatchEvent.bind(events),
      };
    },
  });
}

// Semi's image preview observes mounted images. jsdom does not implement
// viewport intersection, so supply only the missing browser boundary.
function installIntersectionObserver(): void {
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    writable: true,
    value: class implements IntersectionObserver {
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
      observe(_target: Element): void {}
      unobserve(_target: Element): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    },
  });
}

// Lottie's dependency probe paints one transparent pixel on import. JSDOM has
// no canvas renderer; supply only the browser operations exercised by tests.
function installCanvasProbe(): void {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: (contextId: string) =>
      contextId === '2d'
        ? {
            fillStyle: '',
            fillRect:
              vi.fn<
                (x: number, y: number, width: number, height: number) => void
              >(),
            measureText: (_text: string): TextMetrics => ({
              width: 0,
              actualBoundingBoxAscent: 0,
              actualBoundingBoxDescent: 0,
              actualBoundingBoxLeft: 0,
              actualBoundingBoxRight: 0,
              fontBoundingBoxAscent: 0,
              fontBoundingBoxDescent: 0,
              emHeightAscent: 0,
              emHeightDescent: 0,
              hangingBaseline: 0,
              alphabeticBaseline: 0,
              ideographicBaseline: 0,
            }),
          }
        : null,
  });
}

// Some shared helpers read media queries during module evaluation. Reinstall
// before each case too: restoreMocks restores vi.fn implementations.
installMatchMedia();
installIntersectionObserver();
installCanvasProbe();
beforeEach(() => {
  installMatchMedia();
  installIntersectionObserver();
  installCanvasProbe();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});
