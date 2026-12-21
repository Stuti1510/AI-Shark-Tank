import { SHARKS, SHARK_IDS } from './sharks';
import type { Bid, Finding, Intent, SharkId, SharkState, Topic } from './types';

/**
 * Who speaks next.
 *
 * There is one floor and six people who want it. Rather than asking a model "who should talk?", which
 * costs a round trip on every turn, each investor bids with an urgency between 0 and 1. Bids are plain
 * arithmetic, so they can be recomputed on every partial transcript, many times a second.
 */

export interface FloorContext {
  now: number;
  sharks: Record<SharkId, SharkState>;
  /** Findings nobody has pounced on yet. */
  open: { finding: Finding; at: number }[];
  lastSpoke: Partial<Record<SharkId, number>>;
  previous?: SharkId;
  asked: Set<Topic>;
  /** Set when the founder failed to answer someone. */
  dodge?: { shark: SharkId; topic: Topic };
  /** Line another investor just delivered, for crosstalk. */
  aside?: { from: SharkId; intent: Intent };
}

/** Investors who cannot leave each other alone. */
const RIVALS: Partial<Record<SharkId, SharkId[]>> = { baz: ['margo'], silas: ['ingrid'], margo: ['baz'], octavia: ['baz'] };

const REASON: Partial<Record<Topic, string>> = {
  revenue: 'wants the revenue', margin: 'smells a bad margin', cac: 'cost of a customer', churn: 'who is leaving', valuation: 'the price is wrong',
  growth: 'how fast', market: 'market talk', competition: 'who else does this', ops: 'how it gets done', team: 'who is building it',
  use: 'where the money goes', brand: 'can Baz sell it', why: 'why you', price: 'what it costs', customers: 'who is buying',
};

export function collectBids(ctx: FloorContext): Bid[] {
  const bids: Bid[] = [];
  for (const id of SHARK_IDS) {
    const st = ctx.sharks[id];
    if (st.out) continue;
    const shark = SHARKS[id];
    const own: Bid[] = [];
    const quiet = Math.min((ctx.now - (ctx.lastSpoke[id] ?? ctx.now - 20_000)) / 40_000, 1);

    if (ctx.dodge?.shark === id) {
      own.push({ shark: id, urgency: 0.95, reason: 'you did not answer', intent: { kind: 'followup', topic: ctx.dodge.topic } });
    }
    for (const { finding, at } of ctx.open) {
      const care = shark.cares[finding.topic] ?? 0;
      if (!care || Math.abs(finding.weight) < 0.4) continue;
      const age = Math.max(0, 1 - (ctx.now - at) / 45_000);
      const heat = Math.abs(finding.weight) * care * (finding.weight < 0 ? 1 : 0.6);
      own.push({
        shark: id, urgency: heat * (0.7 + 0.3 * age), reason: finding.weight < 0 ? 'caught something' : 'likes that number',
        intent: { kind: finding.weight < 0 ? 'question' : 'react', topic: finding.topic, fact: finding.fact, findingId: finding.id },
      });
    }
    const next = shark.agenda.find((t) => !ctx.asked.has(t));
    if (next) own.push({ shark: id, urgency: 0.36 + 0.3 * quiet, reason: REASON[next] ?? next, intent: { kind: 'question', topic: next } });

    if (ctx.aside && RIVALS[ctx.aside.from]?.includes(id) && ctx.aside.intent.kind !== 'question') {
      own.push({ shark: id, urgency: 0.62, reason: `answering ${SHARKS[ctx.aside.from].name.split(' ')[0]}`, intent: { kind: 'react', topic: ctx.aside.intent.topic, toward: ctx.aside.from } });
    }

    const best = own.sort((a, b) => b.urgency - a.urgency)[0];
    if (!best) continue;
    // Nobody gets to dominate: speaking costs urgency, and waiting earns it back.
    const tired = best.intent.kind === 'followup' ? 0 : ctx.previous === id ? 0.35 : 0.12 * (1 - quiet);
    bids.push({ ...best, urgency: Math.max(0, Math.min(1, best.urgency - tired)) });
  }
  return bids.sort((a, b) => b.urgency - a.urgency);
}

/** The bar a bid has to clear. High while the founder is mid-flow, low once the room is silent. */
export function bar(state: { founderTalking: boolean; pitching: boolean; elapsed: number; sinceInterrupt: number }): number {
  if (!state.founderTalking) return 0.2;
  if (state.pitching && state.elapsed < 9_000) return 1.01;
  const settle = state.sinceInterrupt < 14_000 ? 0.25 : 0;
  return (state.pitching ? 0.74 : 0.8) + settle;
}

export function canInterrupt(bid: Bid): boolean {
  return !!bid.intent.findingId && bid.urgency * (0.75 + 0.35 * SHARKS[bid.shark].rudeness) > 0.6;
}
