import { bar, canInterrupt, collectBids, type FloorContext } from './floor';
import { Ledger } from './ledger';
import { digitise, findAmounts } from './numbers';
import { answerCounter, makeOffer, readReply } from './offers';
import { ScriptedBrain } from './script';
import { SHARKS, SHARK_IDS, sway } from './sharks';
import { clauses, endpointDelay, heardPart, isBackchannel, isEcho } from './speech';
import type { Bid, Brain, BrainRequest, Finding, Intent, Offer, Phase, RoomEvent, RoomInput, SharkId, SharkState, Summary, Topic, Turn } from './types';

const PITCH_MS = 75_000;
const GRILL_MS = 240_000;
const MAX_QUESTIONS = 8;
const OUT_AT = 14;
const OFFER_AT = 54;
const NUMERIC: Topic[] = ['revenue', 'margin', 'cac', 'churn', 'growth', 'price', 'valuation', 'market'];

interface Line {
  id: number;
  shark: SharkId;
  intent: Intent;
  text: string;
  heard: number;
  startedAt: number;
  touchedAt: number;
  playing: boolean;
  generated: boolean;
  seq: number;
  abort: AbortController;
}

interface Speculation { key: string; text: string; chunks: string[]; done: boolean; startedAt: number; abort: AbortController; wake?: () => void }

export interface RoomOptions { brain: Brain; emit: (e: RoomEvent) => void; now?: () => number; /** First-word deadline before the scripted line takes over. */ patience?: number }

/**
 * One pitch. Holds the only copy of the conversation, decides who has the floor, and survives being
 * talked over at any point. It has no timers of its own: the host calls tick() a few times a second,
 * which is what lets the tests run a five-minute pitch in milliseconds.
 */
export class Room {
  readonly ledger = new Ledger();
  readonly transcript: Turn[] = [];
  readonly sharks: Record<SharkId, SharkState>;
  phase: Phase = 'pitch';

  private emit: (e: RoomEvent) => void;
  private now: () => number;
  private brain: Brain;
  private backup = new ScriptedBrain();
  private patience: number;

  private started: number;
  private phaseAt: number;
  private line?: Line;
  private lastLine = '';
  private nextId = 1;
  private spec?: Speculation;

  private finals: string[] = [];
  private partial = '';
  private typed = false;
  /** Words at the front of the recogniser's current segment that were already dealt with. */
  private skip = 0;
  private segment = 0;
  private changedAt = 0;
  private toldLedger = 0;

  private open: FloorContext['open'] = [];
  private lastSpoke: FloorContext['lastSpoke'] = {};
  private previous?: SharkId;
  private asked = new Set<Topic>();
  private pending?: { shark: SharkId; topic: Topic; followedUp: boolean };
  private dodge?: FloorContext['dodge'];
  private aside?: FloorContext['aside'];
  private chain = 0;
  private questions = 0;
  private idleSince = 0;
  private nudges = 0;
  private interruptedAt = -Infinity;
  private interruptions = 0;
  private bargeIns = 0;
  private dodged = 0;
  private words = 0;
  private queue: { shark: SharkId; intent: Intent }[] = [];
  private tries: Partial<Record<SharkId, number>> = {};
  private deal?: Offer;
  private latencies: number[] = [];
  private bidsAt = 0;
  private wrapUp = false;

  constructor(o: RoomOptions) {
    this.emit = o.emit;
    this.brain = o.brain;
    this.now = o.now ?? (() => Date.now());
    this.patience = o.patience ?? 1400;
    this.started = this.phaseAt = this.idleSince = this.now();
    this.sharks = Object.fromEntries(SHARK_IDS.map((id) => [id, { conviction: SHARKS[id].start, out: false, spoke: 0 }])) as Record<SharkId, SharkState>;
    this.emit({ t: 'phase', phase: 'pitch', msLeft: PITCH_MS });
    this.sendSharks();
  }

  // ---------------------------------------------------------------- input

