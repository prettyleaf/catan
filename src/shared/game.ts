// Rules engine. Pure: (state, seat, action) -> new state | error.
// Runs authoritatively on the server; the client imports the query helpers
// (claimMode, captureBlock, ...) to highlight legal moves.

import {
  BANK_RATE,
  BUILDING_NAMES,
  CAPTURE_ADJACENT,
  CONTRACTS,
  COSTS,
  EVENTS,
  EVENT_DECK,
  FINDS,
  FIND_DECK,
  LANDLORD_MIN,
  OBJECTIVES,
  RULES,
  SPECIALIST_HEXES,
  SPECIALIST_RATE,
  TAX_LIMIT,
  TERRAIN_INFO,
  VP,
} from './content';
import { neighborKeys } from './hex';
import { MAPS, MAP_LIST } from './maps';
import { Rng } from './rng';
import {
  RESOURCES,
  emptyRes,
  type Action,
  type Contract,
  type EventId,
  type FindId,
  type GameState,
  type ObjectiveId,
  type GameView,
  type ResMap,
  type Resource,
  type Tile,
} from './types';

export class RuleError extends Error {}
const fail = (msg: string): never => {
  throw new RuleError(msg);
};

// ------------------------------------------------------------ structural views
// Helpers accept anything shaped like a game so they work on GameState and GameView.

interface BoardLike {
  tiles: Record<string, Tile>;
  event: EventId | null;
  immune?: number | null;
  turn?: number;
}
interface ScoreLike {
  tiles: Record<string, Tile>;
  landlord: number | null;
  players: {
    contracts: Contract[];
    relics: number;
    objective: ObjectiveId | null;
    stats: { captures: number; trades: number };
  }[];
}

// ------------------------------------------------------------ resources

export function canAfford(hand: ResMap, cost: Partial<ResMap>): boolean {
  return RESOURCES.every((r) => hand[r] >= (cost[r] ?? 0));
}

function pay(hand: ResMap, cost: Partial<ResMap>) {
  if (!canAfford(hand, cost)) fail('Не хватает ресурсов');
  for (const r of RESOURCES) hand[r] -= cost[r] ?? 0;
}

function add(hand: ResMap, gain: Partial<ResMap>) {
  for (const r of RESOURCES) hand[r] += gain[r] ?? 0;
}

export const resTotal = (m: Partial<ResMap>) => RESOURCES.reduce((s, r) => s + (m[r] ?? 0), 0);

/** Encodes resources as [wood:2] tokens that the client renders as icons. */
export function resText(m: Partial<ResMap>): string {
  const parts = RESOURCES.filter((r) => (m[r] ?? 0) > 0).map((r) => `[${r}:${m[r]}]`);
  return parts.length ? parts.join(' ') : 'ничего';
}

const P = (seat: number) => `[p:${seat}]`;

// ------------------------------------------------------------ queries

export function tileIncome(tile: Tile, event: EventId | null): number {
  const res = TERRAIN_INFO[tile.terrain].produces;
  if (!res || tile.owner === null) return 0;
  let y = tile.yield;
  if (tile.building === 'fort') y *= RULES.fortMultiplier;
  if (tile.building === 'capital') y *= RULES.capitalMultiplier;
  const t = tile.terrain;
  if ((event === 'harvest' && t === 'fields') || (event === 'lumber' && t === 'forest')) y += 1;
  if ((event === 'quarry' && t === 'rocks') || (event === 'vein' && t === 'mine')) y += 1;
  if ((event === 'drought' && t === 'fields') || (event === 'collapse' && t === 'mine')) y = 0;
  if (event === 'storm' && tile.coastal) y = 0;
  return y;
}

/** The round event as it applies to `seat` ("Оберег" switches bad events off). */
export function eventFor(g: BoardLike, seat: number): EventId | null {
  if (g.event && g.immune === seat && EVENTS[g.event].tone === 'bad') return null;
  return g.event;
}

