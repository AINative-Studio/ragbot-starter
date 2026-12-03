/**
 * Node module globals for the jsdom test environment — Refs #70.
 *
 * Loaded via `setupFiles`, so it runs before `jest.setup.js` and before any
 * test file. It must stay that way: msw's fetch interceptor reads these at
 * import time, and `jest.setup.js` imports msw on line 7.
 *
 * jsdom implements the DOM but not Node's web-platform globals, so each one
 * has to be put on the jsdom global by hand. This file covers the globals that
 * are importable from `node:*` modules — streams, text codecs, BroadcastChannel.
 * The fetch family is NOT here: those exist only as globals of Node's outer
 * realm, unreachable from inside the sandbox, so `jest.environment.js` copies
 * them in instead. See that file for why.
 *
 * Previously this file took fetch and friends from the `node-fetch` package and
 * omitted the stream globals entirely, which made msw 2.x throw
 * `TransformStream is not defined` on import — killing all 15 suites before a
 * single assertion ran.
 *
 * Define every global msw touches, including the whole stream trio: a partial
 * polyfill fails at import time, which reads in CI as "suite is broken" rather
 * than "a global is missing".
 *
 * `__tests__/jest-environment.test.ts` guards this.
 */
const { TextEncoder, TextDecoder } = require('node:util')
const { ReadableStream, WritableStream, TransformStream } = require('node:stream/web')
const { performance } = require('node:perf_hooks')
const { BroadcastChannel } = require('node:worker_threads')

// Defined as non-enumerable, writable properties to mirror how the platform
// exposes them, so jsdom's own definitions are replaced cleanly rather than
// assigned over.
function define(globals) {
  for (const [name, value] of Object.entries(globals)) {
    if (value === undefined) continue
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      enumerable: false,
      configurable: true,
    })
  }
}

// Text encoding: required by msw and by anything decoding a streamed body.
define({ TextEncoder, TextDecoder })

// Streams: the trio whose absence broke every suite.
define({ ReadableStream, WritableStream, TransformStream })

// NOTE: fetch/Response/Request/Headers/FormData/Blob/File are deliberately NOT
// set here. Inside the jsdom sandbox `globalThis.fetch` is undefined and
// `require('undici')` throws, so there is nothing correct to read — they are
// installed by jest.environment.js, which runs in Node's outer realm.

// msw uses BroadcastChannel to coordinate between its handlers.
define({ BroadcastChannel })

// jsdom's performance lacks some of the timing APIs undici expects.
define({ performance })
