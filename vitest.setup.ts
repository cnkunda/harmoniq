import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react-native'

// RNTL 14's render/cleanup are async and it only auto-registers afterEach when the
// runner exposes a global `afterEach`. Vitest runs with `globals: false`, so register
// the cleanup explicitly to avoid unmounted trees bleeding between tests.
afterEach(async () => {
  await cleanup()
})