export function production(g: BoardLike, seat: number, event: EventId | null = eventFor(g, seat)): ResMap {
  const out = emptyRes();
  for (const t of Object.values(g.tiles)) {
    if (t.owner !== seat) continue;
    const res = TERRAIN_INFO[t.terrain].produces;
    if (res) out[res] += tileIncome(t, event);
  }
  return out;
}

export function objectiveProgress(g: ScoreLike, seat: number, id: ObjectiveId): number {
  const mine = Object.values(g.tiles).filter((t) => t.owner === seat);
  const p = g.players[seat];
  const terrain = (x: Tile['terrain']) => mine.filter((t) => t.terrain === x).length;
  switch (id) {
    case 'farmer':
      return terrain('fields');
    case 'forester':
      return terrain('forest');
    case 'mason':
      return terrain('rocks');
    case 'miner':
      return terrain('mine');
    case 'sailor':
      return mine.filter((t) => t.coastal).length;
    case 'builder':
      return mine.filter((t) => t.building === 'fort').length;
    case 'contractor':
      return p.contracts.length;
    case 'conqueror':
      return p.stats.captures;
    case 'merchant':
      return p.stats.trades;
    case 'collector':
      return new Set(mine.map((t) => TERRAIN_INFO[t.terrain].produces).filter(Boolean)).size;
  }
}

export function objectiveMet(g: ScoreLike, seat: number): boolean {
  const id = g.players[seat].objective;
  return !!id && objectiveProgress(g, seat, id) >= OBJECTIVES[id].target;
}

/** Points everybody can see. */
export function publicPoints(g: ScoreLike, seat: number): number {
  let vp = 0;
  for (const t of Object.values(g.tiles)) {
    if (t.owner !== seat || !t.building) continue;
    vp += VP[t.building];
  }
  const p = g.players[seat];
  vp += p.relics * VP.relic;
  vp += p.contracts.reduce((s, c) => s + c.vp, 0);
  if (g.landlord === seat) vp += VP.landlord;
  return vp;
}

/** Points from the secret objective (0 when it is unknown to the viewer). */
export function secretPoints(g: ScoreLike, seat: number): number {
  return objectiveMet(g, seat) ? VP.objective : 0;
}

export function victoryPoints(g: ScoreLike, seat: number): number {
  return publicPoints(g, seat) + secretPoints(g, seat);
}

export function hexCount(g: BoardLike, seat: number): number {
  return Object.values(g.tiles).filter((t) => t.owner === seat).length;
}

export function bankRate(g: BoardLike, seat: number, give: Resource): number {
  if (g.event === 'fair') return SPECIALIST_RATE;
  const owned = Object.values(g.tiles).filter(
    (t) => t.owner === seat && TERRAIN_INFO[t.terrain].produces === give,
  ).length;
  return owned >= SPECIALIST_HEXES ? SPECIALIST_RATE : BANK_RATE;
}

const ESCALATION_ORDER: Resource[] = ['grain', 'wood', 'stone'];

/** Outpost price grows with the size of your territory. */
export function outpostCost(g: BoardLike, seat: number, mode: 'land' | 'sea' = 'land'): ResMap {
  const cost = { ...emptyRes(), ...(mode === 'sea' ? COSTS.expedition : COSTS.outpost) };
  if (RULES.escalateEvery > 0) {
    const owned = Object.values(g.tiles).filter((t) => t.owner === seat).length;
    const extra = Math.max(0, Math.floor((owned - 2) / RULES.escalateEvery));
    for (let i = 0; i < extra; i++) cost[ESCALATION_ORDER[i % ESCALATION_ORDER.length]] += 1;
  }
  return cost;
}

function ownsCoast(g: BoardLike, seat: number): boolean {
  return Object.values(g.tiles).some((t) => t.owner === seat && t.coastal);
}

/** How (if at all) `seat` may claim the hex: by land or by sea expedition. */
export function claimMode(g: BoardLike, seat: number, k: string): 'land' | 'sea' | null {
  const t = g.tiles[k];
  if (!t || t.terrain === 'lake' || t.owner !== null) return null;
  if (neighborKeys(k).some((n) => g.tiles[n]?.owner === seat)) return 'land';
  if (t.coastal && eventFor(g, seat) !== 'storm' && ownsCoast(g, seat)) return 'sea';
  return null;
}

