import { useEffect, useRef, useState } from 'react';
import { Room } from '../engine/room';
import { ScriptedBrain } from '../engine/script';
import { SHARKS, SHARK_IDS } from '../engine/sharks';
import type { RoomEvent, SharkId } from '../engine/types';
import { useTick } from './Creature';
import { SAMPLES } from './TankRoom';

type Who = SharkId | 'founder';
interface Seg { who: Who; from: number; to?: number; cut?: boolean; line?: number }

const ANSWERS = [
  'We made $25k last month and $22k the month before.', 'It is going really well honestly.', 'We spend about $12 to acquire each customer, and lifetime value is $90.',
  'My brother runs the warehouse, I sell to clinics, and we ship every order the same day.', 'Most of it goes on stock, because hospitals order five thousand boxes at once.', 'I watched my own father miss his tablets for a week.',
];
const COLORS: Record<Who, string> = { founder: '#f4fcf8', margo: '#8fb9d1', baz: '#ffc62b', octavia: '#ff7a5e', silas: '#a77bd6', ingrid: '#8cc573' };
const LANES: Who[] = ['founder', ...SHARK_IDS];
const SPAN = 26;

/** A real Room running with a pretend founder, drawn as it happens. */
class Demo {
  t = 0;
  segs: Seg[] = [];
  bids: Partial<Record<SharkId, number>> = {};
  bar = 1;
  words = '';
  who: Who = 'founder';
  private room: Room;
  private line?: { id: number; text: string; since?: number; ended: boolean };
  private say: string[] = [];
  private said = 0;
  private wait = 0;
  private turn = 0;
  over = false;

  constructor() {
    this.room = new Room({ brain: new ScriptedBrain(), now: () => this.t, emit: (e) => this.on(e) });
    this.begin(SAMPLES[2]!.text);
  }
  private begin(text: string) { this.say = text.split(' '); this.said = 0; this.wait = 0; }
  private open(who: Who, line?: number) { this.close(); this.segs.push({ who, from: this.t, line }); this.who = who; this.words = ''; }
  private close(cut = false) { const s = this.segs.at(-1); if (s && s.to === undefined) { s.to = this.t; s.cut = cut || undefined; } }

  private on(e: RoomEvent) {
    if (e.t === 'line') { this.close(e.kind === 'interrupt'); this.say = []; this.line = { id: e.id, text: '', ended: false }; this.open(e.shark, e.id); }
    if (e.t === 'chunk' && this.line?.id === e.id) { this.line.text += `${e.text} `; this.line.since ??= this.t; }
    if (e.t === 'lineEnd' && this.line?.id === e.id) this.line.ended = true;
    if (e.t === 'cancel') { this.close(true); this.line = undefined; }
    if (e.t === 'bids') { this.bids = Object.fromEntries(e.bids.map((b) => [b.shark, b.urgency])); this.bar = e.bar; }
    if (e.t === 'done' || (e.t === 'phase' && e.phase === 'offers')) this.over = true;
  }

  talkOver() {
    if (!this.line) return false;
    this.begin('Sorry, can I finish? It is a two part answer and the second part matters.');
    this.step(0);
    return true;
  }

  step(dt: number) {
    this.t += dt * 1000;
    if (this.say.length) {
      const due = (this.wait += dt) * 3.4;
      if (this.said === 0 && this.segs.at(-1)?.who !== 'founder') this.said = 1;
      while (this.said < Math.min(this.say.length, Math.max(3, due))) this.said++;
      const text = this.say.slice(0, this.said).join(' ');
      this.room.input({ t: 'partial', text });
      if (!this.line) {
        const s = this.segs.at(-1);
        if (!s || s.who !== 'founder' || s.to !== undefined) this.open('founder');
        this.words = text;
        if (this.said >= this.say.length) { this.room.input({ t: 'final', text }); this.close(); this.say = []; }
      }
    } else if (this.line) {
      const l = this.line;
      if (l.since !== undefined) {
        const n = Math.floor(((this.t - l.since) / 1000) * 17);
        this.words = l.text.slice(0, n);
        this.room.input({ t: 'heard', id: l.id, chars: n });
        if (l.ended && n >= l.text.length) { this.close(); this.line = undefined; this.wait = -0.5; this.room.input({ t: 'played', id: l.id }); if (!this.line) this.begin(ANSWERS[this.turn++ % ANSWERS.length]!); }
      }
    }
    this.room.tick();
  }
}

