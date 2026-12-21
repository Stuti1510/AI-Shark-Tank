import '@fontsource/dela-gothic-one/latin-400.css';
import '@fontsource/dela-gothic-one/latin-ext-400.css';
import '@fontsource-variable/familjen-grotesk/wght.css';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { SHARKS } from '../engine/sharks';
import './creatures.css';
import './style.css';
import { Check } from './pages/Check';
import { Home } from './pages/Home';
import { How } from './pages/How';
import { Investor, Investors } from './pages/Investors';
import { Log, Shared } from './pages/Log';
import { go, Link, useRoute, type Route } from './router';
import { Shell } from './Shell';
import { TankRoom } from './TankRoom';

const title = (r: Route) => ({
  home: 'AI Shark Tank: pitch five AI investors out loud', investors: 'The investors', investor: r.page === 'investor' ? SHARKS[r.id].name : '', check: 'Check your numbers',
  how: 'How it works', log: 'Your pitches', pitch: 'In the tank', result: 'A pitch result', lost: 'Page not found',
})[r.page] + (r.page === 'home' ? '' : ' | AI Shark Tank');

function App() {
  const { route, wave } = useRoute();
  useEffect(() => { document.title = title(route); }, [route]);
  return <>{page(route)}{wave && <div className={`wipe ${wave}`} aria-hidden="true" />}</>;
}

function page(r: Route) {
  if (r.page === 'pitch') return <TankRoom onLeave={() => go('')} />;
  if (r.page === 'result') return <Shared id={r.id} />;
  return (
    <Shell route={r}>
      {r.page === 'home' && <Home />}
      {r.page === 'investors' && <Investors />}
      {r.page === 'investor' && <Investor key={r.id} id={r.id} />}
      {r.page === 'check' && <Check />}
      {r.page === 'how' && <How />}
      {r.page === 'log' && <Log />}
      {r.page === 'lost' && <section className="log"><h1>Nothing swims here.</h1><p className="lead">There is no page at this address.</p><Link to="" className="go">Back to the surface</Link></section>}
    </Shell>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
