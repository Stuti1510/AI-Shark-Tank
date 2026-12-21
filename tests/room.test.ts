import { describe, expect, it } from 'vitest';
import { answerCounter, readReply } from '../src/engine/offers';
import { SHARK_IDS } from '../src/engine/sharks';
import { clauses, endpointDelay, heardPart, isEcho } from '../src/engine/speech';
import type { Brain, SharkId } from '../src/engine/types';
import { Rig } from './harness';

const PITCH = 'Hi I am Asha. I was a nurse for nine years. We make a smart pill box that calls the family when a dose is missed. We sell it for $60 and it costs us $18 to make. We made $240k in revenue last year. We are asking for $200k for 10% of the company.';
const ANSWERS = [
  'We made $25k last month and $22k the month before, so revenue is $280k a year.',
  'We spend about $12 to acquire each customer, and lifetime value is $90.',
  'My brother runs the warehouse, I sell to clinics, and we ship every order the same day ourselves.',
  'Most of it, about $120k, goes on stock, because hospitals want 5000 units at once.',
  'I watched my own father miss his tablets for a week, and I could not stop thinking about it.',
  'We grow 12% month over month, almost all of it from nurses telling other nurses.',
  'About 2% of customers cancel in a month, and most of them have moved into full time care.',
  'We have a patent on the lid, and two hospitals have signed contracts for three years.',
];

async function through(rig: Rig, answers: string[]) {
  await rig.speak(PITCH);
  let i = 0;
  for (let n = 0; n < 40 && rig.room.phase !== 'offers' && rig.room.phase !== 'done'; n++) {
    await rig.quiet();
    if ((rig.room.phase as string) !== 'grill') { await rig.run(1000); continue; }
    rig.room.input({ t: 'final', text: answers[i++ % answers.length]! });
    await rig.run(1500);
  }
  // Let every offer and goodbye play out.
  await rig.run(90_000, () => rig.room.phase === 'done' || rig.sinceLine > 1500);
}

describe('a whole pitch', () => {
  it('ends with offers for a founder with real answers', async () => {
    const rig = new Rig();
    await through(rig, ANSWERS);
    const s = rig.room.sharks;
    const offers = SHARK_IDS.filter((id) => s[id].offer && !s[id].out);
    expect(offers.length).toBeGreaterThan(0);
    await rig.run(60_000, () => !rig.busy);
    rig.room.input({ t: 'final', text: `I will take ${offers[0]}'s offer, deal.` });
    await rig.run(30_000, () => rig.room.phase === 'done');
    expect(rig.of('done')[0]?.summary.deal?.shark).toBe(offers[0]);
  });

  it('empties the tank for a founder who dodges everything', async () => {
    const rig = new Rig();
    await through(rig, ['It is going really great honestly.', 'We are very passionate people.']);
    await rig.run(120_000, () => rig.room.phase === 'done');
    const sum = rig.of('done')[0]?.summary;
    expect(sum?.offers).toHaveLength(0);
    expect(sum?.outs).toHaveLength(5);
    expect(sum?.dodged).toBeGreaterThan(2);
  });

  it('never has two investors speaking at once', async () => {
    const rig = new Rig();
    await through(rig, ANSWERS);
    let open: number | undefined;
    for (const e of rig.events) {
      if (e.t === 'line') { expect(open).toBeUndefined(); open = e.id; }
      if (e.t === 'cancel') open = undefined;
      if (e.t === 'turn' && e.turn.who !== 'founder') open = undefined;
    }
  });

  it('shares the microphone around', async () => {
    const rig = new Rig();
    await through(rig, ANSWERS);
    const spoke = new Set(rig.of('line').filter((l) => l.kind !== 'out' && l.kind !== 'offer').map((l) => l.shark));
    expect(spoke.size).toBeGreaterThanOrEqual(3);
  });
});

