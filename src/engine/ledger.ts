import { digitise, findAmounts, money, type Amount } from './numbers';
import type { Finding, LedgerRow, Topic } from './types';

/**
 * The ledger is what the investors have "written down".
 *
 * Language models are poor at arithmetic and worse at noticing that a number changed four minutes
 * ago, so none of that is left to them. Every claim is parsed here, every derived figure is computed
 * here, and an investor is only ever handed a finished sentence to be rude about.
 */

type Key = 'ask' | 'equity' | 'revenue' | 'margin' | 'price' | 'unitCost' | 'cac' | 'ltv' | 'customers' | 'growth' | 'churn' | 'burn' | 'market';

const RULES: { key: Key; kinds: Amount['kind'][]; re: RegExp; far?: RegExp }[] = [
  { key: 'equity', kinds: ['percent'], re: /\b(equity|stake|of (?:the|my|our) (?:company|business)|shares?)\b/i },
  { key: 'margin', kinds: ['percent'], re: /\bmargins?\b/i },
  { key: 'churn', kinds: ['percent'], re: /\b(churn\w*|cancel\w*|leave each)\b/i },
  { key: 'growth', kinds: ['percent'], re: /\b(grow\w*|grew|month[- ](?:over|on)[- ]month|year[- ](?:over|on)[- ]year|up)\b/i },
  { key: 'cac', kinds: ['money', 'count'], re: /\b(cac|acquisition|(?:to )?acquire|cost (?:per|of a) customer|per customer acquired)\b/i },
  { key: 'ltv', kinds: ['money', 'count'], re: /\b(ltv|lifetime value)\b/i },
  { key: 'unitCost', kinds: ['money'], re: /\b(to (?:make|produce|manufacture|build|serve)|cogs|unit cost|cost of goods|landed)\b/i },
  { key: 'burn', kinds: ['money', 'count'], re: /\b(burn\w*|spend(?:ing)?|expenses)\b/i },
  { key: 'market', kinds: ['money'], re: /\b(market|tam|industry)\b/i },
  { key: 'revenue', kinds: ['money', 'count'], re: /\b(revenue|sales|turnover|mrr|arr|earn\w*|made|making|we make|did|doing|brought in|sold)\b/i },
  { key: 'price', kinds: ['money'], re: /\b(price[ds]?|charge|sells? (?:[\w-]+ ){0,6}(?:for|at)|costs?|subscription|each|a piece|per (?:unit|seat|user|bottle|box|month)|pays?)\b/i },
  { key: 'ask', kinds: ['money', 'count'], re: /\b(ask(?:ing)?|rais(?:e|ing)|looking for|seeking)\b/i },
  { key: 'ask', kinds: ['money'], re: /\b(need|want|invest(?:ment)?)\b/i },
  { key: 'customers', kinds: ['count'], re: /^\s*(?:\w+\s){0,2}(customers|users|subscribers|clients|restaurants|stores|schools|clinics|farmers|hospitals|students|companies|households|members|sellers|teams|shops|people (?:pay|use|have bought))\b/i },
];

const LABEL: Record<Key, string> = {
  ask: 'Asking for', equity: 'For equity of', revenue: 'Revenue a year', margin: 'Gross margin', price: 'Price',
  unitCost: 'Cost to make', cac: 'Cost to win a customer', ltv: 'Lifetime value', customers: 'Customers',
  growth: 'Growth', churn: 'Churn', burn: 'Burn a month', market: 'Market size',
};
const SAID: Record<Key, string> = {
  ask: 'the ask', equity: 'the equity', revenue: 'the revenue', margin: 'the margin', price: 'the price', unitCost: 'the cost to make one',
  cac: 'the cost of a customer', ltv: 'the lifetime value', customers: 'the customer count', growth: 'the growth', churn: 'the churn', burn: 'the burn', market: 'the market',
};
const TOPIC: Record<Key, Topic> = {
  ask: 'valuation', equity: 'valuation', revenue: 'revenue', margin: 'margin', price: 'price', unitCost: 'margin', cac: 'cac',
  ltv: 'cac', customers: 'customers', growth: 'growth', churn: 'churn', burn: 'use', market: 'market',
};

interface Claim { value: number; said: string; monthly?: boolean }

const x = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ''));

export class Ledger {
  currency = '$';
  readonly claims: Partial<Record<Key, Claim>> = {};
  private flagged = new Set<Key>();
  private found = new Map<string, Finding>();