export function isShielded(g: BoardLike, t: Tile): boolean {
  return t.shield !== undefined && (g.turn ?? 0) < t.shield;
}

/** null when the capture is legal, otherwise the reason it is not. */
export function captureBlock(g: BoardLike, seat: number, k: string): string | null {
  const t = g.tiles[k];
  if (!t || t.owner === null || t.owner === seat) return 'Это не вражеская земля';
  if (t.building !== 'outpost') return 'Захватить можно только заставу';
  if (isShielded(g, t)) return 'Застава под щитом до следующего хода владельца';
  if (eventFor(g, seat) === 'truce') return 'Перемирие: захваты запрещены';
  const around = neighborKeys(k).filter((n) => g.tiles[n]?.owner === seat).length;
  if (around < CAPTURE_ADJACENT) return `Нужно ${CAPTURE_ADJACENT} ваших гекса рядом (сейчас ${around})`;
  return null;
}

export function setupTargets(g: GameState | GameView, seat: number): string[] {
  if (g.phase.kind !== 'setup') return [];
  const isCapital = g.phase.step < g.players.length;
  const free = Object.entries(g.tiles).filter(([, t]) => t.owner === null && t.terrain !== 'lake');
  if (isCapital) {
    const ideal = free
      .filter(([, t]) => t.terrain !== 'ruins')
      .filter(([k]) => neighborKeys(k).every((n) => g.tiles[n]?.owner == null));
    if (ideal.length) return ideal.map(([k]) => k);
    return free.map(([k]) => k);
  }
  const near = (pred: (t: Tile) => boolean) =>
    free.filter(([k]) => neighborKeys(k).some((n) => g.tiles[n] && pred(g.tiles[n]))).map(([k]) => k);
  const byCapital = near((t) => t.owner === seat && t.building === 'capital');
  if (byCapital.length) return byCapital;
  const byOwn = near((t) => t.owner === seat);
  return byOwn.length ? byOwn : free.map(([k]) => k);
}

export function isSetupCapital(g: GameState | GameView): boolean {
  return g.phase.kind === 'setup' && g.phase.step < g.players.length;
}

// ------------------------------------------------------------ lifecycle

export interface NewPlayer {
  id: string;
  name: string;
  color: string;
}

export function createGame(opts: { players: NewPlayer[]; mapId: string; target: number; seed: number }): GameState {
  const rng = new Rng(opts.seed);
  let map = MAPS[opts.mapId] ?? MAPS.continent;
  if (map.id === 'random') map = rng.pick(MAP_LIST.filter((m) => m.id !== 'random'));
  const players = rng.shuffle([...opts.players]).map((p) => ({
    ...p,
    hand: emptyRes(),
    contracts: [],
    relics: 0,
    finds: [] as FindId[],
    objective: null as ObjectiveId | null,
    stats: { captures: 0, trades: 0 },
  }));
  const n = players.length;
  const order = players.map((_, i) => i);
  const tiles = map.generate(n, rng);
  const objectives = rng.shuffle(feasibleObjectives(tiles));
  players.forEach((p, i) => (p.objective = objectives[i % objectives.length]));
  const s: GameState = {
    mapId: map.id,
    tiles,
    players,
    current: 0,
    round: 0,
    phase: { kind: 'setup', step: 0 },
    setupOrder: [...order, ...[...order].reverse()],
    event: null,
    // The first round is always calm so nobody's opening is wiped out by a storm or drought.
    eventDeck: [...rng.shuffle([...EVENT_DECK]), 'calm'],
    contractDeck: [],
    contractSerial: 0,
    contractsOpen: [],
    contractDoneThisTurn: false,
    findDeck: rng.shuffle([...FIND_DECK]),
    findDiscard: [],
    landlord: null,
    turn: 0,
    immune: null,
    lastIncome: null,
    missedIncome: null,
    trade: null,
    target: opts.target,
    rng: 0,
    log: [],
  };
  refillContracts(s, rng);
  s.rng = rng.state;
  log(s, null, `Карта «${map.name}», цель — ${opts.target} очков. Расставьте столицы.`);
  return s;
}

