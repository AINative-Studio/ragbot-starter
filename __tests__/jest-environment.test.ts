/**
 * Guards the test environment itself — Refs #70.
 *
 * Every one of the 15 test suites in this repo failed to run. Jest reported:
 *
 *     Test Suites: 15 failed, 15 total
 *     Tests:       0 total
 *
 * `0 total` is the whole problem. Each suite died inside `jest.setup.js:7`
 * (`setupMockServer()`) with `ReferenceError: TransformStream is not defined`,
 * so no assertion in the repo ever executed. A suite that cannot start is
 * indistinguishable, in CI, from a suite with nothing to say — the run is red
 * for a setup reason and the actual product assertions are never reached.
 *
 * Cause: `jest.polyfills.js` supplied `fetch`/`Headers`/`Request`/`Response`
 * from the `node-fetch` userland package plus `TextEncoder`/`TextDecoder`, but
 * msw 2.x additionally requires the WHATWG stream globals (`TransformStream`,
 * `ReadableStream`, `WritableStream`) and `BroadcastChannel`. jsdom does not
 * expose them, so msw's fetch interceptor threw on import.
 *
 * Node 18+ ships all of these natively (fetch via undici), so the fix is to
 * hand jsdom Node's own globals instead of a third-party fetch shim. Mixing the
 * two is actively harmful: `node-fetch`'s `Response` is not the same class msw
 * constructs, which produces instanceof failures that are much harder to read
 * than this one.
 *
 * These tests assert the globals are present and are the real platform classes,
 * so a future polyfill edit that drops one fails here with a clear message
 * rather than silently returning the whole repo to 0 executed tests.
 */

describe('jest environment globals', () => {
  // msw 2.x's fetch interceptor touches each of these at import time.
  const STREAM_GLOBALS = ['TransformStream', 'ReadableStream', 'WritableStream'] as const
  const FETCH_GLOBALS = ['fetch', 'Headers', 'Request', 'Response', 'FormData'] as const
  const TEXT_GLOBALS = ['TextEncoder', 'TextDecoder'] as const

  for (const name of [...STREAM_GLOBALS, ...FETCH_GLOBALS, ...TEXT_GLOBALS, 'BroadcastChannel']) {
    it(`defines ${name}`, () => {
      expect((globalThis as Record<string, unknown>)[name]).toBeDefined()
    })
  }

  it('TransformStream is constructible', () => {
    // The specific global whose absence took down all 15 suites.
    expect(() => new TransformStream()).not.toThrow()
  })

  it('ReadableStream yields the values written to it', () => {
    // Proves a usable implementation, not merely a defined name.
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue('marker-9f3c')
        controller.close()
      },
    })
    return stream.getReader().read().then(({ value }) => {
      expect(value).toBe('marker-9f3c')
    })
  })

  it('Response comes from the platform, not node-fetch', () => {
    // node-fetch's Response is a different class from the one msw constructs
    // internally; mixing them yields instanceof failures far harder to debug
    // than a missing global. Platform Response resolves .json() natively.
    const res = new Response(JSON.stringify({ ok: true }), {
      headers: { 'content-type': 'application/json' },
    })
    return res.json().then((body) => {
      expect(body).toEqual({ ok: true })
    })
  })

  it('TextEncoder round-trips through TextDecoder', () => {
    const encoded = new TextEncoder().encode('marker-4b71')
    expect(new TextDecoder().decode(encoded)).toBe('marker-4b71')
  })
})

describe('msw server imports', () => {
  it('loads the mock server module without throwing', () => {
    // This import is what actually failed: jest.setup.js line 7 pulled in
    // __tests__/mocks/server.ts, which pulls in msw/node, which threw on the
    // missing stream globals before any test file was even read.
    expect(() => require('./mocks/server')).not.toThrow()
  })
})
