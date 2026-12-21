import type { Ledger } from './ledger';
import type { Offer, SharkId, SharkState } from './types';

const round = (n: number, step: number) => Math.round(n / step) * step;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** What the business looks worth on the numbers given. Falls back to a slice of the founder's own figure. */
export function fairValue(ledger: Ledger): number {
  const { revenue, growth, margin, ask } = ledger.claims;
  const claimed = ledger.valuation ?? (ask?.value ?? 100_000) * 8;
  if (!revenue) return claimed * 0.4;
  let mult = 3;
  if (growth) mult += clamp(growth.value / 6, 0, 4);
  if (margin) mult += clamp((margin.value - 35) / 15, -1.5, 3);
  return clamp(revenue.value * mult, claimed * 0.12, claimed * 1.05);
}

export function makeOffer(shark: SharkId, s: SharkState, ledger: Ledger): Offer {
  const ask = ledger.claims.ask?.value ?? 100_000;
  const equity = ledger.claims.equity?.value ?? 10;
  const warmth = clamp((s.conviction - 45) / 55, 0, 1);
  const fair = (ask / fairValue(ledger)) * 100;
  const own = clamp(fair * (1.15 - warmth * 0.3), equity, 45);
  switch (shark) {
    case 'margo': return { shark, amount: ask, equity: round(own, 1) };
    case 'baz': return { shark, amount: round(ask * 1.5, ask / 10), equity: round(clamp(own * 1.6, equity + 5, 49), 1), terms: 'His face goes on the packaging' };
    case 'octavia': return { shark, amount: ask, equity: round(clamp(own * 1.15, equity, 40), 1), terms: 'She joins a call every Monday' };
    case 'silas': return { shark, amount: ask, equity: round(clamp(equity * 0.6, 2, 15), 1), terms: '8% of every sale until he is paid back three times' };
    case 'ingrid': return { shark, amount: ask, equity: round(clamp((own + equity) / 2, equity, 30), 1), terms: 'Half now, half when you reach your next milestone' };
  }
}

export function answerCounter(offer: Offer, counter: { amount: number; equity: number }, conviction: number, tries: number): 'accept' | 'hold' | 'walk' {
  const price = (o: { amount: number; equity: number }) => o.amount / Math.max(o.equity, 0.1);
  const stretch = price(counter) / price(offer);
  const limit = 1.08 + clamp(conviction - 45, 0, 55) / 130;
  if (stretch <= limit) return 'accept';
  if (stretch > 2.4 || tries >= 3) return 'walk';
  return 'hold';
}

export type Reply = { act: 'accept' | 'decline' | 'counter'; shark?: SharkId };

/** Reads "I'll take Margo's offer" or "Ingrid, would you do 200k for 12%?" */
export function readReply(text: string, live: SharkId[], hasAmounts: boolean): Reply | undefined {
  const t = text.toLowerCase();
  const shark = live.find((id) => t.includes(id)) ?? (live.length === 1 ? live[0] : undefined);
  if (/\b(no deal|i(?:'ll| will) (?:pass|walk)|decline|none of (?:you|them)|not taking)\b/.test(t)) return { act: 'decline' };
  if (hasAmounts) return { act: 'counter', shark };
  if (/\b(deal|i accept|i(?:'ll| will) take|let'?s do it|you(?:'ve| have) got a deal|i(?:'ll| will) go with|shake)\b/.test(t) && !/\bnot?\b|n't\b/.test(t)) return { act: 'accept', shark };
  return undefined;
}
