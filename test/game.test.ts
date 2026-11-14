import { describe, expect, it } from 'vitest';
import {
  applyAction,
  captureBlock,
  claimMode,
  createGame,
  objectiveMet,
  publicPoints,
  setupTargets,
  skipTurn,
  toView,
  victoryPoints,
} from '../src/shared/game';
import { neighborKeys } from '../src/shared/hex';
import { MAP_LIST, landTarget } from '../src/shared/maps';
import { Rng } from '../src/shared/rng';
import { act, playOut, players } from './bots';

describe('maps', () => {
  for (const map of MAP_LIST) {
    for (let n = 2; n <= 8; n++) {
      it(`${map.id} for ${n} players has enough land`, () => {
        for (let seed = 1; seed <= 5; seed++) {
          const tiles = map.generate(n, new Rng(seed * 97 + n));
          const land = Object.values(tiles).filter((t) => t.terrain !== 'lake');
          expect(land.length).toBeGreaterThanOrEqual(landTarget(n) - 4);
          expect(land.some((t) => t.coastal)).toBe(true);
          for (const t of land) expect(t.owner).toBeNull();
        }
      });
    }
  }
});

describe('rules', () => {
  it('setup is a snake draft and ends in the main phase', () => {
    const rng = new Rng(3);
    let s = createGame({ players: players(3), mapId: 'continent', target: 12, seed: 3 });
    const order: number[] = [];
    while (s.phase.kind === 'setup') {
      order.push(s.current);
      s = act(s, s.current, { t: 'place', key: rng.pick(setupTargets(s, s.current)) });
    }
    expect(order).toEqual([0, 1, 2, 2, 1, 0]);
    expect(s.phase.kind).toBe('main');
    expect(s.round).toBe(1);
    for (let i = 0; i < 3; i++) expect(victoryPoints(s, i)).toBeGreaterThanOrEqual(3);
  });

  it('capitals are not placed next to other players', () => {
    const rng = new Rng(9);
    let s = createGame({ players: players(8), mapId: 'continent', target: 12, seed: 9 });
    for (let i = 0; i < 8; i++) s = act(s, s.current, { t: 'place', key: rng.pick(setupTargets(s, s.current)) });
    for (const [k, t] of Object.entries(s.tiles)) {
      if (t.building !== 'capital') continue;
      for (const n of neighborKeys(k)) expect(s.tiles[n]?.owner ?? null).toBeNull();
    }
  });

  it('rejects out-of-turn and unaffordable actions', () => {
    let s = createGame({ players: players(2), mapId: 'continent', target: 12, seed: 5 });
    const k = setupTargets(s, 0)[0];
    expect(applyAction(s, 1, { t: 'place', key: k }).ok).toBe(false);
    s = act(s, 0, { t: 'place', key: k });
    const r = applyAction(s, 1, { t: 'offer', give: { wood: 1, grain: 0, stone: 0, crystal: 0 }, get: { wood: 0, grain: 1, stone: 0, crystal: 0 } });
    expect(r.ok).toBe(false);
  });

  it('trades move resources between players', () => {
    const rng = new Rng(11);
    let s = createGame({ players: players(2), mapId: 'continent', target: 12, seed: 11 });
    while (s.phase.kind === 'setup') s = act(s, s.current, { t: 'place', key: rng.pick(setupTargets(s, s.current)) });
    s.players[0].hand = { wood: 2, grain: 0, stone: 0, crystal: 0 };
    s.players[1].hand = { wood: 0, grain: 0, stone: 3, crystal: 0 };
    s.current = 0;
    s = act(s, 0, { t: 'offer', give: { wood: 2, grain: 0, stone: 0, crystal: 0 }, get: { wood: 0, grain: 0, stone: 1, crystal: 0 } });
    s = act(s, 1, { t: 'respond', accept: true });
    s = act(s, 0, { t: 'confirmTrade', with: 1 });
    expect(s.players[0].hand).toEqual({ wood: 0, grain: 0, stone: 1, crystal: 0 });
    expect(s.players[1].hand).toEqual({ wood: 2, grain: 0, stone: 2, crystal: 0 });
  });

  it('views hide other hands', () => {
    const s = createGame({ players: players(3), mapId: 'continent', target: 12, seed: 1 });
    s.players[1].hand.wood = 4;
    const v = toView(s, 0);
    expect(v.players[0].hand).not.toBeNull();
    expect(v.players[1].hand).toBeNull();
    expect(v.players[1].handCount).toBe(4);
    expect(v).not.toHaveProperty('rng');
    expect(v).not.toHaveProperty('contractDeck');
  });

  it('skipTurn advances setup and main phases', () => {
    let s = createGame({ players: players(2), mapId: 'archipelago', target: 12, seed: 2 });
    for (let i = 0; i < 4; i++) s = skipTurn(s);
    expect(s.phase.kind).toBe('main');
    const cur = s.current;
    s = skipTurn(s);
    expect(s.current).not.toBe(cur);
  });
});

describe('full games with bots', () => {
  for (const map of MAP_LIST) {
    for (const n of [2, 4, 8]) {
      it(`${map.id}, ${n} players finishes`, () => {
        const { s, turns } = playOut(n, map.id, 1000 + n);
        expect(s.phase.kind).toBe('ended');
        // eslint-disable-next-line no-console
        console.log(`${map.id} n=${n}: ${Math.ceil(turns / n)} rounds`);
      });
    }
  }
});