/** Objectives that the generated map makes achievable. */
function feasibleObjectives(tiles: Record<string, Tile>): ObjectiveId[] {
  const count = (t: Tile['terrain']) => Object.values(tiles).filter((x) => x.terrain === t).length;
  return (Object.keys(OBJECTIVES) as ObjectiveId[]).filter((id) => {
    const need = OBJECTIVES[id].target;
    switch (id) {
      case 'farmer':
        return count('fields') >= need + 2;
      case 'forester':
        return count('forest') >= need + 2;
      case 'mason':
        return count('rocks') >= need + 2;
      case 'miner':
        return count('mine') >= need + 2;
      default:
        return true;
    }
  });
}

function updateLandlord(s: GameState) {
  const counts = s.players.map((_, i) => hexCount(s, i));
  const before = s.landlord;
  if (s.landlord !== null && counts[s.landlord] < LANDLORD_MIN) s.landlord = null;
  const best = Math.max(...counts);
  const leaders = counts.flatMap((c, i) => (c === best ? [i] : []));
  // The holder keeps the title on a tie; a challenger needs strictly more hexes.
  const holderKeeps = s.landlord !== null && counts[s.landlord] >= best;
  if (!holderKeeps && best >= LANDLORD_MIN && leaders.length === 1) s.landlord = leaders[0];
  if (s.landlord !== before) {
    if (s.landlord !== null) log(s, s.landlord, `${P(s.landlord)} получает титул «Владыка земель» (+${VP.landlord})`);
    else if (before !== null) log(s, before, `${P(before)} теряет титул «Владыка земель»`);
  }
}

function log(s: GameState, seat: number | null, text: string) {
  s.log.push({ seat, text });
  if (s.log.length > 120) s.log.splice(0, s.log.length - 120);
}

function refillContracts(s: GameState, rng: Rng) {
  const slots = s.players.length <= 4 ? 3 : 4;
  while (s.contractsOpen.length < slots) {
    if (s.contractDeck.length === 0) {
      s.contractDeck = rng.shuffle(CONTRACTS.map((c) => ({ ...c, id: `c${++s.contractSerial}` })));
    }
    s.contractsOpen.push(s.contractDeck.pop()!);
  }
}

function startTurn(s: GameState, rng: Rng) {
  s.trade = null;
  s.contractDoneThisTurn = false;
  s.immune = null;
  s.turn += 1;
  if (s.current === 0) {
    s.round += 1;
    if (s.eventDeck.length === 0) s.eventDeck = rng.shuffle([...EVENT_DECK]);
    s.event = s.eventDeck.pop()!;
    const ev = EVENTS[s.event];
    log(s, null, `Раунд ${s.round}. Событие: «${ev.name}» — ${ev.text}`);
    if (s.event === 'mice') {
      for (const p of s.players) p.hand.grain -= Math.floor(p.hand.grain / 2);
    }
    if (s.event === 'taxes') {
      s.players.forEach((p, i) => {
        if (resTotal(p.hand) <= TAX_LIMIT) return;
        const lost = emptyRes();
        for (const r of RESOURCES) lost[r] = Math.floor(p.hand[r] / 2);
        pay(p.hand, lost);
        log(s, i, `${P(i)} платит налог: ${resText(lost)}`);
      });
    }
  }
  const income = production(s, s.current);
  const calm = production(s, s.current, null);
  add(s.players[s.current].hand, income);
  s.lastIncome = income;
  s.missedIncome = emptyRes();
  for (const r of RESOURCES) s.missedIncome[r] = Math.max(0, calm[r] - income[r]);
  log(s, s.current, `${P(s.current)} ходит и получает ${resText(income)}`);
  // Secret objectives or titles may have been completed off-turn.
  checkWin(s);
}

function nextTurn(s: GameState, rng: Rng) {
  s.current = (s.current + 1) % s.players.length;
  startTurn(s, rng);
}

