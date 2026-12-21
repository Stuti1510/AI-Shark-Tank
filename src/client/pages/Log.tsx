import { useEffect, useState } from 'react';
import { money } from '../../engine/numbers';
import { SHARKS, SHARK_IDS } from '../../engine/sharks';
import type { Summary } from '../../engine/types';
import { Creature } from '../Creature';
import { clearLog, readLog } from '../log';
import { api, go, Link } from '../router';
import { Result } from '../TankRoom';
import { Cage, Water } from '../Water';

/** Your own past pitches, newest first. */
export function Log() {
  const [log, setLog] = useState(readLog);
  const [open, setOpen] = useState<Summary>();
  const [sure, setSure] = useState(false);
  if (open) return <section className="log"><button className="plain" onClick={() => { setOpen(undefined); scrollTo(0, 0); }}>Back to your pitches</button><Result summary={open} onAgain={() => go('pitch')} /></section>;
  const deals = log.filter((e) => e.summary.deal).length;
  return (
    <section className="log">
      <h1>Your pitches.</h1>
      {!log.length ? (
        <div className="empty"><Cage /><p className="lead">Nothing down here yet. Finish a pitch and it will be kept in this browser, so you can see what sank you and do better.</p><Link to="pitch" className="go">Start pitching</Link></div>
      ) : (
        <>
          <p className="lead">{log.length === 1 ? 'One pitch' : `${log.length} pitches`}, {deals === 0 ? 'no deals yet' : deals === 1 ? 'one deal' : `${deals} deals`}. They are kept in this browser only.</p>
          <ol className="entries">{log.map((e) => {
            const s = e.summary;
            const worst = s.findings.filter((f) => f.weight < 0).sort((a, b) => a.weight - b.weight)[0];
            return (
              <li key={e.at}><button onClick={() => { setOpen(s); scrollTo(0, 0); }}>
                <Creature id={s.deal?.shark ?? s.outs[0] ?? SHARK_IDS[0]!} mood={s.deal ? 95 : 8} />
                <span><b>{s.deal ? `${money(s.deal.amount, s.currency)} for ${s.deal.equity}% from ${SHARKS[s.deal.shark].name}` : s.offers.length ? 'Offers made, none taken' : 'Nobody bit'}</b>
                  <small>{new Date(e.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small>
                  {worst && <span>{worst.fact}</span>}</span>
              </button></li>
            );
          })}</ol>
          <div className="row"><Link to="pitch" className="go">Pitch again</Link>{sure ? <button className="second" onClick={() => { clearLog(); setLog([]); }}>Yes, delete all of them</button> : <button className="plain" onClick={() => setSure(true)}>Delete all</button>}</div>
        </>
      )}
    </section>
  );
}

/** A result someone shared by link. */
export function Shared({ id }: { id: string }) {
  const [s, set] = useState<Summary | null>();
  useEffect(() => { fetch(api(`api/pitches/${id}`)).then((r) => (r.ok ? r.json() : null)).then(set, () => set(null)); }, [id]);
  return (
    <main className="tank phase-done"><Water depth={s?.deal ? 0 : 0.8} />
      <header className="tank-top"><Link to="" className="wordmark">AI Shark Tank</Link></header>
      {s ? <Result summary={s} shared onAgain={() => go('pitch')} /> : <section className="ready"><h1>{s === null ? 'This result is gone.' : 'Finding that pitch.'}</h1>{s === null && <><p>Links stop working after a while. You can still make your own.</p><Link to="pitch" className="go">Start pitching</Link></>}</section>}
    </main>
  );
}
