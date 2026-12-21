import type { Summary } from '../engine/types';

/** Past pitches, kept in this browser only. */
export interface Entry { at: number; summary: Summary }
const KEY = 'chum.log';

export function readLog(): Entry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Entry[]; return Array.isArray(v) ? v.filter((e) => e?.summary?.ledger) : []; } catch { return []; }
}
export function addToLog(summary: Summary) {
  try { localStorage.setItem(KEY, JSON.stringify([{ at: Date.now(), summary }, ...readLog()].slice(0, 30))); } catch { /* private windows may refuse */ }
}
export function clearLog() { try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ } }
