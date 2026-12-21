import { SHARKS } from '../../engine/sharks';
import type { SharkId } from '../../engine/types';
import { loudness } from './ears';

/**
 * Speaking. The room needs three facts back from any loudspeaker: when a line became audible, how many
 * characters have been heard so far, and when it finished. Everything about being talked over rests on
 * the second one.
 */
export interface MouthEvents {
  playing(id: number): void;
  heard(id: number, chars: number): void;
  played(id: number): void;
}

export interface Mouth {
  line(id: number, shark: SharkId): void;
  chunk(id: number, seq: number, text: string): void;
  end(id: number): void;
  cancel(id: number): void;
  audio?(frame: ArrayBuffer): void;
  mute(on: boolean): void;
  close(): void;
}

interface Current { id: number; shark: SharkId; parts: string[]; next: number; offset: number; ended: boolean; started: boolean; busy: boolean }

/** The voices that come with the operating system. Costs nothing and starts almost at once. */
export class BrowserMouth implements Mouth {
  private cur?: Current;
  private timer?: ReturnType<typeof setInterval>;
  private muted = false;
  private pulse: ReturnType<typeof setInterval>;
  private cast = new Map<SharkId, SpeechSynthesisVoice>();

  constructor(private on: MouthEvents) {
    this.pulse = setInterval(() => { loudness.shark = this.cur?.busy ? 0.35 + Math.random() * 0.5 : loudness.shark * 0.6; }, 70);
    if ('speechSynthesis' in window) { this.pick(); speechSynthesis.onvoiceschanged = () => this.pick(); }
  }

  /** Five different voices where the machine has them, five pitches of the same one where it does not. */
  private pick() {
    const all = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
    const used = new Set<SpeechSynthesisVoice>();
    for (const s of Object.values(SHARKS)) {
      const female = /female|woman|zira|hazel|susan|samantha|karen|moira|tessa|fiona|heera|neerja|aria|jenny|libby|sonia|natasha|catherine|linda|victoria/i;
      const male = /\bmale|david|mark|george|daniel|alex|fred|ravi|prabhat|guy|ryan|william|james|oliver|rishi|gordon/i;
      const score = (v: SpeechSynthesisVoice) => {
        const accent = s.voice.accent.indexOf(v.lang.replace('_', '-'));
        const hers = female.test(v.name);
        const his = !hers && male.test(v.name);
        return (accent < 0 ? 0 : 4 - accent) + (s.voice.female ? +hers - +his : +his - +hers) * 6 + (/natural|online|google|premium|enhanced/i.test(v.name) ? 2 : 0) - (used.has(v) ? 7 : 0);
      };
      const best = [...all].sort((a, b) => score(b) - score(a))[0];
      if (best) { used.add(best); this.cast.set(s.id, best); }
    }
  }

  line(id: number, shark: SharkId) { this.stop(); this.cur = { id, shark, parts: [], next: 0, offset: 0, ended: false, started: false, busy: false }; }
  chunk(id: number, _seq: number, text: string) { if (this.cur?.id === id) { this.cur.parts.push(text); this.advance(); } }
  end(id: number) { if (this.cur?.id === id) { this.cur.ended = true; this.advance(); } }
  cancel(id: number) { if (this.cur?.id === id) this.stop(); }
  mute(on: boolean) { this.muted = on; if (on && this.cur?.busy) { speechSynthesis?.cancel(); } }
  close() { this.stop(); clearInterval(this.pulse); loudness.shark = 0; }

  private stop() {
    this.cur = undefined;
    clearInterval(this.timer);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }

  private advance() {
    const c = this.cur;
    if (!c || c.busy) return;
    const text = c.parts[c.next];
    if (text === undefined) {
      if (c.ended) { this.cur = undefined; this.on.played(c.id); }
      return;
    }
    c.busy = true;
    c.next++;
    const start = () => { if (!c.started) { c.started = true; this.on.playing(c.id); } };
    let over = false;
    const finish = () => {
      if (over || this.cur !== c) return;
      over = true;
      clearInterval(this.timer);
      c.offset += text.length + 1;
      this.on.heard(c.id, c.offset);
      c.busy = false;
      this.advance();
    };
    // Some engines never report word positions, so a clock estimates them and real events correct it.
    const cps = 15 * SHARKS[c.shark].voice.rate;
    let from = performance.now();
    let base = 0;
    let running = false;
    const clock = () => {
      clearInterval(this.timer);
      running = true;
      from = performance.now();
      start();
      this.timer = setInterval(() => {
        const n = Math.min(text.length, base + ((performance.now() - from) / 1000) * cps);
        this.on.heard(c.id, c.offset + Math.floor(n));
        if (silent && n >= text.length) finish();
      }, 60);
    };
    let silent = this.muted || !('speechSynthesis' in window) || !this.cast.size;
    if (silent) return clock();

    const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ' rupees '));
    const v = SHARKS[c.shark].voice;
    u.voice = this.cast.get(c.shark) ?? null;
    u.lang = u.voice?.lang ?? 'en-US';
    u.pitch = v.pitch;
    u.rate = v.rate;
    u.onstart = clock;
    u.onboundary = (e) => { if (this.cur === c) { base = Math.max(base, e.charIndex); from = performance.now(); } };
    u.onend = finish;
    const fallBack = () => { if (over || this.cur !== c) return; silent = true; if (!running) clock(); };
    u.onerror = fallBack;
    speechSynthesis.speak(u);
    // Speech that never starts (no audio device, or blocked) must not stall the pitch.
    setTimeout(() => { if (!running) fallBack(); }, 1800);
  }
}