describe('interruptions', () => {
  it('cuts in on a bad number while the founder is still talking', async () => {
    const rig = new Rig();
    await rig.speak('We make a water bottle that glows and people really love it when they see it.');
    await rig.speak('We sell it for $20 and it costs us $16 to make.');
    await rig.speak('So our gross margin is 70% which is honestly amazing and we think that it will only get better from here because of scale and the team and everything', false);
    const cut = rig.of('line').find((l) => l.kind === 'interrupt');
    expect(cut?.shark).toBe('margo');
    const words = rig.of('chunk').filter((c) => c.id === cut!.id);
    expect(words[0]!.text.length).toBeLessThan(20);
    expect(rig.of('turn').some((t) => t.turn.who === 'founder' && t.turn.cut)).toBe(true);
  });

  it('keeps only what was heard when the founder talks over someone', async () => {
    const rig = new Rig();
    await rig.speak(PITCH);
    await rig.run(8000, () => rig.busy);
    await rig.run(1500);
    const line = rig.of('line').at(-1)!;
    const full = rig.of('chunk').filter((c) => c.id === line.id).map((c) => c.text).join(' ');
    rig.room.input({ t: 'partial', text: 'sorry can I finish that thought' });
    expect(rig.of('cancel').at(-1)?.id).toBe(line.id);
    const kept = rig.room.transcript.at(-1)!;
    expect(kept.cut).toBe(true);
    expect(full.startsWith(kept.text)).toBe(true);
    expect(kept.text.length).toBeLessThan(full.length);
  });

  it('is not fooled by its own voice coming back through the microphone', async () => {
    const rig = new Rig();
    await rig.speak(PITCH);
    await rig.run(8000, () => rig.busy);
    await rig.run(800);
    const id = rig.of('line').at(-1)!.id;
    const said = rig.of('chunk').filter((c) => c.id === id).map((c) => c.text).join(' ');
    rig.room.input({ t: 'partial', text: said.toLowerCase().split(' ').slice(0, 5).join(' ') });
    rig.room.input({ t: 'final', text: 'okay yeah' });
    expect(rig.of('cancel')).toHaveLength(0);
  });
});

describe('latency', () => {
  /** A model that takes 600 ms of fake time to say its first word. */
  const slow = (rig: () => Rig): Brain => ({
    async *speak(req, signal) {
      const at = rig().t + 600;
      while (rig().t < at) { if (signal.aborted) return; await new Promise((r) => setImmediate(r)); }
      yield `Model line for ${req.shark}. `; yield 'And a second sentence here.';
    },
  });

  it('has the reply under way before the founder is judged finished', async () => {
    let rig!: Rig;
    rig = new Rig(slow(() => rig));
    await rig.speak(PITCH);
    await rig.run(8000, () => rig.busy);
    await rig.quiet();
    rig.room.input({ t: 'final', text: 'We made $25k last month and revenue is growing' });
    await rig.run(5000, () => rig.busy);
    expect(rig.of('speculation').some((s) => s.outcome === 'used' && s.savedMs > 200)).toBe(true);
  });

  it('falls back to a written line when the model stalls', async () => {
    const dead: Brain = { async *speak(_r, signal) { await new Promise((r) => signal.addEventListener('abort', r)); } };
    const rig = new Rig(dead, 20);
    await rig.speak(PITCH);
    await rig.run(4000);
    await new Promise((r) => setTimeout(r, 60));
    await rig.run(200);
    expect(rig.of('chunk').length).toBeGreaterThan(0);
  });
});

describe('speech decisions', () => {
  it('waits longer after an unfinished sentence', () => {
    expect(endpointDelay('we sell to clinics and', false)).toBeGreaterThan(endpointDelay('we sell to clinics', false));
  });
  it('spots an echo but not a real reply', () => {
    expect(isEcho('what does one cost you to', 'What does one cost you to make?')).toBe(true);
    expect(isEcho('it costs eighteen dollars', 'What does one cost you to make?')).toBe(false);
  });
  it('trims to whole words', () => expect(heardPart('What does one cost you', 11)).toBe('What does'));
  it('sends a short first clause, then sentences', async () => {
    async function* t() { for (const w of 'Hold on a second, that is not right. You said ten percent. Now twenty.'.split(/(?<= )/)) yield w; }
    const out: string[] = [];
    for await (const c of clauses(t())) out.push(c);
    expect(out[0]).toBe('Hold on a second,');
    expect(out.join(' ')).toBe('Hold on a second, that is not right. You said ten percent. Now twenty.');
  });
});

describe('offers', () => {
  const live: SharkId[] = ['margo', 'ingrid'];
  it('reads spoken replies', () => {
    expect(readReply("I'll take Margo's offer", live, false)).toEqual({ act: 'accept', shark: 'margo' });
    expect(readReply('Ingrid would you do it for 12 percent', live, true)).toEqual({ act: 'counter', shark: 'ingrid' });
    expect(readReply("I can't accept that", live, false)).toBeUndefined();
  });
  it('bends for a small counter and walks from a silly one', () => {
    const o = { shark: 'margo' as const, amount: 200_000, equity: 20 };
    expect(answerCounter(o, { amount: 200_000, equity: 18 }, 70, 1)).toBe('accept');
    expect(answerCounter(o, { amount: 200_000, equity: 12 }, 70, 1)).toBe('hold');
    expect(answerCounter(o, { amount: 200_000, equity: 5 }, 70, 1)).toBe('walk');
  });
});
