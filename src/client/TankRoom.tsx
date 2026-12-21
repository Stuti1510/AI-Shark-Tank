import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { money } from '../engine/numbers';
import { SHARKS, SHARK_IDS } from '../engine/sharks';
import type { Offer, SharkId, Summary } from '../engine/types';
import { Creature } from './Creature';
import { href, Link } from './router';
import { useTank, type Tank, type TankState } from './useTank';
import { canListen } from './voice/ears';
import { Cage, Water } from './Water';

export const SAMPLES = [
  { name: 'Smart pill box', text: 'Hi, I am Asha. I was a nurse for nine years. We make a smart pill box that calls the family when a dose is missed. We sell it for $60 and it costs us $18 to make. We made $240k in revenue last year. We are asking for $200k for 10% of the company.' },
  { name: 'Tiffin subscriptions', text: 'We deliver home-cooked tiffins to offices in Pune. We charge ₹3,000 a month and we have 400 customers. Our revenue is ₹3 crore a year. There is no competition. We are asking for ₹50 lakh for 5% of the company.' },
  { name: 'Glow bottle', text: 'We make a water bottle that glows when you forget to drink. We sell it for $20 and it costs us $12 to make. Our gross margin is 70%. If we get just 1% of the market we are huge. We are raising $500k for 5%.' },
];

/** A pitch written on the checking page, waiting to be used in the tank. */
export const draft = { text: '' };

const first = (id: SharkId) => SHARKS[id].name.split(' ')[0]!;

export function TankRoom({ onLeave }: { onLeave: () => void }) {
  const tank = useTank();
  const { state } = tank;
  const cage = useRef<HTMLDivElement>(null);
  const faces = useRef<Partial<Record<SharkId, HTMLDivElement | null>>>({});
  const speaker = state.line && !state.line.over ? state.line.shark : undefined;
  const speakerEl = useRef<HTMLDivElement | null>(null);
  speakerEl.current = speaker ? faces.current[speaker] ?? null : null;
  const depth = depthOf(state);
  const live = state.phase !== 'ready' && state.phase !== 'done';

  return (
    <main className={`tank phase-${state.phase}`} style={{ '--depth': depth } as CSSProperties}>
      <Water depth={depth} talkX={speaker && speakerEl.current ? centre(speakerEl.current) : undefined} />
      <header className="tank-top">
        <button className="wordmark" onClick={() => { tank.quit(); onLeave(); }}>AI Shark Tank</button>
        {live && <Stage state={state} />}
        <span className="grow" />
        {live && <button className="plain" aria-pressed={state.muted} onClick={() => tank.mute(!state.muted)}>{state.muted ? 'Unmute' : 'Mute'}<span className="mute-what"> investors</span></button>}
        <button className="plain" onClick={() => { tank.quit(); onLeave(); }}>Leave</button>
      </header>

      <div className="shaft" aria-hidden="true">
        <span style={{ top: '4%' }}>They want in</span><span style={{ top: '92%' }}>You lost them</span>
        <div className="winch" key={state.jolt} ref={cage}><i /><Cage className={state.jolt ? 'jolt' : ''} /></div>
      </div>

      <div className={`shoal ${speaker ? 'busy' : ''}`}>
        {SHARK_IDS.map((id) => {
          const s = state.sharks[id];
          const bid = state.bids.find((b) => b.shark === id);
          const leaving = s.out && speaker !== id;
          return (
            <div key={id} ref={(el) => { faces.current[id] = el; }} className={`berth b-${id} ${speaker === id ? 'on' : ''} ${leaving ? 'gone' : ''} ${state.line?.kind === 'interrupt' && speaker === id ? 'lunge' : ''}`}>
              <Creature id={id} mood={s.conviction} talking={speaker === id && (state.line?.heard ?? 0) > 0} eager={bid ? Math.max(0, bid.urgency - 0.4) * 1.6 : 0} watch={speaker && speaker !== id ? speakerEl : live ? cage : undefined} />
              <div className="tag"><b>{first(id)}</b><span className="keen" role="meter" aria-label={`${first(id)}'s interest`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.conviction)}><i style={{ width: `${s.conviction}%` }} /></span></div>
            </div>
          );
        })}
      </div>

      {live && <Slate state={state} />}
      {live && <Caption state={state} />}
      {state.phase === 'offers' && <Offers tank={tank} />}
      {live && <Dock tank={tank} />}
      {state.phase === 'ready' && <Ready tank={tank} />}
      {state.phase === 'done' && state.summary && <Result summary={state.summary} onAgain={tank.quit} />}
    </main>
  );
}

