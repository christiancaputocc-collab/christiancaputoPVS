/**
 * PVS-028d addendum §1 (INV-4 live read): turn the camera's continuous barcode callbacks into one
 * stable, complete decode. The phone viewfinder auto-commits the accepted value into the existing
 * identify pipeline; there is no shutter.
 */

/** Shortest value treated as a complete code (EAN-8 is 8; leaves room for short Code 39 tags). */
export const LIVE_SCAN_MIN_LENGTH = 6;
/** Same value seen this many times in a row before it is accepted. */
export const LIVE_SCAN_CONFIRMATIONS = 2;
/** Reads further apart than this start over. */
export const LIVE_SCAN_WINDOW_MS = 1500;

export interface LiveScanState {
  candidate: string | null;
  count: number;
  lastAt: number;
}

export const INITIAL_LIVE_SCAN: LiveScanState = { candidate: null, count: 0, lastAt: 0 };

/**
 * Feed one camera read. Returns the next state and, once the same complete value has been read
 * `LIVE_SCAN_CONFIRMATIONS` times within the window, the value to commit (then resets).
 */
export function nextLiveScan(
  state: LiveScanState,
  raw: string | null | undefined,
  now: number,
): { state: LiveScanState; accept: string | null } {
  const value = (raw ?? '').trim();
  if (value.length < LIVE_SCAN_MIN_LENGTH) return { state, accept: null };
  const fresh = now - state.lastAt <= LIVE_SCAN_WINDOW_MS;
  const count = fresh && state.candidate === value ? state.count + 1 : 1;
  if (count >= LIVE_SCAN_CONFIRMATIONS) {
    return { state: INITIAL_LIVE_SCAN, accept: value };
  }
  return { state: { candidate: value, count, lastAt: now }, accept: null };
}
