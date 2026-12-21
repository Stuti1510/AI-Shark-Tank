import { useCallback, useEffect, useRef, useState } from 'react';
import { SHARKS, SHARK_IDS } from '../engine/sharks';
import { isEcho } from '../engine/speech';
import type { IntentKind, LedgerRow, Phase, RoomEvent, SharkId, SharkState, Summary, Finding } from '../engine/types';
import { addToLog } from './log';
import { findServer, openSession, type Config, type ServerEvent, type Session } from './session';
import { browserEars, canListen, canStream, streamedEars, type Listener } from './voice/ears';
import { BrowserMouth, StudioMouth, type Mouth } from './voice/mouth';
import { snap, splash } from './voice/sounds';

export interface Line { id: number; shark: SharkId; kind: IntentKind; text: string; heard: number; cut?: boolean; over?: boolean }

export interface TankState {
  phase: Phase | 'ready';
  phaseAt: number;
  msLeft: number;
  sharks: Record<SharkId, SharkState>;
  line?: Line;
  founder: string;
  bids: { shark: SharkId; urgency: number; reason: string }[];
  bar: number;
  rows: LedgerRow[];
  findings: Finding[];
  currency: string;
  latency: number[];
  headStart?: number;
  jolt: number;
  summary?: Summary;
  notice?: string;
  mic: boolean;
  muted: boolean;
  config: Config | null | undefined;
}

const fresh = (): TankState => ({
  phase: 'ready', phaseAt: 0, msLeft: 0, founder: '', bids: [], bar: 1, rows: [], findings: [], currency: '$', latency: [], jolt: 0, mic: false, muted: false, config: undefined,
  sharks: Object.fromEntries(SHARK_IDS.map((id) => [id, { conviction: SHARKS[id].start, out: false, spoke: 0 }])) as TankState['sharks'],
});

