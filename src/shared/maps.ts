import { hexagon, key, neighborKeys, parseKey, distance, type Hex } from './hex';
import { RULES } from './content';
import { Rng } from './rng';
import type { Terrain, Tile } from './types';

export interface MapDef {
  id: string;
  name: string;
  description: string;
  generate(players: number, rng: Rng): Record<string, Tile>;
}

type Weights = Partial<Record<Terrain, number>>;

const DEFAULT_WEIGHTS: Weights = { forest: 27, fields: 27, rocks: 23, mine: 11, ruins: 7 };

/** Number of land hexes for a given player count. */
export function landTarget(players: number): number {
  const n = Math.max(2, Math.min(8, players));
  return 9 * n + 3;
}

// ---------------------------------------------------------------- helpers

function growBlob(
  start: Hex,
  size: number,
  rng: Rng,
  blocked: (k: string) => boolean,
  compact = 2.2,
): string[] {
  const startKey = key(start.q, start.r);
  if (blocked(startKey)) return [];
  const result = [startKey];
  const inSet = new Set(result);
  while (result.length < size) {
    const cands = new Map<string, number>();
    for (const k of result) {
      for (const n of neighborKeys(k)) {
        if (!inSet.has(n) && !blocked(n)) cands.set(n, (cands.get(n) ?? 0) + 1);
      }
    }
    if (cands.size === 0) break;
    const entries = [...cands.entries()].map(([k, c]) => [k, Math.pow(c, compact)] as const);
    const total = entries.reduce((s, [, w]) => s + w, 0);
    let roll = rng.next() * total;
    let chosen = entries[entries.length - 1][0];
    for (const [k, w] of entries) {
      roll -= w;
      if (roll <= 0) {
        chosen = k;
        break;
      }
    }
    result.push(chosen);
    inSet.add(chosen);
  }
  return result;
}

