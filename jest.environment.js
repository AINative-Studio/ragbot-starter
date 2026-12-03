/**
 * jsdom test environment with Node's web platform globals — Refs #70.
 *
 * Why a custom environment rather than only a polyfill file:
 *
 * `jest.polyfills.js` runs INSIDE the jsdom sandbox, and that sandbox has no
 * `fetch`, `Response`, `Request`, `Headers`, `FormData`, `Blob` or `File`.
 * Node 18+ does ship them, but as globals of the OUTER realm only — they are
 * not exported from any module, so a `setupFiles` script cannot `require` them
 * and cannot read them off its own `globalThis`. Verified directly: inside
 * `jest.polyfills.js`, `typeof globalThis.Response === 'undefined'` and
 * `require('undici')` throws (undici is not a direct dependency).
 *
 * A test environment class, by contrast, is constructed in the outer realm, so
 * it can see Node's real `Response` and copy it onto the jsdom global before
 * any setup file or test runs. That ordering matters: msw's fetch interceptor
 * reads these at import time, and `jest.setup.js` imports msw on line 7.
 *
 * The previous arrangement took fetch from the `node-fetch` package instead.
 * That is worse than it looks — msw constructs platform `Response`/`Request`
 * objects internally, and node-fetch's classes are different constructors, so
 * instanceof checks fail deep inside msw with errors much harder to read than
 * a plain missing global. Taking every global from one realm keeps them
 * mutually consistent.
 *
 * Guarded by `__tests__/jest-environment.test.ts`.
 */
const JSDOMEnvironment = require('jest-environment-jsdom').default

// Globals that exist only in Node's outer realm. Streams and text codecs are
// handled in jest.polyfills.js because those ARE requirable from `node:*`.
const PLATFORM_GLOBALS = [
  'fetch',
  'Response',
  'Request',
  'Headers',
  'FormData',
  'Blob',
  'File',
  'AbortController',
  'AbortSignal',
  'structuredClone',
]

class NodePlatformJSDOMEnvironment extends JSDOMEnvironment {
  constructor(config, context) {
    super(config, context)

    for (const name of PLATFORM_GLOBALS) {
      // `globalThis` here is the outer (Node) realm, which is the entire point
      // of doing this in an environment rather than a setup file.
      const value = globalThis[name]
      if (value === undefined) continue

      Object.defineProperty(this.global, name, {
        value,
        writable: true,
        enumerable: false,
        configurable: true,
      })
    }
  }
}

module.exports = NodePlatformJSDOMEnvironment