  /** Read one founder utterance. Returns only the findings that are new because of it. */
  hear(raw: string): Finding[] {
    const sentences = digitise(raw).split(/(?<=[.?!;])\s+/).filter((s) => s.trim());
    const all = new Map<string, Finding>();
    for (const s of sentences) for (const f of this.hearOne(s)) all.set(f.id, f);
    return [...all.values()];
  }

  /** An independent copy, used to look ahead without committing to what was heard. */
  fork(): Ledger {
    const l = new Ledger();
    l.currency = this.currency;
    Object.assign(l.claims, this.claims);
    l.flagged = new Set(this.flagged);
    l.found = new Map(this.found);
    return l;
  }

  private hearOne(text: string): Finding[] {
    const fresh: Finding[] = [];
    const add = (f: Finding) => {
      const prev = this.found.get(f.id);
      if (prev?.fact === f.fact) return;
      this.found.set(f.id, f);
      fresh.push(f);
    };

    for (const { key, claim } of this.read(text)) {
      const old = this.claims[key];
      if (old && !agrees(key, old, claim) && !/\b(sorry|i mean|correction|actually|rather)\b/i.test(text)) {
        this.flagged.add(key);
        add({
          id: `flip-${key}`, topic: TOPIC[key], weight: -1,
          fact: `First ${SAID[key]} was ${this.fmt(key, old.value)}${key === 'revenue' ? ' a year' : ''}. Now it is ${this.fmt(key, claim.value)}.`,
        });
      }
      this.claims[key] = claim;
    }
    this.derive(add);
    this.buzz(text, add);
    return fresh;
  }

  /** True when the utterance contains anything an investor would write down. */
  static hasNumber(text: string) { return findAmounts(digitise(text)).length > 0; }

  private *read(text: string): Generator<{ key: Key; claim: Claim }> {
    const amounts = findAmounts(text);
    const money0 = amounts.find((a) => a.currency);
    if (money0?.currency) this.currency = money0.currency;

    const taken = new Set<Key>();
    for (let i = 0; i < amounts.length; i++) {
      const a = amounts[i]!;
      // Words near the number, cut at sentence ends and at the neighbouring numbers.
      const from = Math.max(amounts[i - 1]?.end ?? 0, a.start - 48);
      const to = Math.min(amounts[i + 1]?.start ?? text.length, a.end + 44);
      const before = text.slice(from, a.start).split(/[.;?!]\s/).pop()!;
      const after = text.slice(a.end, to).split(/[.;?!](?:\s|$)|,\s|\s(?:and|but|with)\s/)[0]!;

      const best = RULES
        .filter((r) => r.kinds.includes(a.kind) && !taken.has(r.key))
        .map((r) => ({ r, d: distance(r, before, after) }))
        .filter((c) => c.d < Infinity)
        .sort((p, q) => p.d - q.d)[0];
      let key = best?.r.key;

      const prev = amounts[i - 1];
      const joined = prev && /^[^.;?!]{0,24}\b(for|at|in exchange for)\s*(?:a |an )?$/i.test(text.slice(prev.end, a.start));
      if (a.kind === 'percent' && joined && this.claims.ask && !/margin|churn|grow/i.test(after)) key = 'equity';
      // "...for ten percent" arriving as its own chunk of speech.
      if (a.kind === 'percent' && !key && i === 0 && /^\s*(?:for|at|in exchange for)\s*(?:a )?$/i.test(text.slice(0, a.start)) && this.claims.ask && !this.claims.equity) key = 'equity';
      if (!key) continue;
      if (a.kind === 'count' && key !== 'customers' && a.value < 1000 && key !== 'cac' && key !== 'ltv') continue;
      if (key === 'revenue' && a.kind === 'count' && /^\s*(units|orders|bottles|boxes|pieces|copies)/i.test(after)) continue;

      const claim: Claim = { value: a.value, said: text.slice(a.start, a.end) };
      if (key === 'revenue') {
        const near = `${before.slice(-24)} ${after}`;
        claim.monthly = /\b(mrr|a month|per month|monthly|each month|every month|last month|this month)\b/i.test(near);
        if (claim.monthly) claim.value *= 12;
        else if (/\b(a week|per week|weekly)\b/i.test(near)) claim.value *= 52;
        else if (/\b(a day|per day|daily)\b/i.test(near)) claim.value *= 365;
      }
      if (key === 'price') claim.monthly = /\b(a month|per month|monthly)\b/i.test(after);
      taken.add(key);
      if (key === 'ask' && !this.claims.ask) this.claims.ask = claim;
      yield { key, claim };
    }
  }

