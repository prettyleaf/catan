import { useEffect, useState } from 'react';
import { isRoomCode } from '../shared/protocol';
import { Home } from './components/Home';
import { RoomScreen } from './components/RoomScreen';

// Hash routing (#/r/ABCDE) works on GitHub Pages without any server-side rewrites.
function parseHash(): string | null {
  const m = location.hash.match(/^#\/r\/([A-Za-z]+)/);
  const code = m?.[1].toUpperCase() ?? null;
  return code && isRoomCode(code) ? code : null;
}

/** Room codes created in this tab (so the first hello may create the room). */
const created = new Set<string>();

export function App() {
  const [code, setCode] = useState<string | null>(parseHash);

  useEffect(() => {
    const onHash = () => setCode(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const open = (c: string, isNew: boolean) => {
    if (isNew) created.add(c);
    location.hash = `#/r/${c}`;
  };

  if (!code) return <Home onOpen={open} />;
  return <RoomScreen key={code} code={code} create={created.has(code)} onLeave={() => (location.hash = '#/')} />;
}
