import { useMemo, useState } from 'react';
import { Ledger } from '../../engine/ledger';
import { money } from '../../engine/numbers';
import { makeOffer } from '../../engine/offers';
import { SHARKS, SHARK_IDS, sway } from '../../engine/sharks';
import type { SharkId } from '../../engine/types';
import { Creature } from '../Creature';
import { go } from '../router';
import { draft, SAMPLES } from '../TankRoom';

const first = (id: SharkId) => SHARKS[id].name.split(' ')[0]!;

export function Check() {
  return <><PitchCheck /><Numbers /></>;
}

const NEEDED = [['ask', 'how much you want'], ['equity', 'what share you are giving'], ['revenue', 'what you earned'], ['price', 'what you charge'], ['unitCost', 'what one costs to make'], ['cac', 'what a customer costs to win']] as const;

/** Reads a whole pitch with the same ledger the investors use. Nothing leaves the page. */
function PitchCheck() {
  const [text, setText] = useState(SAMPLES[2]!.text);
  const { rows, findings, missing } = useMemo(() => {
    const l = new Ledger();
    l.hear(text);
    const rows = l.rows();
    const has = new Set(rows.map((r) => r.key));
    return { rows, findings: l.findings, missing: NEEDED.filter(([k]) => !has.has(k)).map(([, w]) => w) };
  }, [text]);
  const bad = findings.filter((f) => f.weight <= -0.4);
  const good = findings.filter((f) => f.weight >= 0.4);
  return (
    <section className="check">
      <h1>Check your pitch before they do.</h1>
      <p className="lead">Write it the way you would say it. This is what they will scribble down while you talk.</p>
      <div className="check-desk">
        <div>
          <label htmlFor="draft">Your pitch</label>
          <textarea id="draft" value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} />
          <p className="tries">{SAMPLES.map((s) => <button key={s.name} onClick={() => setText(s.text)}>{s.name}</button>)}<button onClick={() => setText('')}>Clear</button></p>
        </div>
        <div className="slip" aria-live="polite">
          <h2>Their notes</h2>
          {rows.length ? <dl>{rows.map((r) => <div key={r.key} className={r.flagged ? 'bad' : ''}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl> : <p>No numbers yet. Say what you earn and what you want.</p>}
          {bad.length > 0 && <><h3>They will attack</h3><ul className="attack">{bad.map((f) => <li key={f.id}>{f.fact}</li>)}</ul></>}
          {good.length > 0 && <><h3>They will like</h3><ul>{good.map((f) => <li key={f.id}>{f.fact}</li>)}</ul></>}
          {missing.length > 0 && <><h3>They will ask</h3><p>You have not said {missing.length > 1 ? `${missing.slice(0, -1).join(', ')} or ${missing.at(-1)}` : missing[0]}.</p></>}
        </div>
      </div>
      <button className="go" onClick={() => { draft.text = text; go('pitch'); }}>Take it into the tank</button>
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
    <section className="numbers">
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