function checkWin(s: GameState) {
  if (s.phase.kind !== 'main') return;
  const vp = victoryPoints(s, s.current);
  if (vp >= s.target) {
    s.phase = { kind: 'ended', winner: s.current };
    s.trade = null;
    log(s, s.current, `${P(s.current)} набирает ${vp} очков и побеждает!`);
  }
}

function claimTile(s: GameState, seat: number, k: string) {
  const t = s.tiles[k];
  t.owner = seat;
  t.building = 'outpost';
  if (t.terrain === 'ruins') {
    s.players[seat].relics += 1;
    log(s, seat, `${P(seat)} находит в руинах реликвию (+${VP.relic} очко)`);
  }
}

function placeSetup(s: GameState, seat: number, k: string) {
  if (s.phase.kind !== 'setup') return fail('Расстановка уже закончилась');
  if (!setupTargets(s, seat).includes(k)) fail('Сюда поставить нельзя');
  const capital = isSetupCapital(s);
  claimTile(s, seat, k);
  s.tiles[k].building = capital ? 'capital' : 'outpost';
  log(s, seat, `${P(seat)} ставит ${capital ? 'столицу' : 'заставу'}: ${TERRAIN_INFO[s.tiles[k].terrain].name}`);
}

function advanceSetup(s: GameState, rng: Rng) {
  if (s.phase.kind !== 'setup') return;
  const step = s.phase.step + 1;
  if (step >= s.setupOrder.length) {
    s.phase = { kind: 'main' };
    s.current = 0;
    startTurn(s, rng);
  } else {
    s.phase = { kind: 'setup', step };
    s.current = s.setupOrder[step];
  }
}

function sanitizeRes(m: unknown): ResMap {
  const out = emptyRes();
  if (!m || typeof m !== 'object') return out;
  for (const r of RESOURCES) {
    const v = (m as Record<string, unknown>)[r];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 99) out[r] = v;
    else if (v !== undefined && v !== 0) fail('Некорректное количество ресурсов');
  }
  return out;
}

// ------------------------------------------------------------ actions

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: string };

export function applyAction(prev: GameState, seat: number, action: Action): ApplyResult {
  const s = structuredClone(prev);
  const rng = new Rng(s.rng);
  try {
    handle(s, seat, action, rng);
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    throw e;
  }
  s.rng = rng.state;
  return { ok: true, state: s };
}

/** Host-triggered skip of the current player's turn (e.g. they went offline). */
export function skipTurn(prev: GameState): GameState {
  const s = structuredClone(prev);
  const rng = new Rng(s.rng);
  if (s.phase.kind === 'setup') {
    const k = rng.pick(setupTargets(s, s.current));
    placeSetup(s, s.current, k);
    log(s, s.current, `${P(s.current)}: ход пропущен, место выбрано случайно`);
    advanceSetup(s, rng);
  } else if (s.phase.kind === 'main') {
    log(s, s.current, `${P(s.current)}: ход пропущен`);
    nextTurn(s, rng);
  }
  s.rng = rng.state;
  return s;
}

