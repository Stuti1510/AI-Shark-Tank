import { useState } from 'react';
import { Ledger } from '../../engine/ledger';
import { scriptedLine } from '../../engine/script';
import { SHARKS, SHARK_IDS } from '../../engine/sharks';
import type { Finding, SharkId } from '../../engine/types';
import { Creature } from '../Creature';
import { Link } from '../router';
import { useVoice } from '../useVoice';
import { Cage } from '../Water';

const first = (id: SharkId) => SHARKS[id].name.split(' ')[0]!;

export function Home() {
  return (
    <>
      <Hero />
      <section className="door who">
        <div><h2>Know who you are up against.</h2><p>Each one loves something different and leaves over something different.</p><Link to="investors" className="second">Meet the investors</Link></div>
        <div className="faces">{SHARK_IDS.map((id) => <Link key={id} to={`investors/${id}`} label={SHARKS[id].name}><Creature id={id} mood={62} /><span>{first(id)}</span></Link>)}</div>
      </section>
      <section className="door sums">
        <div><h2>Check your pitch before they do.</h2><p>Paste what you plan to say. See the valuation it implies, and any number that does not add up.</p><Link to="check" className="second">Check my numbers</Link></div>
        <blockquote className="by-margo"><Creature id="margo" mood={18} /><p>Selling at $20 and making it for $12 is a 40% margin, not 70%.</p></blockquote>
      </section>
      <section className="door cage-door">
        <Cage /><div><h2>The cage is open.</h2><Link to="pitch" className="go big">Start pitching</Link></div>
      </section>
    </>
  );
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

function Hero() {
  const [text, setText] = useState('');
  const [reply, setReply] = useState<{ id: SharkId; line: string }>();
  const { say, talking } = useVoice();
  const go = (t: string) => { if (!t.trim()) return; const r = react(t); setReply(r); say(r.id, r.line); };
  return (
    <section className="hero">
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
