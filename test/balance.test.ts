// Balance check with greedy bots. Run: BALANCE=1 npx vitest run test/balance.test.ts --silent=false
// Prints average game length (rounds), when the map fills up, and where the winner's points came from.
import { it } from 'vitest';
import { DEFAULT_TARGET } from '../src/shared/content';
import { playOut } from './bots';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

it.skipIf(!env.BALANCE)('balance', () => {
  const maps = ['continent', 'archipelago', 'caldera', 'twins', 'ridge', 'lakeland'];
  for (const n of [2, 4, 6, 8]) {
    let sum = 0, max = 0, min = 1e9, hexes = 0, contractVp = 0;
    const N = 30;
    for (let seed = 0; seed < N; seed++) {
      const { turns, s } = playOut(n, maps[seed % maps.length], seed * 31 + n, DEFAULT_TARGET);
      const rounds = Math.ceil(turns / n);
      sum += rounds;
      max = Math.max(max, rounds);
      min = Math.min(min, rounds);
      const w = s.phase.kind === 'ended' ? s.phase.winner : 0;
      contractVp += s.players[w].contracts.reduce((a, c) => a + c.vp, 0);
      hexes += Object.values(s.tiles).filter((t) => t.owner === w).length;
    }
    console.log(
      `players=${n}: ${(sum / N).toFixed(1)} rounds [${min}-${max}], winner owns ${(hexes / N).toFixed(1)} hexes, ${(contractVp / N).toFixed(1)} VP from contracts`,
    );
  }
}, 120000);