const centre = (el: HTMLElement) => { const b = el.getBoundingClientRect(); return (b.left + b.width / 2) / innerWidth; };

function depthOf(s: TankState) {
  if (s.phase === 'ready') return 0.12;
  if (s.summary) return s.summary.deal ? 0 : 1;
  const inn = SHARK_IDS.filter((id) => !s.sharks[id].out);
  const warmth = inn.reduce((n, id) => n + s.sharks[id].conviction, 0) / (inn.length || 1);
  return Math.max(0, Math.min(1, 1 - (warmth / 100) * (0.55 + 0.09 * inn.length)));
}

function Stage({ state }: { state: TankState }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.ceil((state.msLeft - (performance.now() - state.phaseAt)) / 1000));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const words = { pitch: 'Your pitch', grill: 'Questions', offers: 'Offers', done: '', ready: '' }[state.phase];
  return <p className="stage" role="timer"><b>{words}</b>{state.phase !== 'offers' && <span className={left < 11 ? 'low' : ''}>{clock}</span>}</p>;
}

function Ready({ tank }: { tank: Tank }) {
  const voice = canListen() || !!tank.state.config?.studioVoice;
  return (
    <section className="ready">
      <h1>Say what you do, what you earn, and what you want.</h1>
      <p>You have 75 seconds. They will cut in if a number sounds wrong. You can talk over them too.</p>
      <div className="row">
        {voice && <button className="go" onClick={() => void tank.start(true)}>Pitch out loud</button>}
        <button className={voice ? 'second' : 'go'} onClick={() => void tank.start(false)}>Type my pitch</button>
      </div>
      <p className="small">{voice ? 'Headphones help: they stop the investors hearing themselves.' : 'To pitch out loud, open this page in Chrome or Edge with a microphone.'}</p>
    </section>
  );
}

function Caption({ state }: { state: TankState }) {
  const { line, founder } = state;
  if (line && (!line.over || !founder)) {
    const shown = line.cut ? line.text.slice(0, line.heard) : line.text;
    return (
      <div className={`caption by-${line.shark} ${line.kind === 'interrupt' ? 'hard' : ''}`} aria-live="polite">
        <b>{first(line.shark)}</b>
        <p><span>{shown.slice(0, line.heard)}</span><span className="soon">{shown.slice(line.heard)}</span>{line.cut && '…'}</p>
      </div>
    );
  }
  if (founder) return <div className="caption by-you"><b>You</b><p>{founder.length > 220 ? `…${founder.slice(-220)}` : founder}</p></div>;
  return <div className="caption by-you"><b>You</b><p className="soon">{state.mic ? 'Go ahead. They are listening.' : state.phase === 'pitch' ? 'Type your pitch below, or borrow one.' : 'Your turn.'}</p></div>;
}