export function useTank() {
  const [state, set] = useState(fresh);
  const patch = useCallback((p: Partial<TankState> | ((s: TankState) => Partial<TankState>)) => set((s) => ({ ...s, ...(typeof p === 'function' ? p(s) : p) })), []);
  const session = useRef<Session | undefined>(undefined);
  const mouth = useRef<Mouth | undefined>(undefined);
  const ears = useRef<Listener | undefined>(undefined);
  const config = useRef<Config | null | undefined>(undefined);
  /** When the founder last made a sound, while a reply is still owed. */
  const spokeAt = useRef(0);
  /** What is, or was just, coming out of the speakers. */
  const onAir = useRef('');
  const kinds = useRef(new Map<number, IntentKind>());

  useEffect(() => {
    void findServer().then((c) => { config.current = c; patch({ config: c }); });
    return () => shut();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function shut() {
    ears.current?.stop(); ears.current = undefined;
    mouth.current?.close(); mouth.current = undefined;
    session.current?.close(); session.current = undefined;
  }

  const voice = useRef({
    playing(id: number) {
      session.current?.send({ t: 'playing', id });
      const kind = kinds.current.get(id);
      if (spokeAt.current && kind !== 'interrupt' && kind !== 'nudge') {
        const ms = Math.round(performance.now() - spokeAt.current);
        session.current?.send({ t: 'latency', ms });
        patch((s) => ({ latency: [...s.latency, ms].slice(-20) }));
      }
      spokeAt.current = 0;
    },
    heard(id: number, chars: number) {
      session.current?.send({ t: 'heard', id, chars });
      patch((s) => (s.line?.id === id ? { line: { ...s.line, heard: Math.max(s.line.heard, chars) } } : {}));
    },
    played(id: number) {
      patch((s) => (s.line?.id === id ? { line: { ...s.line, heard: s.line.text.length, over: true } } : {}));
      session.current?.send({ t: 'played', id });
    },
  });

  /** Shows the founder's words, unless they are only an investor's voice coming back round. */
  const noteFounder = useCallback((t: string) => {
    if (onAir.current && isEcho(t, onAir.current)) return;
    spokeAt.current = performance.now();
    patch({ founder: t });
  }, [patch]);

  const onEvent = useCallback((e: ServerEvent) => {
    switch (e.t) {
      case 'hello': return;
      case 'phase': return patch({ phase: e.phase, phaseAt: performance.now(), msLeft: e.msLeft });
      case 'line':
        kinds.current.set(e.id, e.kind);
        onAir.current = '';
        mouth.current?.line(e.id, e.shark);
        if (e.kind === 'interrupt') snap();
        if (e.kind === 'out') splash();
        return patch((s) => ({ line: { id: e.id, shark: e.shark, kind: e.kind, text: '', heard: 0 }, founder: '', bids: [], jolt: e.kind === 'interrupt' ? s.jolt + 1 : s.jolt }));
      case 'youSaid': return noteFounder(e.text);
      case 'chunk':
        onAir.current += `${e.text} `;
        mouth.current?.chunk(e.id, e.seq, e.text);
        return patch((s) => (s.line?.id === e.id ? { line: { ...s.line, text: `${s.line.text} ${e.text}`.trim() } } : {}));
      case 'lineEnd': return mouth.current?.end(e.id);
      case 'cancel':
        mouth.current?.cancel(e.id);
        return patch((s) => (s.line?.id === e.id ? { line: { ...s.line, cut: true, over: true } } : {}));
      case 'sharks': return patch({ sharks: e.sharks });
      case 'bids': return patch({ bids: e.bids, bar: e.bar });
      case 'ledger': return patch({ rows: e.rows, findings: e.findings, currency: e.currency });
      case 'speculation': return e.outcome === 'used' ? patch({ headStart: e.savedMs }) : undefined;
      case 'done':
        ears.current?.stop(); ears.current = undefined;
        addToLog(e.summary);
        return patch({ phase: 'done', summary: e.summary, mic: false });
      case 'micFailed':
        ears.current?.stop(); ears.current = undefined;
        return patch({ mic: false, notice: 'The voice service stopped listening. Type your next answer, or turn the microphone back on.' });
      case 'lost': return patch((s) => (s.phase === 'done' ? {} : { notice: 'The connection dropped, so this pitch is over. Start again when you are back online.' }));
    }
  }, [noteFounder, patch]);

  const hearFounder = useCallback((text: string, final: boolean, typed = false) => {
    const t = text.trim();
    if (!t) return;
    if (!typed) noteFounder(t);
    else { spokeAt.current = performance.now(); if (final) patch({ founder: t }); }
    session.current?.send(final ? { t: 'final', text: t } : { t: 'partial', text: t, ...(typed ? { typed } : {}) });
  }, [noteFounder, patch]);

  const mic = useCallback(async (on: boolean) => {
    ears.current?.stop();
    ears.current = undefined;
    if (!on) { session.current?.send({ t: 'mic', on: false }); return patch({ mic: false }); }
    try {
      if (config.current?.studioVoice && canStream()) {
        session.current?.send({ t: 'mic', on: true });
        ears.current = await streamedEars((pcm) => session.current?.audio(pcm));
      } else if (canListen()) {
        ears.current = await browserEars((t, f) => hearFounder(t, f), (why) => { ears.current = undefined; patch({ mic: false, notice: why }); });
      } else {
        return patch({ mic: false, notice: 'This browser cannot listen. Open AI Shark Tank in Chrome or Edge to pitch out loud, or type here.' });
      }
      patch({ mic: true, notice: undefined });
    } catch {
      patch({ mic: false, notice: 'The microphone is blocked. Allow it in the address bar, or type instead.' });
    }
  }, [hearFounder, patch]);

  const start = useCallback(async (withMic: boolean) => {
    shut();
    if (config.current === undefined) config.current = await findServer();
    const c = config.current ?? null;
    set((s) => ({ ...fresh(), config: c, muted: s.muted }));
    // Built inside the click, or the browser will refuse to make a sound.
    mouth.current = c?.studioVoice ? new StudioMouth(voice.current, 24_000) : new BrowserMouth(voice.current);
    session.current = openSession(c, onEvent, (f) => mouth.current?.audio?.(f));
    session.current.send({ t: 'voice', on: !!c?.studioVoice });
    if (withMic) await mic(true);
  }, [mic, onEvent]);

  const send = useCallback((m: Parameters<Session['send']>[0]) => session.current?.send(m), []);
  const mute = useCallback((on: boolean) => { mouth.current?.mute(on); patch({ muted: on }); }, [patch]);
  const quit = useCallback(() => { shut(); set((s) => ({ ...fresh(), config: s.config, muted: s.muted })); }, []);

  return { state, start, mic, mute, send, quit, type: (t: string, final: boolean) => hearFounder(t, final, true), clearNotice: () => patch({ notice: undefined }) };
}
export type Tank = ReturnType<typeof useTank>;
export type { RoomEvent };