function terrainBag(n: number, weights: Weights, rng: Rng): Terrain[] {
  const entries = Object.entries(weights) as [Terrain, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  const bag: Terrain[] = [];
  for (const [t, w] of entries) {
    const c = Math.floor((w / total) * n);
    for (let i = 0; i < c; i++) bag.push(t);
  }
  const filler: Terrain[] = ['forest', 'fields', 'rocks'];
  let i = rng.int(3);
  while (bag.length < n) bag.push(filler[i++ % 3]);
  return rng.shuffle(bag);
}

function rollYield(terrain: Terrain, rng: Rng, richChance = RULES.richChance): number {
  if (terrain === 'ruins' || terrain === 'lake') return 0;
  if (terrain === 'mine') return rng.next() < richChance / 3 ? 2 : 1;
  return rng.next() < richChance ? 2 : 1;
}

function makeTile(k: string, terrain: Terrain, y: number): Tile {
  const { q, r } = parseKey(k);
  return { q, r, terrain, yield: y, owner: null, building: null, coastal: false };
}

function assign(keys: string[], rng: Rng, weights: Weights = DEFAULT_WEIGHTS): Record<string, Tile> {
  const bag = terrainBag(keys.length, weights, rng);
  const tiles: Record<string, Tile> = {};
  keys.forEach((k, i) => (tiles[k] = makeTile(k, bag[i], rollYield(bag[i], rng))));
  return tiles;
}

/** Turn some fully-surrounded land hexes into single-hex lakes. */
function addLakes(tiles: Record<string, Tile>, count: number, rng: Rng) {
  const interior = rng.shuffle(
    Object.keys(tiles).filter((k) => neighborKeys(k).every((n) => tiles[n] && tiles[n].terrain !== 'lake')),
  );
  let placed = 0;
  for (const k of interior) {
    if (placed >= count) break;
    if (neighborKeys(k).some((n) => !tiles[n] || tiles[n].terrain === 'lake')) continue;
    tiles[k] = makeTile(k, 'lake', 0);
    placed++;
  }
}

export function finalize(tiles: Record<string, Tile>): Record<string, Tile> {
  for (const [k, t] of Object.entries(tiles)) {
    t.coastal =
      t.terrain !== 'lake' && neighborKeys(k).some((n) => !tiles[n] || tiles[n].terrain === 'lake');
  }
  return tiles;
}

// ---------------------------------------------------------------- maps

const continent: MapDef = {
  id: 'continent',
  name: 'Континент',
  description: 'Один большой материк с парой озёр. Классическая борьба за землю.',
  generate(players, rng) {
    const lakes = Math.floor(players / 3);
    const keys = growBlob({ q: 0, r: 0 }, landTarget(players) + lakes, rng, () => false, 2.6);
    const tiles = assign(keys, rng);
    addLakes(tiles, lakes, rng);
    return finalize(tiles);
  },
};

const lakeland: MapDef = {
  id: 'lakeland',
  name: 'Озёрный край',
  description: 'Земля изрезана озёрами: почти всё — побережье, морские экспедиции решают.',
  generate(players, rng) {
    const lakes = Math.round(landTarget(players) * 0.18);
    const keys = growBlob({ q: 0, r: 0 }, landTarget(players) + lakes, rng, () => false, 1.6);
    const tiles = assign(keys, rng);
    addLakes(tiles, lakes, rng);
    return finalize(tiles);
  },
};

const archipelago: MapDef = {
  id: 'archipelago',
  name: 'Архипелаг',
  description: 'Россыпь островов. Без кораблей далеко не уйдёшь.',
  generate(players, rng) {
    const total = landTarget(players);
    const islands = Math.max(3, Math.min(9, players + 1));
    const size = Math.ceil(total / islands);
    const spacing = 2 * Math.ceil(Math.sqrt(size / 3)) + 2;
    const lattice = hexagon(3)
      .map((h) => ({ q: h.q * spacing, r: h.r * spacing }))
      .sort((a, b) => distance(a, { q: 0, r: 0 }) - distance(b, { q: 0, r: 0 }) || rng.next() - 0.5)
      .slice(0, islands);
    const owner = new Map<string, number>();
    const all: string[] = [];
    lattice.forEach((c, idx) => {
      const jitter = { q: c.q + rng.int(3) - 1, r: c.r + rng.int(3) - 1 };
      const blob = growBlob(
        jitter,
        size,
        rng,
        // keep at least one water hex between islands
        (k) => owner.has(k) || neighborKeys(k).some((n) => owner.has(n) && owner.get(n) !== idx),
        1.8,
      );
      blob.forEach((k) => owner.set(k, idx));
      all.push(...blob);
    });
    return finalize(assign(all, rng));
  },
};

const caldera: MapDef = {
  id: 'caldera',
  name: 'Кальдера',
  description: 'Кольцо земли вокруг лагуны. В центре — остров, богатый кристаллами.',
  generate(players, rng) {
    const total = landTarget(players);
    const innerRadius = players <= 3 ? 0 : 1;
    const inner = hexagon(innerRadius).map((h) => key(h.q, h.r));
    let need = total - inner.length;
    const ring: string[] = [];
    let d = innerRadius + 2;
    while (need > 0) {
      const layer = hexagon(d)
        .filter((h) => distance(h, { q: 0, r: 0 }) === d)
        .map((h) => key(h.q, h.r));
      if (layer.length <= need) {
        ring.push(...layer);
        need -= layer.length;
      } else {
        // outermost ring is only partially filled: keep it contiguous-ish
        const start = rng.int(layer.length);
        const keep = new Set<number>();
        // choose `need` hexes in a few arcs
        let i = start;
        while (keep.size < need) {
          keep.add(i % layer.length);
          i += rng.next() < 0.8 ? 1 : 3;
        }
        keep.forEach((idx) => ring.push(layer[idx]));
        need = 0;
      }
      d++;
    }
    const tiles = assign(ring, rng);
    // Rich crystal heart
    const heart = rng.shuffle([...inner]);
    heart.forEach((k, i) => {
      const terrain: Terrain = i === 0 && inner.length > 1 ? 'ruins' : 'mine';
      tiles[k] = makeTile(k, terrain, terrain === 'mine' ? 2 : 0);
    });
    return finalize(tiles);
  },
};

const twins: MapDef = {
  id: 'twins',
  name: 'Перешеек',
  description: 'Два материка, связанных узкой полосой земли. Контроль перешейка — ключ.',
  generate(players, rng) {
    const total = landTarget(players);
    const bridgeHalf = 1;
    const blobSize = Math.ceil((total - (2 * bridgeHalf + 1)) / 2);
    const rad = Math.ceil(Math.sqrt(blobSize / 3));
    const cx = rad + bridgeHalf + 2;
    const x = (k: string) => {
      const h = parseKey(k);
      return h.q + h.r / 2;
    };
    const left = growBlob({ q: -cx, r: 0 }, blobSize, rng, (k) => x(k) > -bridgeHalf - 1, 2.4);
    const right = growBlob({ q: cx, r: 0 }, blobSize, rng, (k) => x(k) < bridgeHalf + 1, 2.4);
    // The isthmus runs centre to centre, so it always touches both continents.
    const bridge: string[] = [];
    for (let q = -cx; q <= cx; q++) bridge.push(key(q, 0));
    const keys = [...new Set([...left, ...bridge, ...right])];
    return finalize(assign(keys, rng));
  },
};

const ridge: MapDef = {
  id: 'ridge',
  name: 'Хребет',
  description: 'Горы делят землю пополам: на севере леса, на юге поля. Торговля неизбежна.',
  generate(players, rng) {
    const total = landTarget(players);
    const rows = players <= 4 ? 5 : 7;
    const width = Math.ceil(total / rows) + 1;
    const keys: string[] = [];
    const mid = Math.floor(rows / 2);
    for (let r = 0; r < rows; r++) {
      const offset = -Math.floor(r / 2);
      for (let i = 0; i < width; i++) keys.push(key(i + offset, r - mid));
    }
    // jag the coastline: drop random edge hexes until the target is met
    const set = new Set(keys);
    let guard = 0;
    while (set.size > total && guard++ < 500) {
      const edge = [...set].filter((k) => neighborKeys(k).some((n) => !set.has(n)));
      const k = rng.pick(edge);
      if (parseKey(k).r === 0) continue; // keep the ridge continuous
      set.delete(k);
    }
    const tiles: Record<string, Tile> = {};
    const zones: Record<string, string[]> = { north: [], ridge: [], south: [] };
    for (const k of set) {
      const { r } = parseKey(k);
      zones[r < 0 ? 'north' : r > 0 ? 'south' : 'ridge'].push(k);
    }
    const zoneWeights: Record<string, Weights> = {
      north: { forest: 60, fields: 12, rocks: 10, ruins: 8, mine: 4 },
      ridge: { rocks: 50, mine: 40, ruins: 10 },
      south: { fields: 60, forest: 12, rocks: 10, ruins: 8, mine: 4 },
    };
    for (const [zone, ks] of Object.entries(zones)) Object.assign(tiles, assign(ks, rng, zoneWeights[zone]));
    return finalize(tiles);
  },
};

const random: MapDef = {
  id: 'random',
  name: 'Случайная',
  description: 'Одна из карт, выбранная случайно при старте.',
  generate(players, rng) {
    return rng.pick(MAP_LIST.filter((m) => m.id !== 'random')).generate(players, rng);
  },
};

export const MAP_LIST: MapDef[] = [continent, archipelago, caldera, twins, ridge, lakeland, random];
export const MAPS: Record<string, MapDef> = Object.fromEntries(MAP_LIST.map((m) => [m.id, m]));
