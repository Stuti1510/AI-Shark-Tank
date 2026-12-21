import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';

/** A stand-in for the language model and the voice service, on one local port. */
const asked: { path: string; body: string; auth?: string }[] = [];
let fake: Server;
let app: Server;
let base = '';

const listen = (s: Server) => new Promise<number>((r) => s.listen(0, () => r((s.address() as AddressInfo).port)));

beforeAll(async () => {
  fake = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    asked.push({ path: req.url!, body, auth: req.headers.authorization });
    if (req.url!.startsWith('/v1/speak')) { res.write(Buffer.alloc(2401)); setTimeout(() => res.end(Buffer.alloc(2399)), 10); return; }
    if (!body.includes('"stream":true')) { res.end(JSON.stringify({ choices: [{ message: { content: '{"margo":3}' } }] })); return; }
    for (const w of ['Hold', ' on', ' a second,', ' what', ' does', ' one', ' cost', ' you?']) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
  new WebSocketServer({ server: fake }).on('connection', (ws) => ws.on('message', (_d, binary) => {
    if (binary) ws.send(JSON.stringify({ type: 'Results', is_final: true, channel: { alternatives: [{ transcript: 'we make a bottle that glows' }] } }));
  }));
  const port = await listen(fake);
  process.env.DEEPGRAM_URL = `http://localhost:${port}`;
  const { createApp } = await import('../src/server/app');
  app = createApp({ publicDir: 'src', dbPath: ':memory:', llm: { url: `http://localhost:${port}`, key: 'k', model: 'openai/gpt-oss-120b' }, deepgramKey: 'dg' });
  base = `localhost:${await listen(app)}`;
});
afterAll(() => { app.closeAllConnections(); app.close(); fake.closeAllConnections(); fake.close(); });

class Client {
  events: any[] = [];
  audio: Buffer[] = [];
  ws = new WebSocket(`ws://${base}/live`);
  constructor() { this.ws.on('message', (d, bin) => (bin ? this.audio.push(d as Buffer) : this.events.push(JSON.parse(String(d))))); }
  open() { return new Promise((r) => this.ws.on('open', r)); }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async wait(f: (e: any) => boolean, ms = 6000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const e = this.events.find(f); if (e) return e; await new Promise((r) => setTimeout(r, 15)); }
    throw new Error('timed out');
  }
}

describe('server', () => {
  it('streams a model reply and its voice over one socket', async () => {
    const c = new Client();
    await c.open();
    c.send({ t: 'voice', on: true });
    c.send({ t: 'final', text: 'We make a water bottle that glows. We sell it for $20 and it costs us $6 to make. We are asking for $100k for 10% of the company, and we made $90k last year.' });
    c.send({ t: 'finishPitch' });
    const line = await c.wait((e) => e.t === 'line');
    await c.wait((e) => e.t === 'lineEnd');
    const text = c.events.filter((e) => e.t === 'chunk' && e.id === line.id).map((e) => e.text).join(' ');
    expect(text).toContain('Hold on a second, what does one cost you?');
    await new Promise((r) => setTimeout(r, 120));
    expect(c.audio.every((a) => a.length % 2 === 0)).toBe(true);
    expect(c.audio.reduce((n, a) => n + a.length - 8, 0)).toBe(4800 * c.events.filter((e) => e.t === 'chunk').length);
    expect(asked.find((a) => a.path === '/chat/completions')?.auth).toBe('Bearer k');
    c.ws.close();
  });

  it('turns microphone audio into turns', async () => {
    const c = new Client();
    await c.open();
    c.send({ t: 'mic', on: true });
    c.ws.send(Buffer.alloc(640));
    c.send({ t: 'finishPitch' });
    await c.wait((e) => e.t === 'phase' && e.phase === 'grill');
    c.ws.close();
  });

  it('shrugs off nonsense', async () => {
    const c = new Client();
    await c.open();
    c.ws.send('not json'); c.send({ t: 'explode' }); c.send({ t: 'final', text: 5 }); c.send({ t: 'counter', shark: 'nobody', amount: 1, equity: 1 });
    c.send({ t: 'finishPitch' });
    await c.wait((e) => e.t === 'phase' && e.phase === 'grill');
    c.ws.close();
  });

  it('refuses other sites and escaping paths', async () => {
    const ws = new WebSocket(`ws://${base}/live`, { origin: 'https://evil.example' });
    expect(await new Promise((r) => ws.on('error', (e) => r(e.message)))).toContain('403');
    expect((await fetch(`http://${base}/..%2fpackage.json`)).status).toBe(404);
    expect((await fetch(`http://${base}/api/pitches/nope`)).status).toBe(404);
  });
});