function handle(s: GameState, seat: number, a: Action, rng: Rng) {
  const me = s.players[seat];
  if (!me) fail('Вы не участвуете в этой игре');
  if (s.phase.kind === 'ended') fail('Игра окончена');

  const myTurn = () => {
    if (s.current !== seat) fail('Сейчас не ваш ход');
  };
  const mainPhase = () => {
    if (s.phase.kind !== 'main') fail('Сначала закончите расстановку');
  };
  const tileAt = (k: string) => s.tiles[k] ?? fail('Нет такого гекса');

  switch (a.t) {
    case 'place': {
      myTurn();
      placeSetup(s, seat, a.key);
      advanceSetup(s, rng);
      return;
    }
    case 'claim': {
      myTurn();
      mainPhase();
      const t = tileAt(a.key);
      const mode = claimMode(s, seat, a.key);
      if (!mode) fail(t.owner !== null ? 'Гекс уже занят' : 'Гекс должен граничить с вашей землёй или быть побережьем');
      pay(me.hand, outpostCost(s, seat, mode!));
      claimTile(s, seat, a.key);
      log(
        s,
        seat,
        `${P(seat)} ${mode === 'sea' ? 'высаживается морем и ставит заставу' : 'ставит заставу'}: ${TERRAIN_INFO[t.terrain].name}`,
      );
      break;
    }
    case 'fortify': {
      myTurn();
      mainPhase();
      const t = tileAt(a.key);
      if (t.owner !== seat || t.building !== 'outpost') fail('Укрепить можно только свою заставу');
      pay(me.hand, COSTS.fort);
      t.building = 'fort';
      log(s, seat, `${P(seat)} возводит крепость: ${TERRAIN_INFO[t.terrain].name}`);
      break;
    }
    case 'capture': {
      myTurn();
      mainPhase();
      const t = tileAt(a.key);
      const block = captureBlock(s, seat, a.key);
      if (block) fail(block);
      const victim = t.owner!;
      pay(me.hand, COSTS.capture);
      t.owner = seat;
      me.stats.captures += 1;
      log(s, seat, `${P(seat)} захватывает заставу ${P(victim)}: ${TERRAIN_INFO[t.terrain].name}`);
      break;
    }
    case 'contract': {
      myTurn();
      mainPhase();
      if (s.contractDoneThisTurn) fail('Только один заказ за ход');
      const idx = s.contractsOpen.findIndex((c) => c.id === a.id);
      if (idx < 0) fail('Этого заказа уже нет');
      const c = s.contractsOpen[idx];
      pay(me.hand, c.cost);
      me.contracts.push(c);
      s.contractsOpen.splice(idx, 1);
      s.contractDoneThisTurn = true;
      refillContracts(s, rng);
      log(s, seat, `${P(seat)} выполняет заказ «${c.name}» (+${c.vp})`);
      break;
    }
    case 'bank': {
      myTurn();
      mainPhase();
      if (!RESOURCES.includes(a.give) || !RESOURCES.includes(a.get) || a.give === a.get) fail('Некорректный обмен');
      const rate = bankRate(s, seat, a.give);
      pay(me.hand, { [a.give]: rate });
      me.hand[a.get] += 1;
      log(s, seat, `${P(seat)} меняет с банком ${resText({ [a.give]: rate })} → ${resText({ [a.get]: 1 })}`);
      break;
    }
    case 'offer': {
      myTurn();
      mainPhase();
      const give = sanitizeRes(a.give);
      const get = sanitizeRes(a.get);
      if (resTotal(give) === 0 || resTotal(get) === 0) fail('Нужно что-то отдать и что-то попросить');
      if (RESOURCES.some((r) => give[r] > 0 && get[r] > 0)) fail('Нельзя отдавать и просить один и тот же ресурс');
      if (!canAfford(me.hand, give)) fail('У вас нет столько ресурсов');
      s.trade = { from: seat, give, get, responses: {} };
      log(s, seat, `${P(seat)} предлагает ${resText(give)} за ${resText(get)}`);
      return;
    }
    case 'respond': {
      mainPhase();
      const tr = s.trade ?? fail('Нет активного предложения');
      if (tr.from === seat) fail('Это ваше предложение');
      if (a.accept && !canAfford(me.hand, tr.get)) fail('У вас нет нужных ресурсов');
      tr.responses[seat] = a.accept ? 'accept' : 'decline';
      return;
    }
    case 'confirmTrade': {
      myTurn();
      mainPhase();
      const tr = s.trade ?? fail('Нет активного предложения');
      if (tr.responses[a.with] !== 'accept') fail('Этот игрок не принял предложение');
      const other = s.players[a.with];
      if (!canAfford(me.hand, tr.give)) fail('У вас уже нет этих ресурсов');
      if (!canAfford(other.hand, tr.get)) fail('У партнёра уже нет нужных ресурсов');
      pay(me.hand, tr.give);
      add(other.hand, tr.give);
      pay(other.hand, tr.get);
      add(me.hand, tr.get);
      me.stats.trades += 1;
      other.stats.trades += 1;
      s.trade = null;
      log(s, seat, `${P(seat)} и ${P(a.with)} обменялись: ${resText(tr.give)} ⇄ ${resText(tr.get)}`);
      break;
    }
    case 'cancelTrade': {
      myTurn();
      s.trade = null;
      return;
    }
    case 'buyFind': {
      myTurn();
      mainPhase();
      if (s.findDeck.length === 0) s.findDeck = rng.shuffle(s.findDiscard.splice(0));
      if (s.findDeck.length === 0) fail('Находки закончились');
      pay(me.hand, COSTS.find);
      me.finds.push(s.findDeck.pop()!);
      log(s, seat, `${P(seat)} покупает находку`);
      break;
    }
    case 'playFind': {
      myTurn();
      mainPhase();
      const idx = me.finds.indexOf(a.card);
      if (idx < 0) fail('У вас нет такой находки');
      playFind(s, seat, a, rng);
      me.finds.splice(idx, 1);
      s.findDiscard.push(a.card);
      break;
    }
    case 'endTurn': {
      myTurn();
      mainPhase();
      nextTurn(s, rng);
      return;
    }
    default:
      fail('Неизвестное действие');
  }
  updateLandlord(s);
  checkWin(s);
}

