import { useEffect, useRef, useState } from 'react';
import type { SharkId } from '../engine/types';
import { BrowserMouth } from './voice/mouth';

/** Plays one line in an investor's voice, and says who is talking. */
export function useVoice() {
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
