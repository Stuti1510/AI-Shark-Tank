import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { SHARK_IDS } from '../engine/sharks';
import type { SharkId } from '../engine/types';

/** Every page has an address and a depth. Going to a deeper page takes the cage down. */
export type Route =
  | { page: 'home' | 'investors' | 'check' | 'how' | 'log' | 'pitch' | 'lost' }
  | { page: 'investor'; id: SharkId }
  | { page: 'result'; id: string };

export const DEPTH: Record<Route['page'], number> = { home: 0, investors: 0.24, investor: 0.32, check: 0.5, how: 0.72, log: 1, result: 0.9, pitch: 0.12, lost: 1 };

// Static previews cannot serve arbitrary addresses, so that build keeps the page name after a #.
const HASH = import.meta.env.VITE_ROUTER === 'hash';
const BASE = new URL(import.meta.env.BASE_URL, HASH ? document.baseURI : location.origin);

/** An address on our own server. */
export const api = (path: string) => new URL(path, BASE);

export function parse(path: string): Route {
  const [a = '', b = ''] = path.replace(/^[/#]+|\/+$/g, '').split(HASH ? '-' : '/');
  const rest = path.replace(/^[/#]+/, '').slice(a.length + 1);
  if (!a) return { page: 'home' };
  if (a === 'investors') return !b ? { page: 'investors' } : SHARK_IDS.includes(b as SharkId) ? { page: 'investor', id: b as SharkId } : { page: 'lost' };
  if (a === 'check' && !b) return { page: 'check' };
  if (a === 'how' && !b) return { page: 'how' };
  if (a === 'log' && !b) return { page: 'log' };
  if (a === 'pitch' && !b) return { page: 'pitch' };
  if (a === 'r' && /^[\w-]{1,20}$/.test(rest)) return { page: 'result', id: rest };
  return { page: 'lost' };
}

/** `path` is written the plain way, such as "investors/margo". */
export const href = (path: string) => (HASH ? `#${path.replace('/', '-')}` : `/${path}`);
const here = () => parse(HASH ? location.hash : location.pathname);

const listeners = new Set<() => void>();
export function go(path: string) {
  if (HASH) { location.hash = path.replace('/', '-'); return; }
  if (location.pathname === `/${path}`) return;
  history.pushState(null, '', `/${path}`);
  for (const f of listeners) f();
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** The current page, changed while a wave covers the screen. */
export function useRoute() {
  const [route, set] = useState(here);
  const [wave, setWave] = useState<'down' | 'up'>();
  useEffect(() => {
    let swap: ReturnType<typeof setTimeout>;
    let clear: ReturnType<typeof setTimeout>;
    let shown = here();
    const change = () => {
      const next = here();
      const from = shown;
      shown = next;
      clearTimeout(swap); clearTimeout(clear);
      const show = () => { set(next); scrollTo({ top: 0, behavior: 'instant' }); };
      if (calm.matches || from.page === next.page) { setWave(undefined); show(); return; }
      setWave(DEPTH[next.page] >= DEPTH[from.page] ? 'down' : 'up');
      swap = setTimeout(show, 330);
      clear = setTimeout(() => setWave(undefined), 760);
    };
    listeners.add(change);
    addEventListener('popstate', change);
    if (HASH) addEventListener('hashchange', change);
    return () => { listeners.delete(change); removeEventListener('popstate', change); removeEventListener('hashchange', change); clearTimeout(swap); clearTimeout(clear); };
  }, []);
  return { route, wave };
}

export function Link({ to, children, className, current, label }: { to: string; children: ReactNode; className?: string; current?: boolean; label?: string }) {
  const click = (e: MouseEvent) => { if (HASH || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to); };
  return <a href={href(to)} className={className} onClick={click} aria-current={current ? 'page' : undefined} aria-label={label}>{children}</a>;
}