function Slate({ state }: { state: TankState }) {
  const [tab, setTab] = useState<'notes' | 'back'>('notes');
  const [open, setOpen] = useState(() => matchMedia('(min-width: 1000px)').matches);
  const caught = state.findings.filter((f) => f.weight < 0).slice(-3).reverse();
  const last = state.latency.at(-1);
  if (!open) return <button className="slate-open" onClick={() => setOpen(true)}>Their notes{caught.length ? ` (${caught.length})` : ''}</button>;
  return (
    <aside className="slate">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'notes'} onClick={() => setTab('notes')}>Their notes</button>
        <button role="tab" aria-selected={tab === 'back'} onClick={() => setTab('back')}>Backstage</button>
        <button className="shut" aria-label="Hide notes" onClick={() => setOpen(false)}>×</button>
      </div>
      {tab === 'notes' ? (
        <>
          {!state.rows.length && <p>Nothing yet. They write down every number you say.</p>}
          <dl>{state.rows.map((r) => <div key={`${r.key}${r.value}`} className={r.flagged ? 'bad' : ''}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>
          {caught.map((f) => <p key={f.id + f.fact} className="caught">{f.fact}</p>)}
        </>
      ) : (
        <>
          <p>Who wants the microphone. The first bar past the line gets it.</p>
          <ul className="bids">
            {SHARK_IDS.filter((id) => !state.sharks[id].out).map((id) => {
              const b = state.bids.find((x) => x.shark === id);
              return <li key={id} className={`by-${id}`}><span>{first(id)}</span><i><em style={{ width: `${(b?.urgency ?? 0) * 100}%` }} /><s style={{ left: `${state.bar * 100}%` }} /></i><small>{state.line && !state.line.over && state.line.shark === id ? 'speaking' : b?.reason ?? ''}</small></li>;
            })}
          </ul>
          <dl>
            <div><dt>Last reply began after</dt><dd>{last === undefined ? 'no reply yet' : `${last.toLocaleString()} ms`}</dd></div>
            <div><dt>Head start on that reply</dt><dd>{state.headStart === undefined ? 'none yet' : `${Math.round(state.headStart)} ms`}</dd></div>
            <div><dt>Words by</dt><dd>{state.config?.model?.split('/').pop() ?? 'written lines'}</dd></div>
            <div><dt>Voices by</dt><dd>{state.config?.studioVoice ? 'Deepgram' : 'your browser'}</dd></div>
          </dl>
        </>
      )}
    </aside>
  );
}

function Dock({ tank }: { tank: Tank }) {
  const { state } = tank;
  const [text, setText] = useState(() => { const t = draft.text; draft.text = ''; return t; });
  const box = useRef<HTMLTextAreaElement>(null);
  const pitching = state.phase === 'pitch';
  const submit = () => { if (!text.trim()) return; tank.type(text, true); setText(''); if (pitching) tank.send({ t: 'finishPitch' }); box.current?.focus(); };
  return (
    <footer className="dock">
      {state.notice && <p className="notice" role="alert">{state.notice} <button onClick={tank.clearNotice}>Dismiss</button></p>}
      {pitching && !text && !state.mic && !state.founder && (
        <p className="borrow">Borrow a pitch: {SAMPLES.map((s) => <button key={s.name} onClick={() => { setText(s.text); box.current?.focus(); }}>{s.name}</button>)}</p>
      )}
      <div className="controls">
        <button className={`mic ${state.mic ? 'on' : ''}`} aria-pressed={state.mic} onClick={() => void tank.mic(!state.mic)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="2" width="7" height="12" rx="3.5" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          <span>{state.mic ? 'Listening' : 'Use my voice'}</span>
        </button>
        <label className="say">
          <span className="sr">What you want to say</span>
          <textarea ref={box} id="say" rows={1} value={text} placeholder={pitching ? 'We make… we earned… we are asking for…' : state.phase === 'offers' ? '“Margo, would you do 12%?”' : 'Answer them'}
            onChange={(e) => { setText(e.target.value); tank.type(e.target.value, false); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        </label>
        {text.trim() || !pitching ? <button className="go" disabled={!text.trim()} onClick={submit}>Say it</button> : <button className="go" disabled={!state.founder} onClick={() => tank.send({ t: 'finishPitch' })}>Finish pitch</button>}
      </div>
    </footer>
  );
}

function Offers({ tank }: { tank: Tank }) {
  const { sharks, currency, line } = tank.state;
  const [open, setOpen] = useState<SharkId>();
  const offers = SHARK_IDS.flatMap((id) => (sharks[id].offer && !sharks[id].out ? [sharks[id].offer!] : []));
  if (!offers.length || line?.kind === 'closing') return null;
  return (
    <div className="offers">
      {offers.map((o) => (
        <article key={o.shark} className={`offer by-${o.shark}`}>
          <h2>{first(o.shark)}{o.final && ' agreed'}</h2>
          <p className="sum">{money(o.amount, currency)} <span>for {o.equity}%</span></p>
          {o.terms && <p className="terms">{o.terms}</p>}
          {open === o.shark ? <Counter offer={o} currency={currency} onSend={(amount, equity) => { tank.send({ t: 'counter', shark: o.shark, amount, equity }); setOpen(undefined); }} />
            : <div className="row"><button className="go" onClick={() => tank.send({ t: 'accept', shark: o.shark })}>Take it</button><button className="second" onClick={() => setOpen(o.shark)}>Counter</button></div>}
        </article>
      ))}
      <button className="plain walk" onClick={() => tank.send({ t: 'decline' })}>Turn them all down</button>
    </div>
  );
}

function Counter({ offer, currency, onSend }: { offer: Offer; currency: string; onSend: (amount: number, equity: number) => void }) {
  const [equity, setEquity] = useState(Math.max(1, Math.round(offer.equity * 0.8)));
  return (
    <div className="counter">
      <label htmlFor={`c-${offer.shark}`}>{money(offer.amount, currency)} for <b>{equity}%</b></label>
      <input id={`c-${offer.shark}`} type="range" min={1} max={Math.max(2, Math.round(offer.equity))} value={equity} onChange={(e) => setEquity(+e.target.value)} />
      <button className="go" onClick={() => onSend(offer.amount, equity)}>Send counter</button>
    </div>
  );
}

export function Result({ summary: s, onAgain, shared }: { summary: Summary; onAgain: () => void; shared?: boolean }) {
  const [copied, setCopied] = useState(false);
  const bad = s.findings.filter((f) => f.weight <= -0.6);
  const good = s.findings.filter((f) => f.weight >= 0.45);
  const link = s.id ? new URL(href(`r/${s.id}`), location.href).href : undefined;
  const title = s.deal ? `${SHARKS[s.deal.shark].name} is in.` : s.offers.length ? 'You swam away from the money.' : 'Nobody bit.';
  return (
    <section className="result">
      <div className="paper">
        <h1>{title}</h1>
        {s.deal && <p className="sum">{money(s.deal.amount, s.currency)} <span>for {s.deal.equity}%</span></p>}
        {s.deal?.terms && <p className="terms">{s.deal.terms}</p>}
        <div className="cast">{SHARK_IDS.map((id) => <figure key={id} className={s.outs.includes(id) ? 'gone' : ''}><Creature id={id} mood={s.outs.includes(id) ? 5 : s.deal?.shark === id ? 100 : 60} /><figcaption>{first(id)}<br />{s.deal?.shark === id ? 'your partner' : s.outs.includes(id) ? 'out' : s.offers.some((o) => o.shark === id) ? 'made an offer' : 'stayed in'}</figcaption></figure>)}</div>
        <div className="cols">
          <div><h2>What sank you</h2>{bad.length || s.dodged ? <ul>{bad.map((f) => <li key={f.id}>{f.fact}</li>)}{s.dodged > 0 && <li>You left {s.dodged === 1 ? 'one question' : `${s.dodged} questions`} without a real answer.</li>}</ul> : <p>Nothing. Every number held up.</p>}</div>
          <div><h2>What kept you afloat</h2>{good.length ? <ul>{good.map((f) => <li key={f.id}>{f.fact}</li>)}</ul> : <p>No strong number came up. Lead with revenue or margin next time.</p>}</div>
        </div>
        <p className="tally">They cut you off {times(s.interruptions)}. You talked over them {times(s.bargeIns)}.{s.latencyMs ? ` A typical reply began ${(s.latencyMs / 1000).toFixed(1)} seconds after you stopped.` : ''}</p>
        <div className="row">
          <button className="go" onClick={onAgain}>{shared ? 'Try your own pitch' : 'Pitch again'}</button>
          {link && !shared && <button className="second" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => prompt('Copy this link', link))}>{copied ? 'Link copied' : 'Copy link to this result'}</button>}
          {!shared && <Link to="log" className="plain">All your pitches</Link>}
        </div>
        {s.transcript.length > 0 && <details><summary>Read the whole conversation</summary><ol>{s.transcript.map((t, i) => <li key={i}><b>{t.who === 'founder' ? 'You' : first(t.who)}</b> {t.text}{t.cut && ' (cut off)'}</li>)}</ol></details>}
      </div>
    </section>
  );
}
const times = (n: number) => (n === 0 ? 'zero times' : n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