  input(m: RoomInput) {
    if (this.phase === 'done') return;
    switch (m.t) {
      case 'partial': return this.hearFounder(m.text, false, m.typed);
      case 'final': return this.hearFounder(m.text, true);
      case 'playing': if (this.line?.id === m.id) { this.line.playing = true; this.line.touchedAt = this.now(); } return;
      case 'heard': if (this.line?.id === m.id) { this.line.heard = Math.max(this.line.heard, m.chars); this.line.touchedAt = this.now(); } return;
      case 'played': if (this.line?.id === m.id && this.line.generated) this.finishLine(); return;
      case 'finishPitch': if (this.phase === 'pitch') { this.wrapUp = true; if (!this.line) { this.commitFounder(); if (this.phase === 'pitch') this.startGrill(); } } return;
      case 'accept': return this.accept(m.shark);
      case 'decline': if (this.phase === 'offers' && !this.queue.length) this.finish(); return;
      case 'counter': return this.counter(m.shark, m.amount, m.equity);
      case 'latency': if (m.ms > 0 && m.ms < 20_000) this.latencies.push(m.ms); return;
    }
  }

  private hearFounder(raw: string, final: boolean, typed = false) {
    const all = raw.trim().split(/\s+/).filter(Boolean);
    const now = this.now();
    if (this.line) {
      const heardWords = all.slice(this.skip);
      const text = heardWords.join(' ');
      const l = this.line;
      const immune = l.intent.kind === 'out' || l.intent.kind === 'closing' || l.intent.kind === 'offer';
      // The founder's sentence spills over the start of an interruption. That is not a barge-in.
      const spill = l.intent.kind === 'interrupt' && now - l.startedAt < 1500 && !final;
      const echo = !typed && isEcho(text, l.text);
      const noise = !typed && (isBackchannel(text) || (!final && heardWords.length < 2));
      if (spill || echo || noise || !heardWords.length) {
        this.skip = final ? 0 : spill || echo ? all.length : this.skip;
        return;
      }
      if (immune) {
        if (final) { this.finals.push(text); this.skip = 0; this.partial = ''; this.changedAt = now; this.typed = false; }
        return;
      }
      this.cancelLine();
    }
    const text = all.slice(this.skip).join(' ');
    // Recognisers run about a second behind, so the tail of a line can arrive after it has ended.
    if (!typed && text && !this.founderTalking && now - this.idleSince < 1800 && this.lastLine && isEcho(text, this.lastLine)) {
      this.skip = final ? 0 : all.length;
      return;
    }
    this.segment = all.length;
    if (final) {
      this.skip = 0;
      this.segment = 0;
      if (text) this.finals.push(text);
      this.partial = '';
      this.typed = false;
      if (text || this.finals.length) { this.changedAt = now; this.tellLedger(); }
    } else if (text !== this.partial) {
      this.partial = text;
      this.typed = typed;
      this.changedAt = now;
    }
  }

  private get buffer() { return [...this.finals, this.partial].join(' ').trim(); }
  private get founderTalking() { return this.buffer.length > 0; }

  // ---------------------------------------------------------------- clock

  tick() {
    if (this.phase === 'done') return;
    const now = this.now();
    const l = this.line;
    if (l) {
      // A closed laptop lid must not freeze the room.
      if (now - l.touchedAt > 7_000 + (l.generated ? l.text.length * 90 : 0)) this.finishLine();
      return;
    }

    if (this.founderTalking) {
      const quiet = now - this.changedAt;
      if (quiet > 450) this.tellLedger();
      else if (!this.typed) this.tellLedger(true);
      if (this.phase !== 'offers' && this.tryInterrupt()) return;
      if (this.typed) return;
      const wait = endpointDelay(this.buffer, this.phase === 'pitch');
      if (this.phase === 'grill' && quiet >= 220 && quiet < wait) this.speculate();
      if (quiet >= wait) this.commitFounder();
    } else {
      const idle = now - this.idleSince;
      const limit = this.phase === 'offers' ? 25_000 : 11_000;
      if (idle > limit && this.nudges < 4 && !this.queue.length) {
        this.nudges++;
        const who = this.pending?.shark ?? this.warmest();
        if (who && !this.sharks[who].out) {
          this.move(who, -4);
          this.speak(who, { kind: 'nudge', topic: this.pending?.topic ?? 'why' });
        }
      }
    }

    if (this.phase === 'pitch' && now - this.phaseAt > PITCH_MS && !this.line) {
      this.commitFounder();
      if (this.phase === 'pitch') this.startGrill();
    }
    this.sendBids();
  }

