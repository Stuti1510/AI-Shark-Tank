import { REPO } from '../Shell';
import { FloorDemo } from '../Floor';
import { useState } from 'react';

const STEPS = [
  { at: 0, len: 220, name: 'You pause', what: 'The recogniser goes quiet. Nobody knows yet whether you are finished.' },
  { at: 220, len: 430, name: 'A draft starts', what: 'The likeliest investor begins writing. If you carry on talking, the draft is thrown away and you never know it existed.' },
  { at: 650, len: 60, name: 'You are finished', what: 'An unfinished sentence, like one ending in “and”, earns almost a second more before this point.' },
  { at: 710, len: 200, name: 'First words become sound', what: 'Only the first short clause is turned into speech. The rest is made while it plays.' },
  { at: 910, len: 290, name: 'You hear them', what: 'About nine tenths of a second after you stopped, measured with stand-in services. Your network decides the rest.' },
];

export function How() {
  return (
    <section className="turns">
      <h1>Six voices, one microphone.</h1>
      <p className="lead">This is the real engine running with a pretend founder. Each investor bids for the microphone, and the first bid past the white mark gets it. Cut one off and watch what happens.</p>
      <FloorDemo />
      <Second />
      <div className="facts">
        <div><h3>They cut in without waiting</h3><p>An interruption opens with words written in advance, such as “Stop.”, so it lands instantly while the model writes the rest.</p></div>
        <div><h3>They only remember what you heard</h3><p>Talk over someone and their line is trimmed to the last word that reached your speakers. Nobody refers to a sentence you never let them say.</p></div>
        <div><h3>The language model never does the maths</h3><p>Every figure you say is parsed and checked by ordinary code. The model only gets to be rude about the result.</p></div>
      </div>
      <a className="second" href={REPO} target="_blank" rel="noreferrer">Read the code on GitHub</a>
    </section>
  );
}

/** The gap between your last word and their first, stage by stage. */
function Second() {
  const [on, setOn] = useState(1);
  return (
    <div className="second-long">
      <h2>What happens in the second after you stop.</h2>
      <div className="track">{STEPS.map((s, i) => <button key={s.name} style={{ flexGrow: Math.max(s.len, 130) }} aria-pressed={i === on} onClick={() => setOn(i)} onPointerEnter={() => setOn(i)}><b>{s.name}</b><span>{s.at} ms</span></button>)}</div>
      <p aria-live="polite">{STEPS[on]!.what}</p>
    </div>
  );
}
