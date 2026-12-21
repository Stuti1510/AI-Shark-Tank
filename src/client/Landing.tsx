import { useEffect, useMemo, useRef, useState } from 'react';
import { Ledger } from '../engine/ledger';
import { money } from '../engine/numbers';
import { makeOffer } from '../engine/offers';
import { scriptedLine } from '../engine/script';
import { SHARKS, SHARK_IDS, sway } from '../engine/sharks';
import type { Finding, SharkId } from '../engine/types';
import { Creature } from './Creature';
import { FloorDemo } from './Floor';
import { BrowserMouth } from './voice/mouth';
import { Cage } from './Water';

export const REPO = 'https://github.com/Stuti1510/chum';
const first = (id: SharkId) => SHARKS[id].name.split(' ')[0]!;

/** Plays one line in an investor's voice, and says who is talking. */
function useVoice() {
  const mouth = useRef<BrowserMouth | undefined>(undefined);
  const n = useRef(0);
  const [talking, setTalking] = useState<SharkId>();
  useEffect(() => () => mouth.current?.close(), []);
  const say = (id: SharkId, text: string) => {
    mouth.current ??= new BrowserMouth({ playing: () => undefined, heard: () => undefined, played: () => setTalking(undefined) });
    const k = ++n.current;
    mouth.current.line(k, id);
    mouth.current.chunk(k, 0, text);
    mouth.current.end(k);
    setTalking(id);
  };
  return { say, talking };
}

export function Landing({ onStart }: { onStart: () => void }) {
  return (
    <div className="landing">
      <Descent />
      <Hero onStart={onStart} />
      <Cast />
      <Numbers />
      <Turns />
      <Seabed onStart={onStart} />
    </div>
  );
}

/** A small cage on a cable that goes down as you do. */
function Descent() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = () => {
      const at = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight));
      el.current?.style.setProperty('--at', String(at));
      el.current?.classList.toggle('low', at > 0.6);
    };
    f();
    addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, []);
  return <div className="descent" ref={el} aria-hidden="true"><i /><Cage /></div>;
}

const TRY = ['We want $500k for 5% and we made $40k last year', 'It sells for $20 and costs us $17 to make', 'There is no competition', 'We make $30k a month with a CAC of $10 and an LTV of $90'];

function react(text: string): { id: SharkId; line: string } {
  const found = new Ledger().hear(text).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const f: Finding | undefined = found[0];
  const by = (t: Finding) => [...SHARK_IDS].sort((a, b) => (SHARKS[b].cares[t.topic] ?? 0) - (SHARKS[a].cares[t.topic] ?? 0))[0]!;
  const id = f ? by(f) : 'octavia';
  const intent = f ? { kind: f.weight < 0 ? 'interrupt' as const : 'react' as const, topic: f.topic, fact: f.fact } : { kind: 'question' as const, topic: 'ops' as const };
  const line = scriptedLine({ shark: id, intent, phase: 'pitch', transcript: Array.from({ length: text.length % 3 }, () => ({ who: 'founder' as const, text: '', at: 0 })), rows: [], conviction: 50, currency: '$' });
  return { id, line: f && f.weight < 0 ? `${SHARKS[id].openers[0]} ${line}` : line };
}