describe('finds, objectives, title, taxes', () => {
  const ready = (n = 3, seed = 21) => {
    const rng = new Rng(seed);
    let s = createGame({ players: players(n), mapId: 'continent', target: 30, seed });
    while (s.phase.kind === 'setup') s = act(s, s.current, { t: 'place', key: rng.pick(setupTargets(s, s.current)) });
    return s;
  };
  const free = (s: ReturnType<typeof ready>) => Object.keys(s.tiles).filter((k) => s.tiles[k].owner === null && s.tiles[k].terrain !== 'lake');

  it('deals a secret objective to every player', () => {
    const s = ready(4);
    expect(s.players.every((p) => p.objective)).toBe(true);
    expect(new Set(s.players.map((p) => p.objective)).size).toBe(4);
    const v = toView(s, 0);
    expect(v.players[0].objective).toBe(s.players[0].objective);
    expect(v.players[1].objective).toBeNull();
    expect(v.players[1].finds).toBeNull();
  });

  it('secret objective adds points and can win at the start of a turn', () => {
    let s = ready(2);
    s.players[1].objective = 'merchant';
    s.players[1].stats.trades = 4;
    s.target = victoryPoints(s, 1); // objective already counted
    expect(objectiveMet(s, 1)).toBe(true);
    expect(publicPoints(s, 1) + 3).toBe(victoryPoints(s, 1));
    s.current = 0;
    s = act(s, 0, { t: 'endTurn' });
    expect(s.phase).toEqual({ kind: 'ended', winner: 1 });
  });

  it('taxes halve big hands', () => {
    let s = ready(2);
    s.players.forEach((p) => (p.hand = { wood: 7, grain: 5, stone: 1, crystal: 0 }));
    s.eventDeck = ['taxes'];
    s.current = s.players.length - 1;
    s = act(s, s.current, { t: 'endTurn' });
    expect(s.event).toBe('taxes');
    expect(s.players[1].hand).toEqual({ wood: 4, grain: 3, stone: 1, crystal: 0 });
  });

  it('landlord title goes to the first with 6 hexes and moves only on a strict lead', () => {
    const s = ready(2);
    const give = (seat: number, n: number) => {
      for (const k of free(s).slice(0, n)) {
        s.tiles[k].owner = seat;
        s.tiles[k].building = 'outpost';
      }
    };
    s.current = 0;
    give(0, 4); // 6 hexes
    s.players[0].hand.wood = 4;
    let r = act(s, 0, { t: 'bank', give: 'wood', get: 'grain' });
    expect(r.landlord).toBe(0);
    give(1, 4); // tie at 6: holder keeps
    r.tiles = s.tiles;
    r.players[0].hand.wood = 4;
    r = act(r, 0, { t: 'bank', give: 'wood', get: 'grain' });
    expect(r.landlord).toBe(0);
    expect(publicPoints(r, 0)).toBe(publicPoints({ ...r, landlord: null }, 0) + 2);
  });

  it('shield blocks capture until the owner’s next turn', () => {
    let s = ready(2);
    const target = Object.keys(s.tiles).find((k) => s.tiles[k].owner === 1 && s.tiles[k].building === 'outpost')!;
    // surround it with seat 0 land
    for (const n of neighborKeys(target)) if (s.tiles[n] && s.tiles[n].owner === null) s.tiles[n].owner = 0;
    s.current = 1;
    s.players[1].finds = ['shield'];
    s = act(s, 1, { t: 'playFind', card: 'shield', key: target });
    s = act(s, 1, { t: 'endTurn' }); // seat 0's turn
    s.players[0].hand = { wood: 0, grain: 5, stone: 5, crystal: 5 };
    expect(captureBlock(s, 0, target)).toMatch(/щит/);
    s = act(s, 0, { t: 'endTurn' }); // seat 1
    s = act(s, 1, { t: 'endTurn' }); // seat 0 again: shield expired
    expect(captureBlock(s, 0, target)).toBeNull();
  });

  it('charm refunds income lost to a bad event', () => {
    let s = ready(2);
    s.eventDeck = ['drought'];
    for (const t of Object.values(s.tiles)) if (t.owner === 0) t.terrain = 'fields';
    s.current = 1;
    s = act(s, 1, { t: 'endTurn' });
    expect(s.event).toBe('drought');
    const before = s.players[0].hand.grain;
    s.players[0].finds = ['charm'];
    s = act(s, 0, { t: 'playFind', card: 'charm' });
    expect(s.players[0].hand.grain).toBeGreaterThan(before);
    expect(applyAction(s, 0, { t: 'playFind', card: 'charm' }).ok).toBe(false);
  });

  it('caravan, change and guide work; finds can be bought', () => {
    let s = ready(2);
    s.current = 0;
    s.players[0].hand = { wood: 1, grain: 1, stone: 0, crystal: 1 };
    s = act(s, 0, { t: 'buyFind' });
    expect(s.players[0].finds).toHaveLength(1);
    s.players[0].finds = ['caravan', 'change', 'guide'];
    s = act(s, 0, { t: 'playFind', card: 'caravan', res: ['crystal', 'crystal'] });
    expect(s.players[0].hand.crystal).toBe(2);
    const open = s.contractsOpen.map((c) => c.id);
    s = act(s, 0, { t: 'playFind', card: 'change' });
    expect(s.contractsOpen.map((c) => c.id)).not.toEqual(open);
    const k = Object.keys(s.tiles).find((x) => claimMode(s, 0, x))!;
    const handBefore = { ...s.players[0].hand };
    s = act(s, 0, { t: 'playFind', card: 'guide', key: k });
    expect(s.tiles[k].owner).toBe(0);
    expect(s.players[0].hand).toEqual(handBefore);
    expect(s.players[0].finds).toEqual([]);
    expect(applyAction(s, 0, { t: 'playFind', card: 'guide', key: k }).ok).toBe(false);
  });
});
