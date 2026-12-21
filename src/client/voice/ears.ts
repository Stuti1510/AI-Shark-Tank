/** Listening. Two ways to turn a voice into text, one way to measure how loud it is. */

export type OnText = (text: string, final: boolean) => void;

/** Shared so the water can move with the founder's voice. */
export const loudness = { mic: 0, shark: 0 };

interface Recogniser extends EventTarget {
  continuous: boolean; interimResults: boolean; lang: string;
  start(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}
const Recognition = (globalThis as unknown as Record<string, new () => Recogniser>)['SpeechRecognition'] ?? (globalThis as unknown as Record<string, new () => Recogniser>)['webkitSpeechRecognition'];

export const canListen = () => !!Recognition && !!navigator.mediaDevices?.getUserMedia;
export const canStream = () => !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined';

export interface Listener { stop(): void }

/** The recogniser built into Chrome, Edge and Safari. */
export async function browserEars(onText: OnText, onFail: (why: string) => void): Promise<Listener> {
  let on = true;
  let quickEnds = 0;
  let startedAt = 0;
  const r = new Recognition!();
  r.continuous = true;
  r.interimResults = true;
  const india = /Calcutta|Kolkata/.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
  r.lang = india ? 'en-IN' : /^en/i.test(navigator.language) ? navigator.language : 'en-US';
  r.onresult = (e) => {
    let partial = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]!;
      if (res.isFinal) { onText(res[0]!.transcript, true); partial = ''; } else partial += res[0]!.transcript;
    }
    if (partial.trim()) onText(partial, false);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { on = false; onFail('The microphone is blocked. Allow it in the address bar, or type instead.'); }
    if (e.error === 'network') { on = false; onFail('This browser could not reach its speech service. Type instead.'); }
  };
  // Browsers stop listening after a silence. Start again unless it is failing in a tight loop.
  r.onend = () => {
    if (!on) return;
    quickEnds = performance.now() - startedAt < 400 ? quickEnds + 1 : 0;
    if (quickEnds > 5) { on = false; onFail('Listening keeps stopping. Type instead.'); return; }
    setTimeout(() => { if (on) { startedAt = performance.now(); r.start(); } }, 120);
  };
  startedAt = performance.now();
  r.start();
  // Phones will not share the microphone between a meter and the recogniser.
  const meter = matchMedia('(pointer: fine)').matches ? await level().catch(() => undefined) : undefined;
  return { stop() { on = false; r.abort(); meter?.(); } };
}

async function level() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext();
  const node = ctx.createAnalyser();
  node.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(node);
  const data = new Uint8Array(node.fftSize);
  const id = setInterval(() => {
    node.getByteTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += ((v - 128) / 128) ** 2;
    loudness.mic = Math.min(1, Math.sqrt(sum / data.length) * 5);
  }, 40);
  return () => { clearInterval(id); loudness.mic = 0; stream.getTracks().forEach((t) => t.stop()); void ctx.close(); };
}

const WORKLET = `
class Pcm extends AudioWorkletProcessor {
  constructor() { super(); this.pos = 0; this.out = new Int16Array(640); this.n = 0; this.sum = 0; this.count = 0; }
  process([input]) {
    const ch = input[0];
    if (!ch) return true;
    const step = sampleRate / 16000;
    let i = this.pos;
    for (; i < ch.length; i += step) {
      const from = Math.floor(i), to = Math.min(ch.length, Math.max(from + 1, Math.floor(i + step)));
      let v = 0; for (let k = from; k < to; k++) v += ch[k];
      v = Math.max(-1, Math.min(1, v / (to - from)));
      this.sum += v * v;
      this.out[this.n++] = v * 32767;
      if (this.n === 640) { const b = this.out.slice(); this.port.postMessage({ b: b.buffer, l: Math.sqrt(this.sum / 640) }, [b.buffer]); this.n = 0; this.sum = 0; }
    }
    this.pos = i - ch.length;
    return true;
  }
}
registerProcessor('pcm', Pcm);`;

/** Sends 40 ms frames of 16 kHz audio to the server. The browser removes the investors' own voices first. */
export async function streamedEars(send: (pcm: ArrayBuffer) => void): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(ctx, 'pcm');
  node.port.onmessage = (e: MessageEvent<{ b: ArrayBuffer; l: number }>) => { loudness.mic = Math.min(1, e.data.l * 5); send(e.data.b); };
  ctx.createMediaStreamSource(stream).connect(node);
  return { stop() { loudness.mic = 0; stream.getTracks().forEach((t) => t.stop()); void ctx.close(); } };
}