/** Plays 24 kHz audio streamed from the server, clause by clause, with no gaps. */
export class StudioMouth implements Mouth {
  private ctx: AudioContext;
  private out: GainNode;
  private meter: AnalyserNode;
  private cur?: { id: number; texts: Map<number, string>; spans: { seq: number; from: number; to: number; done: boolean }[]; ended: boolean; started: boolean; at: number; nodes: AudioBufferSourceNode[] };
  private timer: ReturnType<typeof setInterval>;
  private data = new Uint8Array(256);

  constructor(private on: MouthEvents, private rate: number) {
    this.ctx = new AudioContext();
    void this.ctx.resume();
    this.out = this.ctx.createGain();
    this.meter = this.ctx.createAnalyser();
    this.meter.fftSize = 256;
    this.out.connect(this.meter).connect(this.ctx.destination);
    this.timer = setInterval(() => this.report(), 50);
  }

  line(id: number) { this.stop(); this.cur = { id, texts: new Map(), spans: [], ended: false, started: false, at: 0, nodes: [] }; }
  chunk(id: number, seq: number, text: string) { if (this.cur?.id === id) this.cur.texts.set(seq, text); }
  end(id: number) { if (this.cur?.id === id) this.cur.ended = true; }
  cancel(id: number) { if (this.cur?.id === id) this.stop(); }
  mute(on: boolean) { this.out.gain.value = on ? 0 : 1; }
  close() { this.stop(); clearInterval(this.timer); loudness.shark = 0; void this.ctx.close(); }

  audio(frame: ArrayBuffer) {
    const head = new DataView(frame);
    const c = this.cur;
    if (!c || head.getUint32(0, true) !== c.id) return;
    const seq = head.getUint32(4, true);
    let span = c.spans.find((s) => s.seq === seq);
    if (!span) { const from = Math.max(c.at, this.ctx.currentTime + 0.03); span = { seq, from, to: from, done: false }; c.spans.push(span); }
    if (frame.byteLength === 8) { span.done = true; return; }
    const pcm = new Int16Array(frame, 8);
    const buf = this.ctx.createBuffer(1, pcm.length, this.rate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i]! / 32768;
    const node = this.ctx.createBufferSource();
    node.buffer = buf;
    node.connect(this.out);
    const at = Math.max(c.at, this.ctx.currentTime + 0.03);
    node.start(at);
    c.at = span.to = at + buf.duration;
    c.nodes.push(node);
  }

  private stop() { for (const n of this.cur?.nodes ?? []) { try { n.stop(); } catch { /* already over */ } } this.cur = undefined; }

  private report() {
    this.meter.getByteTimeDomainData(this.data);
    let sum = 0;
    for (const v of this.data) sum += ((v - 128) / 128) ** 2;
    loudness.shark = Math.min(1, Math.sqrt(sum / this.data.length) * 5);
    const c = this.cur;
    if (!c) return;
    const now = this.ctx.currentTime;
    if (!c.started && c.spans[0] && c.spans[0].to > c.spans[0].from && now >= c.spans[0].from) { c.started = true; this.on.playing(c.id); }
    let chars = 0;
    for (const s of c.spans) {
      const len = (c.texts.get(s.seq)?.length ?? 0) + 1;
      if (s.done && now >= s.to) chars += len;
      // While a clause is still downloading its true length is unknown, so assume ordinary speech.
      else if (now > s.from) chars += Math.min(len - 1, Math.floor(s.done ? (len * (now - s.from)) / (s.to - s.from || 1) : (now - s.from) * 15));
    }
    if (chars) this.on.heard(c.id, chars);
    if (c.ended && c.spans.length >= c.texts.size && c.spans.every((s) => s.done && now >= s.to)) { this.cur = undefined; this.on.played(c.id); }
  }
}