  // ---------------------------------------------------------------- the founder finished

  /**
   * Passes new words to the ledger. Mid-sentence, only whole clauses at least five words old are
   * passed on: recognisers keep revising the newest words, and "five" may yet become "fifty".
   */
  private tellLedger(midFlow = false) {
    const all = this.buffer.split(/\s+/).filter(Boolean);
    let upTo = all.length;
    if (midFlow) {
      upTo -= 5;
      while (upTo > this.toldLedger && !/^(and|but|so|we|with|because|which|now)$/i.test(all[upTo]!) && !/[.,;?!]$/.test(all[upTo - 1]!)) upTo--;
    }
    // Half-typed numbers would look like contradictions.
    if (this.typed) while (upTo > this.toldLedger && !/[.,;?!]$/.test(all[upTo - 1]!)) upTo--;
    if (upTo <= this.toldLedger || this.phase === 'offers') return;
    this.take(this.ledger.hear(all.slice(this.toldLedger, upTo).join(' ')));
    this.toldLedger = upTo;
  }

  private take(findings: Finding[]) {
    const now = this.now();
    for (const f of findings) {
      for (const id of SHARK_IDS) if (!this.sharks[id].out) this.move(id, sway(SHARKS[id], f));
      this.open = this.open.filter((o) => o.finding.id !== f.id);
      this.open.push({ finding: f, at: now });
    }
    this.emit({ t: 'ledger', rows: this.ledger.rows(), findings: this.ledger.findings, currency: this.ledger.currency });
    if (findings.length) this.sendSharks();
  }

  private flushFounder(cut: boolean): string {
    this.tellLedger();
    const text = this.buffer;
    this.skip = this.partial ? this.segment : 0;
    this.finals = [];
    this.partial = '';
    this.typed = false;
    this.toldLedger = 0;
    if (text) {
      this.words += text.split(/\s+/).length;
      this.push({ who: 'founder', text, cut: cut || undefined, at: this.now() - this.started });
    }
    return text;
  }

  private commitFounder() {
    const spec = this.spec;
    const text = this.flushFounder(false);
    this.idleSince = this.now();
    this.nudges = 0;
    this.chain = 0;
    this.aside = undefined;
    if (!text) return;

    if (this.phase === 'offers') return this.reply(text);
    this.grade(text);
    if (this.phase === 'pitch') {
      if (this.words >= 22 || this.wrapUp) this.startGrill();
      return;
    }
    this.next(spec);
  }

  /** Did they answer the question they were asked? */
  private grade(text: string) {
    const p = this.pending;
    this.dodge = undefined;
    if (!p) return;
    const ok = answered(text, p.topic);
    if (ok) {
      this.move(p.shark, 6);
      for (const id of SHARK_IDS) if (id !== p.shark) this.move(id, 1);
      this.pending = undefined;
    } else {
      this.dodged++;
      for (const id of SHARK_IDS) this.move(id, id === p.shark ? -11 : -5);
      if (!p.followedUp) this.dodge = { shark: p.shark, topic: p.topic };
      else this.pending = undefined;
    }
    this.sendSharks();
    const question = [...this.transcript].reverse().find((t) => t.who === p.shark)?.text ?? '';
    // The model's opinion arrives late and is allowed to: it changes the mood, never the timing.
    this.brain.judge?.(text, question, AbortSignal.timeout(6000)).then((d) => {
      for (const id of SHARK_IDS) if (d[id]) this.move(id, Math.max(-8, Math.min(8, d[id]!)));
      this.sendSharks();
    }).catch(() => undefined);
  }

