// Setup file for vitest
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';

// Cleanup after each test
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  writable: true,
  value: localStorageMock,
});

// Mock sessionStorage
const sessionStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
Object.defineProperty(window, 'sessionStorage', {
  configurable: true,
  writable: true,
  value: sessionStorageMock,
});

// Mock window.location.hash
// jsdom defines window.location and it's not configurable, so we need to
// work around that by checking if it exists first
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const locationMock = { hash: '', replace: vi.fn(), assign: vi.fn() } as any;
if (Object.prototype.hasOwnProperty.call(window, 'location')) {
  // Already defined by jsdom, just assign our mock to it
  // @ts-expect-error - we're overriding the location object
  window.location = locationMock;
} else {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: locationMock,
  });
}
