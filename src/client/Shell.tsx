import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { DEPTH, Link, type Route } from './router';
import { Cage } from './Water';

export const REPO = 'https://github.com/Stuti1510/AI-Shark-Tank';
const PAGES = [['investors', 'Investors'], ['check', 'Check your numbers'], ['how', 'How it works'], ['log', 'Your pitches']] as const;

/** Everything the pages share: the menu, the cage that marks how deep you are, and the footer. */
export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const depth = DEPTH[route.page];
  const [at, setAt] = useState(depth);
  useEffect(() => { setOpen(false); setAt(depth); }, [route, depth]);
  const on = route.page === 'investor' ? 'investors' : route.page;
  return (
    <div className={`site at-${route.page}`}>
      <div className={`descent ${depth > 0.6 ? 'low' : ''}`} style={{ '--at': at } as CSSProperties} aria-hidden="true"><i /><Cage /></div>
      <header className="menu">
        <Link to="" className="wordmark">AI Shark Tank</Link>
        <button className="menu-open" aria-expanded={open} aria-controls="pages" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
        <nav id="pages" className={open ? 'open' : ''} aria-label="Pages">{PAGES.map(([to, name]) => <Link key={to} to={to} current={on === to}>{name}</Link>)}</nav>
        <Link to="pitch" className="go">Start pitching</Link>
      </header>
      <main>{children}</main>
      <footer className="foot"><span>Built by Stuti</span>{PAGES.map(([to, name]) => <Link key={to} to={to}>{name}</Link>)}<a href={REPO} target="_blank" rel="noreferrer">Code on GitHub</a><span>Five invented investors, no real money. A student project, not connected with the TV show.</span></footer>
    </div>
  );
}
