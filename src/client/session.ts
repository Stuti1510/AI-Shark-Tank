import { Room } from '../engine/room';
import { ScriptedBrain } from '../engine/script';
import type { RoomEvent, RoomInput } from '../engine/types';

export type ServerEvent = RoomEvent | { t: 'hello'; studioVoice: boolean; rate: number } | { t: 'micFailed' } | { t: 'youSaid'; text: string; final: boolean } | { t: 'lost' };

export interface Session {
  send(m: RoomInput | { t: 'mic'; on: boolean } | { t: 'voice'; on: boolean }): void;
  audio(pcm: ArrayBuffer): void;
  close(): void;
}

export interface Config { live: boolean; model: string | null; studioVoice: boolean }

/** Asks whether a server is behind this page. On static hosting there is none, and the room runs in the tab. */
export async function findServer(): Promise<Config | null> {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await fetch(new URL('api/config', document.baseURI), { signal: AbortSignal.timeout(2500) });
    const c = r.ok ? ((await r.json()) as Config) : null;
    return c?.live ? c : null;
  } catch { return null; }
}

export function openSession(config: Config | null, on: (e: ServerEvent) => void, onAudio: (frame: ArrayBuffer) => void): Session {
  return config ? remote(on, onAudio) : local(on);
}

function remote(on: (e: ServerEvent) => void, onAudio: (frame: ArrayBuffer) => void): Session {
  const url = new URL('live', document.baseURI);
  url.protocol = url.protocol.replace('http', 'ws');
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  const queue: (string | ArrayBuffer)[] = [];
  const push = (m: string | ArrayBuffer) => { if (ws.readyState === WebSocket.OPEN) ws.send(m); else if (queue.length < 400) queue.push(m); };
  let mine = true;
  ws.onopen = () => { for (const m of queue.splice(0)) ws.send(m); };
  ws.onmessage = (e) => (typeof e.data === 'string' ? on(JSON.parse(e.data) as ServerEvent) : onAudio(e.data as ArrayBuffer));
  ws.onclose = () => { if (mine) on({ t: 'lost' }); };
  return { send: (m) => push(JSON.stringify(m)), audio: push, close: () => { mine = false; ws.close(); } };
}

/** The very same Room the server runs, inside the page. */
function local(on: (e: ServerEvent) => void): Session {
  let room: Room | undefined;
  let clock: ReturnType<typeof setInterval>;
  let closed = false;
  queueMicrotask(() => {
    if (closed) return;
    on({ t: 'hello', studioVoice: false, rate: 0 });
    room = new Room({ brain: new ScriptedBrain(), emit: on });
    clock = setInterval(() => room!.tick(), 60);
  });
  return {
    send: (m) => { if (m.t !== 'mic' && m.t !== 'voice') room?.input(m); },
    audio: () => undefined,
    close: () => { closed = true; clearInterval(clock); room?.dispose(); },
  };
}