  // ---------------------------------------------------------------- choosing who speaks

  private context(): FloorContext {
    return { now: this.now(), sharks: this.sharks, open: this.open, lastSpoke: this.lastSpoke, previous: this.previous, asked: new Set([...this.asked, ...this.ledger.covered()]), dodge: this.dodge, aside: this.aside };
  }

  private startGrill() {
    if (this.phase !== 'pitch') return;
    this.setPhase('grill');
    this.next();
  }

  private next(spec?: Speculation) {
    if (this.line || this.phase === 'done') return;
    const leaving = SHARK_IDS.find((id) => !this.sharks[id].out && this.sharks[id].conviction <= OUT_AT);
    if (leaving) return this.leave(leaving);
    if (SHARK_IDS.every((id) => this.sharks[id].out)) return this.finish();
    if (this.phase === 'offers') return this.nextOffer();
    if (!this.dodge && (this.questions >= MAX_QUESTIONS || this.now() - this.phaseAt > GRILL_MS)) return this.startOffers();
    const top = collectBids(this.context())[0];
    if (top) this.grant(top, spec);
  }

  private grant(bid: Bid, spec?: Speculation) {
    const { intent, shark } = bid;
    this.open = this.open.filter((o) => o.finding.id !== intent.findingId);
    if (intent.kind !== 'react') {
      this.questions++;
      this.asked.add(intent.topic);
      this.pending = { shark, topic: intent.topic, followedUp: intent.kind === 'followup' };
    }
    this.speak(shark, intent, spec);
  }

  private tryInterrupt(): boolean {
    const now = this.now();
    if (this.interruptions >= 4) return false;
    const top = collectBids(this.context()).find((b) => canInterrupt(b) && b.intent.kind === 'question');
    const need = bar({ founderTalking: true, pitching: this.phase === 'pitch', elapsed: now - this.phaseAt, sinceInterrupt: now - this.interruptedAt });
    if (!top || top.urgency * (0.75 + 0.35 * SHARKS[top.shark].rudeness) < need) return false;
    this.flushFounder(true);
    this.interruptedAt = now;
    this.interruptions++;
    this.chain = 0;
    this.grant({ ...top, intent: { ...top.intent, kind: 'interrupt' } });
    return true;
  }

  // ---------------------------------------------------------------- speaking

  /**
   * Starts writing the likely reply while the founder may still be mid-sentence. If they carry on,
   * the work is thrown away. If they were finished, the reply is already there.
   */
  private speculate() {
    const text = this.buffer;
    if (this.spec?.text === text) return;
    this.dropSpec();
    const ledger = this.ledger.fork();
    const all = text.split(/\s+/);
    const fresh = ledger.hear(all.slice(this.toldLedger).join(' '));
    const p = this.pending;
    const ok = !p || answered(text, p.topic);
    const ctx = this.context();
    ctx.open = [...ctx.open, ...fresh.map((finding) => ({ finding, at: ctx.now }))];
    ctx.dodge = p && !ok && !p.followedUp ? { shark: p.shark, topic: p.topic } : undefined;
    ctx.aside = undefined;
    if (!ctx.dodge && this.questions >= MAX_QUESTIONS) return;
    const top = collectBids(ctx)[0];
    if (!top) return;
    const spec: Speculation = { key: specKey(top.shark, top.intent), text, chunks: [], done: false, startedAt: ctx.now, abort: new AbortController() };
    this.spec = spec;
    const req = this.request(top.shark, top.intent);
    req.transcript = [...req.transcript, { who: 'founder', text, at: ctx.now - this.started }];
    void (async () => {
      try {
        for await (const c of clauses(this.brain.speak(req, spec.abort.signal))) { spec.chunks.push(c); spec.wake?.(); }
      } catch { spec.chunks = []; }
      spec.done = true;
      spec.wake?.();
    })();
  }

