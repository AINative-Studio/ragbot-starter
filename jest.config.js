const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFiles: ['<rootDir>/jest.polyfills.js'], // Load polyfills first
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  // jsdom plus Node's outer-realm fetch globals. Plain 'jest-environment-jsdom'
  // leaves fetch/Response undefined, which made msw throw on import and took
  // all 15 suites to 0 executed tests — Refs #70.
  testEnvironment: '<rootDir>/jest.environment.js',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  testMatch: [
    '**/__tests__/**/*.test.[jt]s?(x)',
    '**/?(*.)+(spec|test).[jt]s?(x)',
  ],
  collectCoverageFrom: [
    'app/**/*.{js,jsx,ts,tsx}',
    'components/**/*.{js,jsx,ts,tsx}',
    'lib/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
    '!**/coverage/**',
    '!**/dist/**',
  ],
  coverageThreshold: {
    global: {
      branches: 60,
      functions: 60,
      lines: 60,
      statements: 60,
    },
  },
  moduleDirectories: ['node_modules', '<rootDir>/'],
  testPathIgnorePatterns: ['<rootDir>/.next/', '<rootDir>/node_modules/'],
  // msw 2.x and its dependency tree ship ESM-only builds with bare `export`
  // statements. node_modules is excluded from transformation by default, so
  // requiring them threw `SyntaxError: Unexpected token 'export'` and every
  // suite failed before running — Refs #70. These packages must be transformed;
  // the rest of node_modules stays excluded so the run remains fast.
  transformIgnorePatterns: [
    '/node_modules/(?!(msw|@mswjs|until-async|@bundled-es-modules|strict-event-emitter|outvariant|is-node-process|headers-polyfill|graphql|tough-cookie|universalify)/)',
    '^.+\\.module\\.(css|sass|scss)$',
  ],
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
const baseConfig = createJestConfig(customJestConfig)

/**
 * next/jest APPENDS our transformIgnorePatterns to its own rather than
 * replacing them, and its list starts with a blanket `/node_modules/`. Jest
 * skips transforming a module when ANY pattern matches, so that blanket entry
 * silently cancelled the msw allowlist above — msw's ESM-only dependencies kept
 * throwing `SyntaxError: Unexpected token 'export'` and all 16 suites stayed at
 * 0 executed tests even with the allowlist present.
 *
 * createJestConfig returns an async function, so the merge has to happen after
 * awaiting it. Dropping the bare `/node_modules/` entry leaves our negative
 * lookahead as the only node_modules rule — everything except the listed ESM
 * packages is still excluded, so the run stays fast.
 *
 * Refs #70.
 */
module.exports = async (...args) => {
  const config = await baseConfig(...args)

  config.transformIgnorePatterns = (config.transformIgnorePatterns || []).filter(
    (pattern) => pattern !== '/node_modules/'
  )

  return config
}
