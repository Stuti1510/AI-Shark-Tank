export type SharkId = 'margo' | 'baz' | 'octavia' | 'silas' | 'ingrid';

export type Phase = 'pitch' | 'grill' | 'offers' | 'done';

export type Topic =
  | 'revenue' | 'margin' | 'cac' | 'churn' | 'valuation' | 'growth' | 'market'
  | 'competition' | 'ops' | 'team' | 'use' | 'brand' | 'why' | 'price' | 'customers';

export type IntentKind = 'interrupt' | 'question' | 'followup' | 'react' | 'nudge' | 'offer' | 'out' | 'counter' | 'closing';

/** Why an investor wants the floor. The brain turns this into words. It never invents the numbers. */
export interface Intent {
  kind: IntentKind;
  topic: Topic;
  /** Pre-computed arithmetic the line must use, already checked by the ledger. */
  fact?: string;
  findingId?: string;
  /** Investor being answered, for investor-to-investor exchanges. */
  toward?: SharkId;
  offer?: Offer;
  verdict?: 'accept' | 'hold' | 'walk';
}

export interface Bid { shark: SharkId; urgency: number; intent: Intent; reason: string }

export interface Offer {
  shark: SharkId;
  amount: number;
  equity: number;
  /** Extra strings attached, e.g. a royalty. */
  terms?: string;
  final?: boolean;
}

export interface Turn {
  who: 'founder' | SharkId;
  text: string;
  /** True when the speaker was talked over, so text holds only what was heard. */
  cut?: boolean;
  at: number;
}

export type Finding = {
  id: string;
  topic: Topic;
  /** Positive helps the founder, negative hurts. -1..1 */
  weight: number;
  /** One short sentence with the maths done. */
  fact: string;
};

export interface LedgerRow { key: string; label: string; value: string; flagged?: boolean }

export interface SharkState { conviction: number; out: boolean; offer?: Offer; spoke: number }

export interface Summary {
  id?: string;
  deal?: Offer;
  offers: Offer[];
  outs: SharkId[];
  ledger: LedgerRow[];
  findings: Finding[];
  interruptions: number;
  bargeIns: number;
  dodged: number;
  latencyMs?: number;
  currency: string;
  transcript: Turn[];
}

/** Everything the room tells the outside world. The same events cross the socket. */
export type RoomEvent =
  | { t: 'phase'; phase: Phase; msLeft: number }
  | { t: 'line'; id: number; shark: SharkId; kind: IntentKind }
  | { t: 'chunk'; id: number; seq: number; text: string }
  | { t: 'lineEnd'; id: number }
  | { t: 'cancel'; id: number }
  | { t: 'sharks'; sharks: Record<SharkId, SharkState> }
  | { t: 'bids'; bids: { shark: SharkId; urgency: number; reason: string }[]; bar: number }
  | { t: 'ledger'; rows: LedgerRow[]; findings: Finding[]; currency: string }
  | { t: 'turn'; turn: Turn }
  | { t: 'speculation'; outcome: 'used' | 'discarded'; savedMs: number }
  | { t: 'done'; summary: Summary };

/** Everything the founder's side tells the room. */
export type RoomInput =
  /** `typed` text never counts as finished until it is sent, however long the pause. */
  | { t: 'partial'; text: string; typed?: boolean }
  | { t: 'final'; text: string }
  | { t: 'playing'; id: number }
  | { t: 'heard'; id: number; chars: number }
  | { t: 'played'; id: number }
  | { t: 'finishPitch' }
  | { t: 'accept'; shark: SharkId }
  | { t: 'decline' }
  | { t: 'counter'; shark: SharkId; amount: number; equity: number }
  | { t: 'latency'; ms: number };

export interface BrainRequest {
  shark: SharkId;
  intent: Intent;
  phase: Phase;
  transcript: Turn[];
  rows: LedgerRow[];
  conviction: number;
  /** Words already spoken on the investor's behalf while the model warmed up. */
  opener?: string;
  currency: string;
}

export interface Brain {
  /** Streams text. Must stop promptly when the signal aborts. */
  speak(req: BrainRequest, signal: AbortSignal): AsyncIterable<string>;
  /** Optional, off the critical path: conviction changes for an answer. */
  judge?(answer: string, question: string, signal: AbortSignal): Promise<Partial<Record<SharkId, number>>>;
}