  private dropSpec() {
    if (!this.spec) return;
    this.spec.abort.abort();
    this.spec = undefined;
    this.emit({ t: 'speculation', outcome: 'discarded', savedMs: 0 });
  }

  private request(shark: SharkId, intent: Intent): BrainRequest {
    return { shark, intent, phase: this.phase, transcript: this.transcript.slice(-16), rows: this.ledger.rows(), conviction: Math.round(this.sharks[shark].conviction), currency: this.ledger.currency };
  }

  private speak(shark: SharkId, intent: Intent, spec?: Speculation) {
    const now = this.now();
    const line: Line = { id: this.nextId++, shark, intent, text: '', heard: 0, startedAt: now, touchedAt: now, playing: false, generated: false, seq: 0, abort: new AbortController() };
    this.line = line;
    this.previous = shark;
    this.lastSpoke[shark] = now;
    this.sharks[shark].spoke++;
    this.emit({ t: 'line', id: line.id, shark, kind: intent.kind });

    const usable = spec && spec === this.spec && spec.key === specKey(shark, intent) && !(spec.done && !spec.chunks.length);
    if (usable) {
      this.spec = undefined;
      this.emit({ t: 'speculation', outcome: 'used', savedMs: now - spec.startedAt });
      line.abort = spec.abort;
      void this.pump(line, replay(spec), intent);
      return;
    }
    this.dropSpec();
    const req = this.request(shark, intent);
    if (intent.kind === 'interrupt') {
      // Cutting in only works if it is instant, so the first words never wait for a model.
      const openers = SHARKS[shark].openers;
      req.opener = openers[this.interruptions % openers.length]!;
      this.say(line, req.opener);
    }
    void this.pump(line, clauses(this.brain.speak(req, line.abort.signal)), intent, req);
  }

  private async pump(line: Line, source: AsyncIterable<string>, intent: Intent, req = this.request(line.shark, intent)) {
    const it = source[Symbol.asyncIterator]();
    let got = 0;
    try {
      for (;;) {
        const step = got ? it.next() : withDeadline(it.next(), this.patience);
        const r = await step;
        if (this.line !== line) return;
        if (r.done) break;
        got++;
        this.say(line, r.value);
      }
      if (!got) throw new Error('empty');
    } catch {
      if (this.line !== line) return;
      if (!got) {
        line.abort.abort();
        for await (const c of clauses(this.backup.speak(req, new AbortController().signal))) {
          if (this.line !== line) return;
          this.say(line, c);
        }
      }
    }
    line.generated = true;
    this.emit({ t: 'lineEnd', id: line.id });
  }

  private say(line: Line, text: string) {
    line.text += (line.text ? ' ' : '') + text;
    line.touchedAt = this.now();
    this.emit({ t: 'chunk', id: line.id, seq: line.seq++, text });
  }

  /** The founder talked over an investor. History keeps only the words that reached their ears. */
  private cancelLine() {
    const l = this.line!;
    l.abort.abort();
    this.line = undefined;
    this.bargeIns++;
    const heard = heardPart(l.text, l.heard);
    if (heard) this.push({ who: l.shark, text: heard, cut: true, at: this.now() - this.started });
    // They cannot be blamed for dodging a question they never let anyone finish.
    if (this.pending?.shark === l.shark && heard.length < l.text.length * 0.5) this.pending = undefined;
    this.move(l.shark, SHARKS[l.shark].bargeIn);
    this.emit({ t: 'cancel', id: l.id });
    this.sendSharks();
    this.idleSince = this.now();
  }

