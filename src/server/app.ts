import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { Room } from '../engine/room';
import { ScriptedBrain } from '../engine/script';
import type { Brain, RoomEvent, RoomInput } from '../engine/types';
import { LlmBrain, type LlmConfig } from './llm';
import { Store } from './store';
import { Ears, Mouth, TTS_RATE } from './voice';

export interface AppConfig { publicDir: string; dbPath: string; llm?: LlmConfig; deepgramKey?: string; maxRooms?: number; maxPerIp?: number }

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const INPUTS = new Set(['partial', 'final', 'playing', 'heard', 'played', 'finishPitch', 'accept', 'decline', 'counter', 'latency']);
const MAX_SESSION = 12 * 60_000;

export function createApp(cfg: AppConfig) {
  const root = resolve(cfg.publicDir);
  const store = new Store(cfg.dbPath);
  const brain: Brain = cfg.llm ? new LlmBrain(cfg.llm) : new ScriptedBrain();
  const rooms = new Map<WebSocket, string>();

  const http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const json = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'Only GET is supported.' });
    if (url.pathname === '/healthz') return json(200, { ok: true, rooms: rooms.size });
    if (url.pathname === '/api/config') return json(200, { live: true, model: cfg.llm ? cfg.llm.model : null, studioVoice: !!cfg.deepgramKey });
    const id = url.pathname.match(/^\/api\/pitches\/([\w-]{1,20})$/)?.[1];
    if (id) { const s = store.get(id); return s ? json(200, s) : json(404, { error: 'No pitch with this link. It may have expired.' }); }

    let path: string;
    try { path = normalize(join(root, decodeURIComponent(url.pathname))); } catch { return json(400, { error: 'Bad address.' }); }
    if (path !== root && !path.startsWith(root + sep)) return json(404, { error: 'Not found.' });
    if (path === root || !existsSync(path) || !statSync(path).isFile()) {
      if (extname(path)) return json(404, { error: 'Not found.' });
      path = join(root, 'index.html');
      if (!existsSync(path)) return json(404, { error: 'The site has not been built. Run npm run build.' });
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
      'cache-control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
    });
    createReadStream(path).pipe(res);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  http.on('upgrade', (req, socket, head) => {
    const ip = address(req);
    const mine = [...rooms.values()].filter((x) => x === ip).length;
    const sameSite = !req.headers.origin || hostOf(req.headers.origin) === (req.headers['x-forwarded-host'] ?? req.headers.host);
    if (!req.url?.startsWith('/live') || !sameSite) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    if (rooms.size >= (cfg.maxRooms ?? 60) || mine >= (cfg.maxPerIp ?? 4)) { socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, (ws) => { rooms.set(ws, ip); host(ws); });
  });

  function host(ws: WebSocket) {
    let ears: Ears | undefined;
    let wantsVoice = false;
    const mouths = new Map<number, Mouth>();
    const send = (m: unknown) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };

    const emit = (e: RoomEvent) => {
      if (e.t === 'done') {
        // The transcript is the founder's. It stays in their browser and is not saved.
        e = { ...e, summary: { ...e.summary, id: store.save({ ...e.summary, transcript: [] }) } };
      }
      send(e);
      if (!wantsVoice || !cfg.deepgramKey) return;
      if (e.t === 'line') {
        const { id } = e;
        mouths.set(id, new Mouth(cfg.deepgramKey, e.shark, (seq, pcm) => {
          if (ws.readyState !== ws.OPEN) return;
          const head = Buffer.alloc(8);
          head.writeUInt32LE(id, 0);
          head.writeUInt32LE(seq, 4);
          ws.send(pcm ? Buffer.concat([head, pcm]) : head);
        }));
      }
      if (e.t === 'chunk') mouths.get(e.id)?.say(e.seq, e.text);
      if (e.t === 'cancel') { mouths.get(e.id)?.stop(); mouths.delete(e.id); }
    };

    const room = new Room({ brain, emit });
    const clock = setInterval(() => room.tick(), 60);
    const limit = setTimeout(() => ws.close(1000, 'time'), MAX_SESSION);
    send({ t: 'hello', studioVoice: !!cfg.deepgramKey, rate: TTS_RATE });

    ws.on('message', (raw, binary) => {
      if (binary) { ears?.hear(raw as Buffer); return; }
      let m: { t?: string; on?: boolean; text?: unknown };
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.t === 'voice') { wantsVoice = !!m.on; return; }
      if (m.t === 'mic') {
        ears?.close();
        ears = m.on && cfg.deepgramKey ? new Ears(cfg.deepgramKey, (text, final) => { send({ t: 'youSaid', text, final }); room.input({ t: final ? 'final' : 'partial', text }); }, () => send({ t: 'micFailed' })) : undefined;
        return;
      }
      if (!m.t || !INPUTS.has(m.t)) return;
      if ((m.t === 'partial' || m.t === 'final') && (typeof m.text !== 'string' || m.text.length > 4000)) return;
      // One founder's bad message must never take the other rooms down.
      try { room.input(m as RoomInput); } catch (err) { console.error('input', err); }
    });
    ws.on('error', () => undefined);
    ws.on('close', () => {
      clearInterval(clock); clearTimeout(limit);
      room.dispose(); ears?.close();
      for (const x of mouths.values()) x.stop();
      rooms.delete(ws);
    });
  }

  return http;
}

const hostOf = (o: string) => { try { return new URL(o).host; } catch { return ''; } };
const address = (r: IncomingMessage) => String(r.headers['x-forwarded-for'] ?? '').split(',')[0]!.trim() || r.socket.remoteAddress || '';
