import { describe, expect, it } from 'vitest';
import { Ledger } from '../src/engine/ledger';
import { digitise, findAmounts, money } from '../src/engine/numbers';

const after = (...said: string[]) => { const l = new Ledger(); const f = said.map((s) => l.hear(s)); return { l, last: f.at(-1)!, all: f.flat() }; };
const val = (l: Ledger, k: string) => l.rows().find((r) => r.key === k)?.value;

describe('numbers', () => {
  it('reads spoken numbers', () => {
    expect(digitise('two hundred and fifty thousand dollars')).toBe('250000 dollars');
    expect(digitise('twenty five percent')).toBe('25 percent');
    expect(digitise('three point five percent')).toBe('3.5 percent');
    expect(digitise('no one does this')).toBe('no one does this');
  });
  it('understands Indian and western scales', () => {
    expect(findAmounts('₹50 lakh')[0]).toMatchObject({ value: 5e6, currency: '₹', kind: 'money' });
    expect(findAmounts('2 crore rupees')[0]).toMatchObject({ value: 2e7, currency: '₹' });
    expect(findAmounts('$1.5m')[0]).toMatchObject({ value: 1.5e6 });
    expect(findAmounts('20 minutes')[0]).toMatchObject({ value: 20, kind: 'count' });
    expect(money(5e6, '₹')).toBe('₹50 lakh');
  });
});

describe('ledger', () => {
  it('works out the valuation', () => {
    const { l, all } = after("We're asking for $200k for 10% of the company.", 'Last year we made $100,000 in revenue.');
    expect(l.valuation).toBe(2_000_000);
    expect(all.find((f) => f.id === 'multiple')?.fact).toContain('20 times yearly revenue');
  });
  it('joins an ask and an equity split across two bursts of speech', () => {
    expect(after('we are raising 50 lakh rupees', 'for 10 percent').l.valuation).toBe(5e7);
  });
  it('catches a revenue figure that changes', () => {
    const { last } = after('We make $20k a month in revenue.', 'Our revenue is $400k a year.');
    expect(last.find((f) => f.id === 'flip-revenue')?.weight).toBe(-1);
  });
  it('lets a good month run ahead of last year', () => {
    expect(after('We made $240k in revenue last year.', 'We made $25k last month.').last.some((f) => f.id.startsWith('flip'))).toBe(false);
  });
  it('does not take an order size for the ask', () => {
    expect(val(after('We are asking for $200k for 10%.', 'Hospitals want 5000 units at once.').l, 'ask')).toBe('$200k');
  });
  it('accepts a correction', () => {
    expect(after('We make $20k a month.', 'Sorry, I mean revenue is $40k a month.').last.some((f) => f.id.startsWith('flip'))).toBe(false);
  });
  it('does not flag the same figure said another way', () => {
    expect(after('We make $20k a month in revenue.', 'So $240k a year in revenue.').last.some((f) => f.id.startsWith('flip'))).toBe(false);
  });
  it('catches a margin that does not match the price', () => {
    const { all } = after('We sell each bottle for $20.', 'It costs us $12 to make.', 'So our gross margin is 70%.');
    expect(all.find((f) => f.id === 'margin-lie')?.fact).toBe('Selling at $20 and making it for $12 is a 40% margin, not 70%.');
  });
  it('catches revenue the customer count cannot support', () => {
    const { all } = after('We have 100 customers.', 'We charge $20 a month.', 'Revenue is $300k a year.');
    expect(all.some((f) => f.id === 'revenue-gap')).toBe(true);
  });
  it('compares lifetime value with acquisition cost', () => {
    const { l, all } = after('Our CAC is $40 and lifetime value is $200.');
    expect(val(l, 'cac')).toBe('$40');
    expect(all.find((f) => f.id === 'ltv-cac')?.fact).toContain('5 to 1');
  });
  it('reads a whole pitch in one go', () => {
    const { l } = after('We sell a smart water bottle for $35. It costs $9 to make. We sold $180k last year, growing 12% month over month, with 5,000 customers. We are asking for $250k for 8%.');
    expect(Object.fromEntries(l.rows().map((r) => [r.key, r.value]))).toMatchObject({ price: '$35', unitCost: '$9', revenue: '$180k', growth: '12%', customers: '5,000', ask: '$250k', equity: '8%' });
  });
  it('notices the classics', () => {
    const { all } = after('There is no competition.', 'If we get just 1% of the market we are rich.');
    expect(all.map((f) => f.id)).toEqual(expect.arrayContaining(['no-competition', 'one-percent']));
  });
});