function Hero({ onStart }: { onStart: () => void }) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState<{ id: SharkId; line: string }>();
  const { say, talking } = useVoice();
  const go = (t: string) => { if (!t.trim()) return; const r = react(t); setReply(r); say(r.id, r.line); };
  return (
    <section className="hero">
      <nav>
        <a className="wordmark" href="#top" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }}>Chum</a>
        <span className="grow" />
        <a href="#investors">Investors</a><a href="#numbers">Numbers</a><a href="#turns">How it works</a><a href={REPO} target="_blank" rel="noreferrer">Code</a>
        <button className="go" onClick={onStart}>Start pitching</button>
      </nav>
      <div className="hero-copy">
        <h1>Five investors. No manners.</h1>
        <p>Pitch your startup out loud. They cut in, check your maths while you talk, then make an offer or swim off.</p>
        <form onSubmit={(e) => { e.preventDefault(); go(text); }}>
          <label htmlFor="bait" className="sr">One line of your pitch</label>
          <input id="bait" value={text} onChange={(e) => setText(e.target.value)} placeholder="Throw them one line of your pitch" autoComplete="off" maxLength={200} />
          <button className="go">Say it</button>
        </form>
        <p className="tries">{TRY.map((t) => <button key={t} onClick={() => { setText(t); go(t); }}>{t}</button>)}</p>
      </div>
      <div className="lineup">
        <Wave className="back" />
        {SHARK_IDS.map((id) => (
          <div key={id} className={`peek p-${id} ${reply?.id === id ? 'up' : ''}`}>
            <Creature id={id} mood={reply?.id === id ? (reply.line.startsWith(SHARKS[id].openers[0]!) ? 14 : 92) : 58} talking={talking === id} />
          </div>
        ))}
        {reply && <p className={`bite by-${reply.id}`} key={reply.line} role="status"><b>{first(reply.id)}</b> {reply.line}</p>}
        <Wave className="front" />
      </div>
    </section>
  );
}

function Wave({ className }: { className: string }) {
  return <svg className={`wave ${className}`} viewBox="0 0 2400 90" preserveAspectRatio="none" aria-hidden="true"><path d={`M0 90V36${Array.from({ length: 12 }, () => 'q50 -34 100 0t100 0').join('')}V90Z`} /></svg>;
}

function Cast() {
  const [id, setId] = useState<SharkId>('margo');
  const [pokes, setPokes] = useState(0);
  const { say, talking } = useVoice();
  const s = SHARKS[id];
  const choose = (n: SharkId) => { setId(n); setPokes(0); };
  const line = (kind: 'question' | 'nudge' | 'out') => scriptedLine({ shark: id, intent: { kind, topic: s.agenda[0]! }, phase: 'grill', transcript: [], rows: [], conviction: 50, currency: '$' });
  const poke = () => { const n = pokes + 1; setPokes(n); if (n === 3) say(id, line('nudge')); if (n >= 6) { say(id, line('out')); setPokes(6); } };
  return (
    <section className={`cast-stage by-${id}`} id="investors">
      <div className="portrait">
        <button key={id} className={`pokeable ${pokes >= 6 ? 'off' : ''}`} onClick={poke} aria-label={`Poke ${s.name}`}><Creature id={id} mood={70 - pokes * 13} talking={talking === id} eager={pokes / 6} /></button>
        {pokes >= 6 && <button className="second back" onClick={() => setPokes(0)}>Coax {first(id)} back</button>}
      </div>
      <div className="bio">
        <h2>{s.name}</h2>
        <p className="lead">{s.blurb}</p>
        <dl><div><dt>Loves</dt><dd>{s.loves}</dd></div><div><dt>Leaves over</dt><dd>{s.leaves}</dd></div></dl>
        <div className="row"><button className="go" onClick={() => say(id, line('question'))}>Hear {first(id)}</button><span className="hint">{pokes === 0 ? 'Or poke. Everyone does.' : pokes < 3 ? 'They felt that.' : pokes < 6 ? 'You should stop.' : 'Well, that is that.'}</span></div>
      </div>
      <div className="picker" role="group" aria-label="Choose an investor">
        {SHARK_IDS.map((n) => <button key={n} aria-pressed={n === id} onClick={() => choose(n)}><Creature id={n} mood={60} /><span>{first(n)}</span></button>)}
      </div>
    </section>
  );
}

