import { COSTS } from '../src/shared/content';
import { applyAction, bankRate, canAfford, captureBlock, claimMode, createGame, outpostCost, setupTargets } from '../src/shared/game';
import { Rng } from '../src/shared/rng';
import { RESOURCES, type Action, type GameState, type Resource } from '../src/shared/types';

export const players = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, color: '#fff' }));

export function act(s: GameState, seat: number, a: Action): GameState {
  const r = applyAction(s, seat, a);
  if (!r.ok) throw new Error(`${a.t}: ${r.error}`);
  return r.state;
}

/** A greedy bot good enough to drive games to completion. */
function botTurn(s: GameState, rng: Rng): GameState {
  const seat = s.current;
  for (let guard = 0; guard < 40 && s.phase.kind === 'main'; guard++) {
    const hand = s.players[seat].hand;
    const keys = Object.keys(s.tiles);
    const land = keys.filter((k) => claimMode(s, seat, k) === 'land');
    const sea = keys.filter((k) => claimMode(s, seat, k) === 'sea');
    const cap = keys.filter((k) => captureBlock(s, seat, k) === null);
    const fort = keys.filter((k) => s.tiles[k].owner === seat && s.tiles[k].building === 'outpost' && s.tiles[k].yield > 0);
    const contract = s.contractsOpen.find((c) => canAfford(hand, c.cost));
    const finds = s.players[seat].finds;
    const scarce = [...RESOURCES].sort((a, b) => hand[a] - hand[b]);
    const outposts = keys.filter((k) => s.tiles[k].owner === seat && s.tiles[k].building === 'outpost');
    if (finds.includes('caravan')) s = act(s, seat, { t: 'playFind', card: 'caravan', res: [scarce[0], scarce[1]] });
    else if (finds.includes('guide') && (land.length || sea.length)) s = act(s, seat, { t: 'playFind', card: 'guide', key: rng.pick(land.length ? land : sea) });
    else if (finds.includes('charm') && s.immune !== seat && s.missedIncome && RESOURCES.some((r) => s.missedIncome![r] > 0)) s = act(s, seat, { t: 'playFind', card: 'charm' });
    else if (finds.includes('shield') && outposts.length) s = act(s, seat, { t: 'playFind', card: 'shield', key: rng.pick(outposts) });
    else if (finds.includes('change') && !contract) s = act(s, seat, { t: 'playFind', card: 'change' });
    else if (land.length && canAfford(hand, outpostCost(s, seat))) s = act(s, seat, { t: 'claim', key: rng.pick(land) });
    else if (!land.length && sea.length && canAfford(hand, outpostCost(s, seat, 'sea'))) s = act(s, seat, { t: 'claim', key: rng.pick(sea) });
    else if (contract && !s.contractDoneThisTurn) s = act(s, seat, { t: 'contract', id: contract.id });
    else if (fort.length && canAfford(hand, COSTS.fort)) s = act(s, seat, { t: 'fortify', key: rng.pick(fort) });
    else if (cap.length && canAfford(hand, COSTS.capture)) s = act(s, seat, { t: 'capture', key: rng.pick(cap) });
    else if (!land.length && canAfford(hand, COSTS.find) && s.findDeck.length + s.findDiscard.length > 0 && rng.next() < 0.5) s = act(s, seat, { t: 'buyFind' });
    else {
      // bank surplus into whatever we have least of
      const give = RESOURCES.find((r) => hand[r] >= bankRate(s, seat, r) + 1);
      if (!give) break;
      const get = [...RESOURCES].sort((a, b) => hand[a] - hand[b])[0] as Resource;
      if (get === give) break;
      s = act(s, seat, { t: 'bank', give, get });
    }
  }
  if (s.phase.kind === 'main') s = act(s, seat, { t: 'endTurn' });
  return s;
}

export function playOut(n: number, mapId: string, seed: number, target = 12) {
  const rng = new Rng(seed);
  let s = createGame({ players: players(n), mapId, target, seed });
  while (s.phase.kind === 'setup') s = act(s, s.current, { t: 'place', key: rng.pick(setupTargets(s, s.current)) });
  let turns = 0;
  let fullAt = 0;
  while (s.phase.kind === 'main' && turns < 3000) {
    s = botTurn(s, rng);
    turns++;
    if (!fullAt && Object.values(s.tiles).every((t) => t.terrain === 'lake' || t.owner !== null)) fullAt = Math.ceil(turns / n);
  }
  return { s, turns, fullAt };
}

