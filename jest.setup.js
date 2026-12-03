// Fetch polyfills loaded via jest.polyfills.js (setupFiles)
import '@testing-library/jest-dom'
import { setupMockServer } from './__tests__/mocks/server'

// Mock environment variables
process.env.META_API_KEY = 'test-meta-api-key'
process.env.META_BASE_URL = 'https://api.llama.com/compat/v1'
process.env.META_MODEL = 'Llama-4-Maverick-17B-128E-Instruct-FP8'
process.env.ZERODB_API_URL = 'https://api.ainative.studio'
process.env.ZERODB_PROJECT_ID = 'test-project-id'
process.env.ZERODB_EMAIL = 'test@example.com'
process.env.ZERODB_PASSWORD = 'test-password'
process.env.ZERODB_API_KEY = 'test-api-key'

// Setup MSW server for API mocking
setupMockServer()

// Mock localStorage
const localStorageMock = (() => {
  let store = {}
  return {
    getItem: jest.fn((key) => store[key] || null),
    setItem: jest.fn((key, value) => {
      store[key] = value.toString()
    }),
    removeItem: jest.fn((key) => {
      delete store[key]
    }),
    clear: jest.fn(() => {
      store = {}
    }),
  }
})()

// jsdom defines `localStorage` as a GETTER-ONLY property on the window, so the
// previous `global.localStorage = localStorageMock` was silently a no-op —
// verified via the property descriptor: {get: true, set: false}. Tests calling
// `localStorage.getItem.mockReturnValue(...)` therefore reached jsdom's real
// Storage and failed with "mockReturnValue is not a function". This never
// surfaced because every suite crashed during setup before reaching those
// lines (#70). defineProperty is the only way to replace an accessor property.
Object.defineProperty(globalThis, 'localStorage', {
  value: localStorageMock,
  writable: true,
  configurable: true,
})

// Mock crypto.randomUUID.
// Same accessor problem as localStorage. Note only randomUUID is overridden
// rather than replacing `crypto` wholesale: msw and undici call
// crypto.getRandomValues, and clobbering the whole object breaks them.
Object.defineProperty(globalThis.crypto, 'randomUUID', {
  value: () => 'test-uuid-' + Math.random().toString(36).substring(7),
  writable: true,
  configurable: true,
})

// Several API suites do `global.fetch as jest.Mock` and then call `.mockClear()`
// or `.mockResolvedValueOnce()`, assuming something installed a jest mock on
// fetch. Nothing ever did — that produced 81 "mockFetch.mockClear is not a
// function" failures as soon as the suites could actually run.
//
// A jest.fn() that DELEGATES to the underlying fetch satisfies both strategies
// in use here: the six suites that program fetch imperatively get a mock they
// can drive, and the three integration suites that rely on msw handlers still
// reach msw through the default implementation.
//
// This is installed fresh in beforeEach rather than once at module scope,
// because msw's `server.listen()` (called by setupMockServer above, and again
// per-test by its own lifecycle hooks) REPLACES globalThis.fetch with its
// interceptor. A mock installed once here is gone by the time the first test
// body runs — which is exactly the "mockReset is not a function" failure that
// an earlier attempt at this fix produced.
function installFetchMock() {
  const underlying = globalThis.fetch
  // Already our mock from a previous beforeEach: reuse the delegate it wraps so
  // repeated installs never nest mock inside mock.
  const target = underlying && underlying._rbsRealFetch ? underlying._rbsRealFetch : underlying

  const mock = jest.fn((...args) => target(...args))
  mock._rbsRealFetch = target

  Object.defineProperty(globalThis, 'fetch', {
    value: mock,
    writable: true,
    configurable: true,
  })
}

// Reset mocks before each test
beforeEach(() => {
  localStorageMock.clear()
  installFetchMock()
})