  get valuation() {
    const { ask, equity } = this.claims;
    return ask && equity && equity.value > 0 ? ask.value / (equity.value / 100) : undefined;
  }

  private derive(add: (f: Finding) => void) {
    const c = this.claims;
    const m = (n: number) => money(n, this.currency);
    const v = this.valuation;
    if (v && c.revenue && c.revenue.value > 0) {
      const mult = v / c.revenue.value;
      add({
        id: 'multiple', topic: 'valuation', weight: mult > 20 ? -0.9 : mult > 10 ? -0.45 : mult < 5 ? 0.6 : 0.1,
        fact: `${m(c.ask!.value)} for ${c.equity!.value}% values the company at ${m(v)}, which is ${x(mult)} times yearly revenue.`,
      });
    } else if (v) {
      add({ id: 'valuation', topic: 'valuation', weight: -0.2, fact: `${m(c.ask!.value)} for ${c.equity!.value}% values the company at ${m(v)}, with no revenue mentioned yet.` });
    }
    if (c.price && c.unitCost && c.price.value > 0) {
      const real = (1 - c.unitCost.value / c.price.value) * 100;
      if (c.margin && Math.abs(real - c.margin.value) > 8) {
        this.flagged.add('margin');
        add({ id: 'margin-lie', topic: 'margin', weight: -1, fact: `Selling at ${m(c.price.value)} and making it for ${m(c.unitCost.value)} is a ${Math.round(real)}% margin, not ${c.margin.value}%.` });
      } else {
        add({ id: 'margin-real', topic: 'margin', weight: real >= 60 ? 0.6 : real >= 35 ? 0.15 : -0.7, fact: `${m(c.price.value)} in, ${m(c.unitCost.value)} out, so the gross margin is ${Math.round(real)}%.` });
      }
    } else if (c.margin) {
      add({ id: 'margin-said', topic: 'margin', weight: c.margin.value >= 60 ? 0.45 : c.margin.value >= 35 ? 0.1 : -0.6, fact: `The claimed gross margin is ${c.margin.value}%.` });
    }
    if (c.customers && c.price?.monthly && c.revenue) {
      const should = c.customers.value * c.price.value * 12;
      if (!near(should, c.revenue.value, 0.4)) {
        this.flagged.add('revenue');
        add({ id: 'revenue-gap', topic: 'revenue', weight: -1, fact: `${c.customers.value.toLocaleString('en-US')} customers paying ${m(c.price.value)} a month is ${m(should)} a year, but the claimed revenue is ${m(c.revenue.value)}.` });
      }
    }
    if (c.cac && c.ltv && c.cac.value > 0) {
      const r = c.ltv.value / c.cac.value;
      add({ id: 'ltv-cac', topic: 'cac', weight: r >= 3 ? 0.7 : -0.7, fact: `A customer costs ${m(c.cac.value)} to win and is worth ${m(c.ltv.value)}, a ratio of ${x(r)} to 1.` });
    } else if (c.cac && c.price && !c.price.monthly) {
      const profit = c.price.value - (c.unitCost?.value ?? 0);
      if (c.cac.value > profit) add({ id: 'cac-loss', topic: 'cac', weight: -0.9, fact: `It costs ${m(c.cac.value)} to win a customer who brings in ${m(profit)} on the first sale. Every new customer starts as a loss.` });
    }
    if (c.churn) {
      const months = 100 / Math.max(c.churn.value, 0.1);
      add({ id: 'churn', topic: 'churn', weight: c.churn.value <= 3 ? 0.5 : c.churn.value <= 6 ? -0.1 : -0.7, fact: `${c.churn.value}% monthly churn means the average customer stays ${Math.round(months)} months.` });
    }
    if (c.growth) add({ id: 'growth', topic: 'growth', weight: c.growth.value >= 15 ? 0.6 : c.growth.value >= 5 ? 0.25 : -0.2, fact: `Growth is stated as ${c.growth.value}%.` });
    if (c.burn && c.ask && c.burn.value > 0) {
      const months = c.ask.value / c.burn.value;
      add({ id: 'runway', topic: 'use', weight: months >= 15 ? 0.3 : -0.5, fact: `At a burn of ${m(c.burn.value)} a month, ${m(c.ask.value)} lasts ${Math.round(months)} months.` });
    }
    if (c.revenue && c.revenue.value > 0) add({ id: 'revenue', topic: 'revenue', weight: 0.35, fact: `Stated revenue comes to ${m(c.revenue.value)} a year.` });
  }

