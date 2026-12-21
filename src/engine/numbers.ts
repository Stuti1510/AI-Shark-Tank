/** Spoken-number parsing. Speech recognisers return a mix of "$50k", "50 lakh" and "fifty thousand". */

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};
const SCALE: Record<string, number> = {
  hundred: 100, thousand: 1e3, k: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, million: 1e6, mil: 1e6, m: 1e6,
  crore: 1e7, crores: 1e7, cr: 1e7, billion: 1e9, bn: 1e9, b: 1e9, trillion: 1e12,
};
const WORDS = Object.keys(UNITS).join('|');

/** Turns runs of number words into digits, leaving everything else untouched. */
export function digitise(input: string): string {
  const run = new RegExp(
    `\\b(?:${WORDS})(?:[\\s-]+(?:and[\\s-]+)?(?:${WORDS}|hundred|thousand|lakhs?|million|crores?|billion))*(?:\\s+point\\s+(?:${WORDS}))?\\b`, 'gi');
  return input.replace(run, (match) => {
    const [whole = '', frac] = match.toLowerCase().split(/\s+point\s+/);
    const parts = whole.split(/[\s-]+/).filter((w) => w !== 'and');
    // A lone "one" is usually a pronoun ("no one", "one of them").
    if (parts.length === 1 && parts[0] === 'one' && !frac) return match;
    let total = 0;
    let current = 0;
    for (const w of parts) {
      if (w in UNITS) current += UNITS[w]!;
      else if (w === 'hundred') current = (current || 1) * 100;
      else { total += (current || 1) * SCALE[w]!; current = 0; }
    }
    const n = total + current;
    return frac ? `${n}.${UNITS[frac] ?? 0}` : String(n);
  });
}

export interface Amount {
  kind: 'money' | 'percent' | 'count';
  value: number;
  currency?: string;
  start: number;
  end: number;
}

const CURRENCY: [RegExp, string][] = [
  [/₹|\brs\.?\b|\brupees?\b|\binr\b/i, '₹'],
  [/€|\beuros?\b/i, '€'],
  [/£|\bpounds?\b/i, '£'],
  [/\$|\bdollars?\b|\bbucks\b|\busd\b/i, '$'],
];

export function findAmounts(text: string): Amount[] {
  const re = /(₹|€|£|\$|\brs\.?\s*|\binr\s*)?\s*(\d[\d,]*(?:\.\d+)?)\s*(thousand|lakhs?|lac|million|mil|crores?|cr|billion|bn|trillion|k|m|b)?(?![a-z])\s*(%|per\s?cent|percent(?:age)?|rupees?|dollars?|bucks|euros?|pounds?)?/gi;
  const out: Amount[] = [];
  for (const m of text.matchAll(re)) {
    const [raw, pre, digits, scale, post] = m;
    const lead = raw.length - raw.trimStart().length;
    const start = m.index + lead;
    const value = Number(digits!.replace(/,/g, '')) * (scale ? SCALE[scale.toLowerCase()] ?? 1 : 1);
    if (!Number.isFinite(value)) continue;
    const marker = `${pre ?? ''} ${post ?? ''}`;
    const currency = CURRENCY.find(([r]) => r.test(marker))?.[1];
    const kind = /%|cent/i.test(post ?? '') ? 'percent' : currency ? 'money' : 'count';
    out.push({ kind, value, currency, start, end: m.index + raw.trimEnd().length });
  }
  return out;
}

export function money(n: number, currency = '$'): string {
  const f = (v: number) => {
    const s = v >= 100 ? v.toFixed(0) : v.toFixed(v % 1 && v < 10 ? 2 : 1);
    return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  };
  const a = Math.abs(n);
  if (currency === '₹') {
    if (a >= 1e7) return `₹${f(n / 1e7)} crore`;
    if (a >= 1e5) return `₹${f(n / 1e5)} lakh`;
    return `₹${Math.round(n).toLocaleString('en-IN')}`;
  }
  if (a >= 1e9) return `${currency}${f(n / 1e9)} billion`;
  if (a >= 1e6) return `${currency}${f(n / 1e6)} million`;
  if (a >= 1e4) return `${currency}${f(n / 1e3)}k`;
  return `${currency}${n % 1 ? n.toFixed(2) : n.toLocaleString('en-US')}`;
}
