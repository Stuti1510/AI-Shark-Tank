import type { Finding, SharkId, Topic } from './types';

export interface Shark {
  id: SharkId;
  name: string;
  species: string;
  /** Shown to visitors. */
  blurb: string;
  leaves: string;
  loves: string;
  /** Prompt for the language model. */
  persona: string;
  /** How hard each topic pulls this investor towards the microphone, 0..1. */
  cares: Partial<Record<Topic, number>>;
  /** Questions they get to when nothing better has come up, in order. */
  agenda: Topic[];
  /** 0 = waits politely, 1 = cuts you off mid-word. */
  rudeness: number;
  start: number;
  /** What being talked over does to their conviction. */
  bargeIn: number;
  openers: string[];
  voice: { pitch: number; rate: number; female: boolean; accent: string[]; aura: string };
}

export const SHARKS: Record<SharkId, Shark> = {
  margo: {
    id: 'margo', name: 'Margo Vance', species: 'Great white',
    blurb: 'Built and sold three logistics companies. Does the division in her head while you are still talking.',
    leaves: 'A number that changes', loves: 'Margins you can prove',
    persona: 'Margo Vance, a former logistics founder. Cold, exact, dry. Short declarative sentences. Never raises her voice. Lives for unit economics and hates a number that changes.',
    cares: { margin: 1, revenue: 0.95, cac: 0.9, churn: 0.7, valuation: 0.6, price: 0.6 },
    agenda: ['revenue', 'margin', 'cac', 'churn'], rudeness: 0.85, start: 46, bargeIn: 3,
    openers: ['Stop.', 'No. Hold on.', 'Wait. Back up.'],
    voice: { pitch: 0.85, rate: 1.02, female: true, accent: ['en-GB', 'en-US'], aura: 'aura-2-athena-en' },
  },
  baz: {
    id: 'baz', name: 'Baz Bellweather', species: 'Pufferfish',
    blurb: 'Made a fortune in shopping channels. Falls in love in ten seconds, takes offence in five.',
    leaves: 'Being bored, or being corrected', loves: 'A story he can shout',
    persona: 'Baz Bellweather, a shopping-channel tycoon with an enormous ego. Loud, theatrical, interrupts himself, name-drops himself in the third person now and then. Cares about brand, story and how it sells on screen.',
    cares: { brand: 1, market: 0.75, growth: 0.8, price: 0.6, customers: 0.6, why: 0.4 },
    agenda: ['brand', 'market', 'growth', 'price'], rudeness: 0.95, start: 58, bargeIn: -6,
    openers: ['Whoa, whoa, whoa!', 'Hang on, hang on!', 'Baz has a question!'],
    voice: { pitch: 1.25, rate: 1.14, female: false, accent: ['en-AU', 'en-US'], aura: 'aura-2-arcas-en' },
  },
  octavia: {
    id: 'octavia', name: 'Octavia Quill', species: 'Octopus',
    blurb: 'Runs eight companies at once. Wants to know who picks up the phone when the delivery van breaks down.',
    leaves: 'Hand-waving about the how', loves: 'Someone who has done the boring part',
    persona: 'Octavia Quill, an operator who runs eight companies. Fast, practical, slightly distracted, warm underneath. Asks how things actually get done: suppliers, hiring, day-to-day work.',
    cares: { ops: 1, use: 0.9, team: 0.85, customers: 0.6, churn: 0.6, margin: 0.35 },
    agenda: ['ops', 'use', 'team', 'customers'], rudeness: 0.55, start: 50, bargeIn: 0,
    openers: ['Sorry, quick one.', 'Can I jump in?', 'One second.'],
    voice: { pitch: 1.12, rate: 1.16, female: true, accent: ['en-IN', 'en-US'], aura: 'aura-2-thalia-en' },
  },
  silas: {
    id: 'silas', name: 'Silas Lure', species: 'Anglerfish',
    blurb: 'Private credit. The friendliest voice in the tank, attached to the worst paperwork.',
    leaves: 'A founder who reads contracts', loves: 'A founder who needs the money',
    persona: 'Silas Lure, a private-credit dealmaker. Soft, charming, patient, faintly menacing. Flatters first, then steers towards royalties and control. Calls the founder "my friend".',
    cares: { valuation: 1, use: 0.7, revenue: 0.6, cac: 0.4, competition: 0.7 },
    agenda: ['valuation', 'competition', 'use', 'revenue'], rudeness: 0.4, start: 52, bargeIn: -1,
    openers: ['If I may, my friend.', 'Gently, gently.', 'Let me help you there.'],
    voice: { pitch: 0.65, rate: 0.9, female: false, accent: ['en-GB', 'en-US'], aura: 'aura-2-draco-en' },
  },
  ingrid: {
    id: 'ingrid', name: 'Ingrid Holm', species: 'Sea turtle',
    blurb: 'Forty years of backing people nobody else would. Slow to speak, impossible to fool.',
    leaves: 'A founder in it for the exit', loves: 'A reason you cannot stop',
    persona: 'Ingrid Holm, a forty-year veteran investor. Slow, kind, plain-spoken, impossible to fool. Asks why the founder is doing this and what happens when it goes wrong. Warns founders about bad terms.',
    cares: { why: 1, team: 0.8, competition: 0.6, growth: 0.35, churn: 0.4 },
    agenda: ['why', 'team', 'competition', 'customers'], rudeness: 0.2, start: 55, bargeIn: -2,
    openers: ['Dear, one moment.', 'Slow down.'],
    voice: { pitch: 0.95, rate: 0.84, female: true, accent: ['en-IE', 'en-GB', 'en-US'], aura: 'aura-2-cora-en' },
  },
};

export const SHARK_IDS = Object.keys(SHARKS) as SharkId[];

/** How much one finding moves one investor. */
export function sway(shark: Shark, f: Finding): number {
  const care = shark.cares[f.topic] ?? 0.2;
  const scale = f.weight < 0 ? 17 : 9;
  return f.weight * scale * (0.35 + 0.65 * care);
}