  private buzz(text: string, add: (f: Finding) => void) {
    if (/\b(no|zero|don'?t have any|without any) (?:real |direct )?compet/i.test(text)) add({ id: 'no-competition', topic: 'competition', weight: -0.8, fact: 'You say there is no competition.' });
    if (/\b(?:just|only|even) (?:1|one|2|two)\s*(?:%|per\s?cent) of (?:the|this|that) market/i.test(text)) add({ id: 'one-percent', topic: 'market', weight: -0.8, fact: 'Your plan is just one percent of a huge market.' });
    if (/\b(uber|airbnb|netflix|tinder|amazon|zomato|swiggy) (?:for|of)\b/i.test(text)) add({ id: 'x-for-y', topic: 'brand', weight: -0.3, fact: 'You described your company as a famous app for something else.' });
    if (/\b(no revenue|pre-?revenue|haven'?t (?:made|sold)|not (?:made|making) any money)\b/i.test(text)) add({ id: 'pre-revenue', topic: 'revenue', weight: -0.6, fact: 'You have no revenue yet.' });
    if (/\b(patent|waitlist|repeat (?:customers|orders|purchase)|profitable|signed contracts?|letters? of intent)\b/i.test(text)) add({ id: 'proof', topic: 'competition', weight: 0.5, fact: 'You have something real to show: a patent, repeat orders, contracts or profit.' });
    if (/\b(quit my job|my (?:mother|father|mom|dad|grand\w+|sister|brother)|i (?:was|grew up)|years (?:in|as)|co-?founder)\b/i.test(text)) add({ id: 'story', topic: 'why', weight: 0.5, fact: 'You have lived this problem yourself.' });
  }

  private fmt(key: Key, v: number) {
    if (['equity', 'margin', 'growth', 'churn'].includes(key)) return `${v}%`;
    if (key === 'customers') return v.toLocaleString('en-US');
    return money(v, this.currency);
  }

  /** Topics the founder has already covered, so nobody asks for a number that is on the table. */
  covered(): Set<Topic> {
    const c = this.claims;
    const t = new Set<Topic>();
    if (c.revenue) t.add('revenue');
    if (c.margin || (c.price && c.unitCost)) t.add('margin');
    for (const k of ['cac', 'churn', 'growth', 'price', 'market', 'customers'] as const) if (c[k]) t.add(k);
    if (this.found.has('story')) t.add('why');
    return t;
  }

  get findings() { return [...this.found.values()]; }

  rows(): LedgerRow[] {
    const rows: LedgerRow[] = (Object.keys(LABEL) as Key[])
      .filter((k) => this.claims[k])
      .map((k) => ({
        key: k,
        label: k === 'price' && this.claims.price!.monthly ? 'Price a month' : LABEL[k],
        value: this.fmt(k, this.claims[k]!.value),
        flagged: this.flagged.has(k) || undefined,
      }));
    if (this.valuation) rows.splice(2, 0, { key: 'valuation', label: 'So it is worth', value: money(this.valuation, this.currency) });
    return rows;
  }
}

/** Two statements of the same figure. A good month can run ahead of last year's total, but not behind it. */
function agrees(key: Key, a: Claim, b: Claim) {
  if (near(a.value, b.value, 0.15)) return true;
  if (key !== 'revenue' || a.monthly === b.monthly) return false;
  const [month, year] = a.monthly ? [a.value, b.value] : [b.value, a.value];
  return month / year > 1 && month / year < 2;
}

function near(a: number, b: number, tolerance: number) {
  return Math.abs(a - b) <= tolerance * Math.max(Math.abs(a), Math.abs(b));
}

/** Characters between a number and the keyword that explains it. Words after the number count as closer. */
function distance(rule: (typeof RULES)[number], before: string, after: string) {
  if (rule.key === 'customers') return rule.re.test(after) ? 0 : Infinity;
  const a = after.match(rule.re);
  let b = Infinity;
  for (const m of before.matchAll(new RegExp(rule.re.source, 'gi'))) b = before.length - (m.index + m[0].length);
  return Math.min(a ? a.index! : Infinity, b);
}
