import { WebSocket } from 'ws';
import { SHARKS } from '../engine/sharks';
import type { SharkId } from '../engine/types';

const DEEPGRAM = process.env.DEEPGRAM_URL ?? 'https://api.deepgram.com';
export const TTS_RATE = 24_000;

/** Streaming speech to text. Audio goes in as 16 kHz mono PCM, text comes out while the words are still being said. */
export class Ears {
  private ws: WebSocket;
  private waiting: Buffer[] = [];
  private alive: NodeJS.Timeout;

  constructor(key: string, onText: (text: string, final: boolean) => void, onFail: () => void) {
    const q = new URLSearchParams({ model: 'nova-3', encoding: 'linear16', sample_rate: '16000', interim_results: 'true', smart_format: 'true', endpointing: '250' });
    this.ws = new WebSocket(`${DEEPGRAM.replace(/^http/, 'ws')}/v1/listen?${q}`, { headers: { authorization: `Token ${key}` } });
    this.ws.on('open', () => { for (const b of this.waiting) this.ws.send(b); this.waiting = []; });
    this.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      const text = m.channel?.alternatives?.[0]?.transcript as string | undefined;
      if (m.type === 'Results' && text) onText(text, !!m.is_final);
    });
    let failed = false;
    const fail = () => { if (!failed) { failed = true; onFail(); } };
    this.ws.on('error', (e) => { console.error('stt', e.message); fail(); });
    this.ws.on('close', fail);
    this.alive = setInterval(() => { if (this.ws.readyState === WebSocket.OPEN) this.ws.send('{"type":"KeepAlive"}'); }, 5000);
  }

  hear(pcm: Buffer) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(pcm);
    else if (this.waiting.length < 200) this.waiting.push(pcm);
  }

  close() { clearInterval(this.alive); this.ws.removeAllListeners('close'); this.ws.close(); }
}

/**
 * Text to speech for one line. Every clause is requested the moment it is written, so clause two is
 * already being made while clause one is playing, but audio is always handed over in order.
 */
export class Mouth {
  private abort = new AbortController();
  private tail: Promise<void> = Promise.resolve();

  constructor(private key: string, private shark: SharkId, private send: (seq: number, pcm: Buffer | null) => void) {}

  say(seq: number, text: string) {
    const res = fetch(`${DEEPGRAM}/v1/speak?model=${SHARKS[this.shark].voice.aura}&encoding=linear16&sample_rate=${TTS_RATE}&container=none`, {
      method: 'POST', signal: this.abort.signal,
      headers: { authorization: `Token ${this.key}`, 'content-type': 'application/json' }, body: JSON.stringify({ text }),
    });
    res.catch(() => undefined);
    this.tail = this.tail.then(async () => {
      try {
        const r = await res;
        if (!r.ok || !r.body) throw new Error(`tts ${r.status}`);
        let odd: Buffer = Buffer.alloc(0);
        for await (const part of r.body as unknown as AsyncIterable<Uint8Array>) {
          // Samples are two bytes. A network chunk can end halfway through one.
          const b = Buffer.concat([odd, part]);
          const even = b.length - (b.length % 2);
          odd = b.subarray(even);
          if (even) this.send(seq, b.subarray(0, even));
        }
      } catch (e) {
        if (!this.abort.signal.aborted) console.error('tts', (e as Error).message);
      }
      // An empty frame marks the end of the clause, and lets the browser move on if it failed.
      if (!this.abort.signal.aborted) this.send(seq, null);
    });
  }

  stop() { this.abort.abort(); }
}