  private finishLine() {
    const l = this.line!;
    l.abort.abort();
    this.lastLine = l.text;
    this.line = undefined;
    this.idleSince = this.now();
    this.push({ who: l.shark, text: l.text, at: this.now() - this.started });
    const { kind } = l.intent;

    if (kind === 'closing') return this.finish();
    if (this.phase === 'pitch') return;
    if (kind === 'out' || kind === 'offer') return this.next();
    if (this.phase === 'offers') {
      if (kind === 'counter' && l.intent.verdict === 'accept') return this.close(l.shark);
      if (kind === 'counter' && l.intent.verdict === 'walk') return this.settle();
      return this.queue.length ? this.next() : undefined;
    }
    if (kind === 'react' && !this.founderTalking) {
      // Investors may bicker, but only for two lines before the founder gets the floor back.
      this.aside = this.chain < 1 ? { from: l.shark, intent: l.intent } : undefined;
      this.chain++;
      return this.next();
    }
  }

  // ---------------------------------------------------------------- offers

  private startOffers() {
    this.setPhase('offers');
    this.pending = undefined;
    const live = SHARK_IDS.filter((id) => !this.sharks[id].out).sort((a, b) => this.sharks[a].conviction - this.sharks[b].conviction);
    for (const id of live) {
      const s = this.sharks[id];
      this.queue.push({ shark: id, intent: s.conviction < OFFER_AT ? { kind: 'out', topic: 'valuation' } : { kind: 'offer', topic: 'valuation', offer: makeOffer(id, s, this.ledger) } });
      if (id === 'silas' && s.conviction >= OFFER_AT && this.sharks.ingrid.conviction >= OFFER_AT && !this.sharks.ingrid.out)
        this.queue.push({ shark: 'ingrid', intent: { kind: 'react', topic: 'valuation', toward: 'silas' } });
    }
    this.nextOffer();
  }

  private nextOffer() {
    const q = this.queue.shift();
    if (!q) return this.settle();
    if (q.intent.kind === 'out') return this.leave(q.shark);
    if (q.intent.offer) { this.sharks[q.shark].offer = q.intent.offer; this.sendSharks(); }
    this.speak(q.shark, q.intent);
  }

  private get offers() { return SHARK_IDS.flatMap((id) => (this.sharks[id].offer && !this.sharks[id].out ? [this.sharks[id].offer!] : [])); }

  private settle() {
    if (!this.offers.length && !this.queue.length) this.finish();
  }

  private leave(id: SharkId) {
    this.sharks[id].out = true;
    if (this.pending?.shark === id) this.pending = undefined;
    if (this.dodge?.shark === id) this.dodge = undefined;
    this.sendSharks();
    this.speak(id, { kind: 'out', topic: SHARKS[id].agenda[0]! });
  }

  private reply(text: string) {
    if (this.queue.length) return this.next();
    const amounts = findAmounts(digitise(text));
    const pct = amounts.find((a) => a.kind === 'percent');
    const cash = amounts.find((a) => a.kind !== 'percent' && a.value >= 1000);
    const live = this.offers.map((o) => o.shark);
    const r = readReply(text, live, !!(pct || cash));
    const who = r?.shark ?? (this.previous && live.includes(this.previous) ? this.previous : live[0]);
    if (!who) return this.settle();
    if (!r) return this.speak(who, { kind: 'nudge', topic: 'valuation' });
    if (r.act === 'decline') return this.finish();
    if (r.act === 'accept') return this.accept(who);
    const o = this.sharks[who].offer!;
    this.counter(who, cash?.value ?? o.amount, pct?.value ?? o.equity);
  }

  private accept(id: SharkId) {
    if (!SHARK_IDS.includes(id)) return;
    const offer = this.sharks[id].offer;
    if (this.phase !== 'offers' || !offer || this.sharks[id].out || this.deal) return;
    if (this.line) this.cancelLine();
    this.queue = [];
    this.close(id);
  }

  private close(id: SharkId) {
    this.deal = this.sharks[id].offer;
    this.speak(id, { kind: 'closing', topic: 'why' });
  }