function Numbers() {
  const [ask, setAsk] = useState(500);
  const [equity, setEquity] = useState(5);
  const [revenue, setRevenue] = useState(240);
  const [margin, setMargin] = useState(45);
  const { l, moods } = useMemo(() => {
    const led = new Ledger();
    const f = led.hear(`We are asking for $${ask}k for ${equity}% of the company. Our gross margin is ${margin}%. ${revenue ? `Revenue is $${revenue}k a year.` : 'We are pre-revenue.'}`);
    const last = new Map(f.map((x) => [x.id, x]));
    if (last.has('multiple')) last.delete('valuation');
    // Exaggerated against the real game, where the same findings land one at a time.
    const m = Object.fromEntries(SHARK_IDS.map((id) => [id, Math.max(0, Math.min(100, SHARKS[id].start + [...last.values()].reduce((n, x) => n + sway(SHARKS[id], x), 0) * 1.9))])) as Record<SharkId, number>;
    return { l: led, moods: m };
  }, [ask, equity, revenue, margin]);
  const v = l.valuation!;
  const mult = revenue ? v / (revenue * 1000) : Infinity;
  const inn = SHARK_IDS.filter((id) => moods[id] >= 38);
  return (
    <section className="numbers" id="numbers">
      <div className="numbers-copy">
        <h2>Move the numbers until nobody leaves.</h2>
        <div className="sliders">
          <Slider id="ask" label="You ask for" value={ask} show={money(ask * 1000)} min={50} max={2000} step={50} set={setAsk} />
          <Slider id="equity" label="You give up" value={equity} show={`${equity}%`} min={1} max={40} step={1} set={setEquity} />
          <Slider id="revenue" label="Revenue last year" value={revenue} show={revenue ? money(revenue * 1000) : 'None'} min={0} max={3000} step={20} set={setRevenue} />
          <Slider id="margin" label="Gross margin" value={margin} show={`${margin}%`} min={5} max={90} step={1} set={setMargin} />
        </div>
        <p className="worth">That makes the company worth <b>{money(v)}</b>{revenue ? <>, or <b>{mult >= 10 ? Math.round(mult) : mult.toFixed(1)} times</b> a year of sales.</> : ', on no sales at all.'}</p>
      </div>
      <div className="verdicts">
        {SHARK_IDS.map((id) => {
          const stay = moods[id] >= 38;
          const o = stay ? makeOffer(id, { conviction: moods[id], out: false, spoke: 0 }, l) : undefined;
          return <figure key={id} className={stay ? '' : 'gone'}><div><Creature id={id} mood={moods[id]} /></div><figcaption><b>{first(id)}</b>{o ? `${money(o.amount)} for ${o.equity}%` : 'Swam off'}</figcaption></figure>;
        })}
        <p className="tally" role="status">{inn.length === 5 ? 'All five are still here.' : inn.length ? `${inn.length} still here.` : 'You are alone in the tank.'}</p>
      </div>
    </section>
  );
}

function Slider({ id, label, value, show, min, max, step, set }: { id: string; label: string; value: number; show: string; min: number; max: number; step: number; set: (n: number) => void }) {
  return <div className="slider"><label htmlFor={`s-${id}`}>{label}</label><output htmlFor={`s-${id}`}>{show}</output><input id={`s-${id}`} type="range" {...{ min, max, step, value }} style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => set(+e.target.value)} /></div>;
}

function Turns() {
  return (
    <section className="turns" id="turns">
      <h2>Six voices, one microphone.</h2>
      <p className="lead">This is the real engine running with a pretend founder. Each investor bids for the microphone, and the first bid past the white mark gets it. Cut one off and watch what happens.</p>
      <FloorDemo />
      <div className="facts">
        <div><h3>The reply starts before you finish</h3><p>A quarter of a second into your pause, the likeliest investor is already writing. If you carry on, that draft is thrown away.</p></div>
        <div><h3>They only remember what you heard</h3><p>Talk over someone and their line is trimmed to the last word that reached your speakers. Nobody refers to a sentence you never let them say.</p></div>
        <div><h3>The language model never does the maths</h3><p>Every figure you say is parsed and checked by ordinary code. The model only gets to be rude about the result.</p></div>
      </div>
    </section>
  );
}

function Seabed({ onStart }: { onStart: () => void }) {
  return (
    <section className="seabed">
      <Cage />
      <h2>The cage is open.</h2>
      <button className="go big" onClick={onStart}>Start pitching</button>
      <footer><span>Built by Stuti</span><a href={REPO} target="_blank" rel="noreferrer">Read the code on GitHub</a><span>Five invented investors. No real money.</span></footer>
    </section>
  );
}
