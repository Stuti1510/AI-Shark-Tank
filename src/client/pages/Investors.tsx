import { useState } from 'react';
import { scriptedLine } from '../../engine/script';
import { SHARKS, SHARK_IDS } from '../../engine/sharks';
import type { IntentKind, SharkId, Topic } from '../../engine/types';
import { Creature } from '../Creature';
import { Link } from '../router';
import { useVoice } from '../useVoice';

const first = (id: SharkId) => SHARKS[id].name.split(' ')[0]!;
const line = (id: SharkId, kind: IntentKind, topic: Topic = SHARKS[id].agenda[0]!, n = 0) =>
  scriptedLine({ shark: id, intent: { kind, topic }, phase: 'grill', transcript: Array.from({ length: n }, () => ({ who: 'founder' as const, text: '', at: 0 })), rows: [], conviction: 50, currency: '$' });

export function Investors() {
  const [id, setId] = useState<SharkId>('margo');
  const [pokes, setPokes] = useState(0);
  const { say, talking } = useVoice();
  const s = SHARKS[id];
  const choose = (n: SharkId) => { setId(n); setPokes(0); };
  const poke = () => { const n = pokes + 1; setPokes(n); if (n === 3) say(id, line(id, 'nudge')); if (n >= 6) { say(id, line(id, 'out')); setPokes(6); } };
  return (
    <section className={`cast-stage by-${id}`} >
      <div className="portrait">
        <button key={id} className={`pokeable ${pokes >= 6 ? 'off' : ''}`} onClick={poke} aria-label={`Poke ${s.name}`}><Creature id={id} mood={70 - pokes * 13} talking={talking === id} eager={pokes / 6} /></button>
        {pokes >= 6 && <button className="second back" onClick={() => setPokes(0)}>Coax {first(id)} back</button>}
      </div>
      <div className="bio">
        <h1>{s.name}</h1>
        <p className="lead">{s.blurb}</p>
        <dl><div><dt>Loves</dt><dd>{s.loves}</dd></div><div><dt>Leaves over</dt><dd>{s.leaves}</dd></div></dl>
        <div className="row"><button className="go" onClick={() => say(id, line(id, 'question'))}>Hear {first(id)}</button><Link to={`investors/${id}`} className="second">How to win {id === 'baz' || id === 'silas' ? 'him' : 'her'} over</Link><span className="hint">{pokes === 0 ? 'Or poke. Everyone does.' : pokes < 3 ? 'They felt that.' : pokes < 6 ? 'You should stop.' : 'Well, that is that.'}</span></div>
      </div>
      <div className="picker" role="group" aria-label="Choose an investor">
        {SHARK_IDS.map((n) => <button key={n} aria-pressed={n === id} onClick={() => choose(n)}><Creature id={n} mood={60} /><span>{first(n)}</span></button>)}
      </div>
    </section>
  );
}

const TIPS: Record<SharkId, { win: string[]; deal: string; clash: string }> = {
  margo: { win: ['Say your price and your cost in the same breath.', 'Know what one customer costs you to win.', 'Interrupt her once. She respects it.'], deal: 'A plain offer, close to what your numbers justify. No strings.', clash: 'Baz. She thinks he is applause with a wallet.' },
  baz: { win: ['Open with a story, not a spreadsheet.', 'Give him one line he can shout.', 'Never talk over him.'], deal: 'More money than you asked for, for much more of the company, and his face on the packaging.', clash: 'Margo and Octavia, who keep asking who packs the boxes.' },
  octavia: { win: ['Describe one order from click to doorstep.', 'Say exactly what the money is for.', 'Name the people who do the work.'], deal: 'A fair price plus her time. She joins a call every Monday.', clash: 'Baz, whenever he forgets that parcels are physical.' },
  silas: { win: ['Have a real reason for your valuation.', 'Know what stops a copycat.', 'Read the terms before you say yes.'], deal: 'A tiny slice of equity that looks wonderful, and 8% of every sale until he is paid back three times.', clash: 'Ingrid, who warns founders about him to his face.' },
  ingrid: { win: ['Tell her why it has to be you.', 'Admit what you do not know.', 'Talk about a customer who would miss you.'], deal: 'Half now and half at your next milestone, for close to the share you offered.', clash: 'Silas. She has seen his contracts.' },
};

/** One investor's own page. */
export function Investor({ id }: { id: SharkId }) {
  const { say, talking } = useVoice();
  const s = SHARKS[id];
  const t = TIPS[id];
  const i = SHARK_IDS.indexOf(id);
  const next = SHARK_IDS[(i + 1) % SHARK_IDS.length]!;
  const asks = s.agenda.map((topic) => line(id, 'question', topic));
  return (
    <section className={`profile by-${id}`}>
      <div className="profile-top">
        <div><Link to="investors" className="backlink">All investors</Link><h1>{s.name}</h1><p className="lead">{s.blurb}</p>
          <div className="row"><button className="go" onClick={() => say(id, line(id, 'followup'))}>Hear {first(id)} lose patience</button></div></div>
        <Creature id={id} mood={64} talking={talking === id} />
      </div>
      <div className="profile-body">
        <div><h2>What {first(id)} will ask</h2><ul className="asks">{asks.map((q) => <li key={q}><button onClick={() => say(id, q)}>{q}</button></li>)}</ul><p className="hint">Press a question to hear it.</p></div>
        <div><h2>How to win {id === 'baz' || id === 'silas' ? 'him' : 'her'} over</h2><ul>{t.win.map((w) => <li key={w}>{w}</li>)}</ul>
          <h2>The kind of deal</h2><p>{t.deal}</p><h2>Fights with</h2><p>{t.clash}</p></div>
      </div>
      <div className="profile-next"><Link to="pitch" className="go">Pitch to all five</Link><Link to={`investors/${next}`} className="next"><Creature id={next} mood={60} /><span>Next: {SHARKS[next].name}</span></Link></div>
    </section>
  );
}
