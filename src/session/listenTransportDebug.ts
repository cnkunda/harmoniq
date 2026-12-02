import { createLogger } from '@/src/utils/logger'

const log = createLogger('[ListenTransport]')

/**
 * Optional dev logging for stem/tab transport (loop wrap, seeks). No-op in production.
 */
export function logListenTransportWrap(prevSec: number, nextSec: number): void {
  log.debug('position wrap/jump', {
    prevSec: Math.round(prevSec * 1000) / 1000,
    nextSec: Math.round(nextSec * 1000) / 1000,
  })
}
