import '@fontsource/dela-gothic-one/latin-400.css';
import '@fontsource/dela-gothic-one/latin-ext-400.css';
import '@fontsource-variable/familjen-grotesk/wght.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Summary } from '../engine/types';
import './creatures.css';
import './style.css';
import { Landing } from './Landing';
import { Result, TankRoom } from './TankRoom';
import { Water } from './Water';

const useHash = () => {
  const [h, set] = useState(location.hash);
  useEffect(() => { const f = () => set(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return h;
};

function App() {
  const hash = useHash();
  const inTank = hash === '#pitch';
  useEffect(() => { if (inTank) scrollTo(0, 0); }, [inTank]);
  if (inTank) return <TankRoom onLeave={() => { location.hash = ''; }} />;
  if (hash.startsWith('#r-')) return <Shared id={hash.slice(3)} />;
  return <Landing onStart={() => { location.hash = 'pitch'; }} />;
}

function Shared({ id }: { id: string }) {
  const [s, set] = useState<Summary | null>();
  useEffect(() => { fetch(new URL(`api/pitches/${id}`, document.baseURI)).then((r) => (r.ok ? r.json() : null)).then(set, () => set(null)); }, [id]);
  const go = () => { location.hash = 'pitch'; };
  return (
    <main className="tank phase-done"><Water depth={s?.deal ? 0 : 0.8} />
      {s ? <Result summary={s} shared onAgain={go} /> : <section className="ready"><h1>{s === null ? 'This result is gone.' : 'Finding that pitch.'}</h1>{s === null && <><p>Links stop working after a while. You can still make your own.</p><button className="go" onClick={go}>Start pitching</button></>}</section>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