export function FloorDemo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const demo = useRef<Demo>(new Demo());
  const seen = useRef(false);
  const [now, setNow] = useState<{ who: Who; words: string }>({ who: 'founder', words: '' });

  useEffect(() => {
    const o = new IntersectionObserver(([e]) => { seen.current = !!e?.isIntersecting; }, { threshold: 0.2 });
    if (canvas.current) o.observe(canvas.current);
    return () => o.disconnect();
  }, []);

  useTick((_t, dt) => {
    const c = canvas.current;
    if (!c || !seen.current) return;
    let d = demo.current;
    if (d.over) d = demo.current = new Demo();
    d.step(dt);
    if (now.who !== d.who || now.words !== d.words) setNow({ who: d.who, words: d.words });

    const dpr = Math.min(devicePixelRatio, 2);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const gutter = w < 600 ? 66 : 104;
    const edge = w - (w < 600 ? 54 : 110);
    const lane = h / LANES.length;
    const x = (ms: number) => edge - ((d.t - ms) / 1000 / SPAN) * (edge - gutter);
    g.textBaseline = 'middle';
    LANES.forEach((who, i) => {
      const y = lane * (i + 0.5);
      g.fillStyle = 'rgba(244,252,248,.13)';
      g.fillRect(gutter, y - 1, edge - gutter, 2);
      g.fillStyle = '#f4fcf8';
      g.font = `600 ${w < 600 ? 14 : 17}px "Familjen Grotesk Variable", sans-serif`;
      g.fillText(who === 'founder' ? 'You' : SHARKS[who].name.split(' ')[0]!, 0, y);
      // Bids live to the right of now: a line to clear and a bar trying to clear it.
      if (who !== 'founder') {
        const room = w - edge - 14;
        const b = d.bids[who] ?? 0;
        g.globalAlpha = 0.28; g.fillStyle = COLORS[who]; g.fillRect(edge + 12, y - 7, room, 14);
        g.globalAlpha = 1; g.fillRect(edge + 12, y - 7, room * b, 14);
        g.fillStyle = '#f4fcf8'; g.fillRect(edge + 12 + room * Math.min(1, d.bar) - 1.5, y - 12, 3, 24);
      }
    });
    d.segs = d.segs.filter((s) => (s.to ?? d.t) > d.t - SPAN * 1000);
    for (const s of d.segs) {
      const y = lane * (LANES.indexOf(s.who) + 0.5);
      const a = Math.max(gutter, x(s.from));
      const b = x(s.to ?? d.t);
      if (b - a < 1) continue;
      const half = Math.min(17, lane * 0.36);
      g.fillStyle = COLORS[s.who];
      g.beginPath();
      g.moveTo(a, y - half); g.lineTo(b, y - half);
      if (s.cut) { g.lineTo(b - 9, y - half / 2); g.lineTo(b, y); g.lineTo(b - 9, y + half / 2); }
      g.lineTo(b, y + half); g.lineTo(a, y + half);
      g.fill();
    }
    g.fillStyle = '#ff6247';
    g.fillRect(edge - 1.5, 0, 3, h);
  });

  const speaking = now.who === 'founder' ? 'You' : SHARKS[now.who].name.split(' ')[0];
  return (
    <div className="floor">
      <canvas ref={canvas} role="img" aria-label="A live timeline with one row for you and one for each investor. Only one row is ever filled at a time." />
      <div className="floor-said"><p className={`by-${now.who === 'founder' ? 'you' : now.who}`}><b>{speaking}</b> {now.words}</p>
        <button className="go" onClick={() => demo.current.talkOver()} disabled={now.who === 'founder'}>Talk over them</button></div>
    </div>
  );
}
