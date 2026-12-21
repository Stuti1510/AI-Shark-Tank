/** Small, pure decisions about live speech. */

/**
 * How long to wait after the founder goes quiet before deciding they are finished.
 * A fixed timeout either cuts people off or feels dead, so the wait depends on how the sentence ended.
 */
export function endpointDelay(partial: string, pitching: boolean): number {
  const t = partial.trim().toLowerCase();
  if (!t) return 1200;
  const base = pitching ? 1500 : 650;
  if (/\b(and|but|so|because|or|the|a|an|to|of|for|with|um+|uh+|like|is|are|our|we|that|which|my|i)[,.…]?$/.test(t)) return base + 900;
  if (/[.?!]$/.test(t)) return base - (pitching ? 300 : 200);
  if (t.split(/\s+/).length <= 2 && !/^(yes|no|yeah|nope|deal|zero|none)\b/.test(t)) return base + 450;
  return base;
}

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/**
 * Laptop speakers feed the investors' own voices back into the microphone. Text that is mostly
 * made of what is being played right now is an echo and must not count as the founder talking.
 */
export function isEcho(heard: string, playing: string): boolean {
  const h = words(heard);
  if (!h.length) return true;
  const p = words(playing);
  if (!p.length) return false;
  const bag = new Map<string, number>();
  for (const w of p) bag.set(w, (bag.get(w) ?? 0) + 1);
  let hit = 0;
  for (const w of h) {
    const n = bag.get(w) ?? 0;
    if (n > 0) { hit++; bag.set(w, n - 1); }
  }
  return hit / h.length >= 0.7;
}

/** Ignores the "mm-hm" that listeners make without wanting the floor. */
export function isBackchannel(text: string) {
  return /^(?:\s*(?:ok(?:ay)?|yeah|yes|right|sure|uh[- ]?huh|mm+|hm+|got it|i see)[\s,.]*){1,2}$/i.test(text);
}

/** Groups a token stream into pieces worth synthesising: a short first clause for speed, then sentences. */
export async function* clauses(tokens: AsyncIterable<string>): AsyncGenerator<string> {
  let buf = '';
  let first = true;
  for await (const tok of tokens) {
    buf += tok;
    for (;;) {
      const re = first ? /^[\s\S]{12,}?[,.;:?!](?=\s)/ : /^[\s\S]{18,}?[.?!](?=\s)/;
      const m = buf.match(re);
      if (!m) break;
      yield m[0].trim();
      buf = buf.slice(m[0].length);
      first = false;
    }
  }
  if (buf.trim()) yield buf.trim();
}

/** Keeps only the part of a line the listener actually heard, rounded to a whole word. */
export function heardPart(text: string, chars: number): string {
  if (chars >= text.length) return text;
  const cut = text.slice(0, Math.max(0, chars));
  return cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : '';
}