  private counter(id: SharkId, amount: number, equity: number) {
    if (!SHARK_IDS.includes(id)) return;
    const s = this.sharks[id];
    if (this.phase !== 'offers' || !s.offer || s.out || this.deal || this.queue.length) return;
    if (!(amount > 0) || !(equity > 0) || equity >= 100) return;
    if (this.line) this.cancelLine();
    const tries = (this.tries[id] = (this.tries[id] ?? 0) + 1);
    const verdict = answerCounter(s.offer, { amount, equity }, s.conviction, tries);
    if (verdict === 'accept') s.offer = { ...s.offer, amount, equity, final: true };
    if (verdict === 'walk') s.out = true;
    this.sendSharks();
    this.speak(id, { kind: 'counter', topic: 'valuation', verdict, offer: s.offer });
  }

  // ---------------------------------------------------------------- bookkeeping

  private finish() {
    if (this.phase === 'done') return;
    this.dropSpec();
    this.setPhase('done');
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const summary: Summary = {
      deal: this.deal, offers: SHARK_IDS.flatMap((id) => this.sharks[id].offer ?? []), outs: SHARK_IDS.filter((id) => this.sharks[id].out),
      ledger: this.ledger.rows(), findings: this.ledger.findings, interruptions: this.interruptions, bargeIns: this.bargeIns,
      dodged: this.dodged, latencyMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : undefined,
      currency: this.ledger.currency, transcript: this.transcript,
    };
    this.emit({ t: 'done', summary });
  }

  /** Stops any work in flight. Call when the founder leaves. */
  dispose() {
    this.line?.abort.abort();
    this.line = undefined;
    this.spec?.abort.abort();
    this.phase = 'done';
  }

  private setPhase(phase: Phase) {
    this.phase = phase;
    this.phaseAt = this.now();
    this.emit({ t: 'phase', phase, msLeft: phase === 'grill' ? GRILL_MS : 0 });
  }

  private move(id: SharkId, by: number) {
    const s = this.sharks[id];
    if (!s.out) s.conviction = Math.max(0, Math.min(100, s.conviction + by));
  }

  private warmest() { return SHARK_IDS.filter((id) => !this.sharks[id].out).sort((a, b) => this.sharks[b].conviction - this.sharks[a].conviction)[0]; }

  private push(turn: Turn) { this.transcript.push(turn); this.emit({ t: 'turn', turn }); }

  private sendSharks() { this.emit({ t: 'sharks', sharks: structuredClone(this.sharks) }); }

  private sendBids() {
    const now = this.now();
    if (now - this.bidsAt < 240 || this.phase === 'offers' || this.phase === 'done') return;
    this.bidsAt = now;
    const talking = this.founderTalking;
    this.emit({
      t: 'bids', bids: collectBids(this.context()).map(({ shark, urgency, reason }) => ({ shark, urgency, reason })),
      // A question is hanging in the air, so the floor belongs to the founder whatever anyone bids.
      bar: this.pending && !talking ? 1 : Math.min(1, bar({ founderTalking: talking, pitching: this.phase === 'pitch', elapsed: now - this.phaseAt, sinceInterrupt: now - this.interruptedAt })),
    });
  }
}

function answered(text: string, topic: Topic): boolean {
  const honest = /\b(don'?t know|not sure|haven'?t (?:measured|tracked|worked)|good question|no revenue|nothing yet|not yet|none)\b/i.test(text);
  if (NUMERIC.includes(topic)) return Ledger.hasNumber(text) || honest;
  return text.split(/\s+/).length >= 7 || honest;
}

const specKey = (s: SharkId, i: Intent) => [s, i.kind, i.topic, i.findingId ?? ''].join('|');

async function* replay(spec: Speculation) {
  for (let i = 0; ; ) {
    if (i < spec.chunks.length) { yield spec.chunks[i++]!; continue; }
    if (spec.done) return;
    await new Promise<void>((r) => { spec.wake = r; });
  }
}

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  p.catch(() => undefined);
  return Promise.race([p, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('slow')), ms); })]).finally(() => clearTimeout(timer));
}