function playFind(s: GameState, seat: number, a: Extract<Action, { t: 'playFind' }>, rng: Rng) {
  const me = s.players[seat];
  const name = FINDS[a.card].name;
  switch (a.card) {
    case 'guide': {
      const k = a.key ?? fail('Выберите гекс');
      if (!claimMode(s, seat, k)) fail('Этот гекс недоступен');
      claimTile(s, seat, k);
      log(s, seat, `${P(seat)} играет «${name}» и бесплатно занимает: ${TERRAIN_INFO[s.tiles[k].terrain].name}`);
      return;
    }
    case 'shield': {
      const t = s.tiles[a.key ?? ''] ?? fail('Выберите гекс');
      if (t.owner !== seat || t.building !== 'outpost') fail('Щит ставится на свою заставу');
      t.shield = s.turn + s.players.length;
      log(s, seat, `${P(seat)} прикрывает заставу щитом: ${TERRAIN_INFO[t.terrain].name}`);
      return;
    }
    case 'caravan': {
      const res = a.res ?? [];
      if (res.length !== 2 || !res.every((r) => RESOURCES.includes(r))) fail('Выберите 2 ресурса');
      const gain = emptyRes();
      for (const r of res) gain[r] += 1;
      add(me.hand, gain);
      log(s, seat, `${P(seat)} играет «${name}» и получает ${resText(gain)}`);
      return;
    }
    case 'charm': {
      if (s.immune === seat) fail('Оберег уже действует');
      s.immune = seat;
      const refund = s.missedIncome ?? emptyRes();
      add(me.hand, refund);
      s.missedIncome = emptyRes();
      log(s, seat, `${P(seat)} играет «${name}»${resTotal(refund) ? ` и возвращает ${resText(refund)}` : ''}`);
      return;
    }
    case 'change': {
      s.contractsOpen = [];
      refillContracts(s, rng);
      log(s, seat, `${P(seat)} играет «${name}»: заказы обновлены`);
      return;
    }
    default:
      fail('Неизвестная находка');
  }
}

// ------------------------------------------------------------ views

export function toView(s: GameState, seat: number | null): GameView {
  const {
    eventDeck,
    contractDeck,
    findDeck,
    findDiscard: _fd,
    rng: _rng,
    contractSerial: _cs,
    players,
    ...rest
  } = s;
  return {
    ...rest,
    eventDeckCount: eventDeck.length,
    contractDeckCount: contractDeck.length,
    findDeckCount: findDeck.length,
    players: players.map((p, i) => {
      const visible = i === seat || s.phase.kind === 'ended';
      return {
        ...p,
        hand: visible ? p.hand : null,
        handCount: resTotal(p.hand),
        finds: visible ? p.finds : null,
        findCount: p.finds.length,
        objective: visible ? p.objective : null,
      };
    }),
  };
}

export { BUILDING_NAMES };
