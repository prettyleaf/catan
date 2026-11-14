export type Resource = 'wood' | 'grain' | 'stone' | 'crystal';
export const RESOURCES: readonly Resource[] = ['wood', 'grain', 'stone', 'crystal'];
export type ResMap = Record<Resource, number>;

/** Land terrains. 'lake' is water inside the map: never owned, makes neighbours coastal. */
export type Terrain = 'forest' | 'fields' | 'rocks' | 'mine' | 'ruins' | 'lake';

export type Building = 'capital' | 'outpost' | 'fort';

export interface Tile {
  q: number;
  r: number;
  terrain: Terrain;
  /** Base production per turn (0 for ruins / lakes). */
  yield: number;
  owner: number | null;
  building: Building | null;
  coastal: boolean;
  /** Protected from capture while game.turn < shield ("Щит" find). */
  shield?: number;
}

export interface Contract {
  id: string;
  name: string;
  cost: Partial<ResMap>;
  vp: number;
}

export type EventId =
  | 'calm'
  | 'harvest'
  | 'drought'
  | 'lumber'
  | 'quarry'
  | 'vein'
  | 'collapse'
  | 'storm'
  | 'fair'
  | 'mice'
  | 'taxes'
  | 'truce';

export type FindId = 'guide' | 'shield' | 'caravan' | 'charm' | 'change';

export type ObjectiveId =
  | 'farmer'
  | 'forester'
  | 'mason'
  | 'miner'
  | 'sailor'
  | 'builder'
  | 'contractor'
  | 'conqueror'
  | 'merchant'
  | 'collector';

export interface PlayerState {
  /** Public member id (stable across reconnects). */
  id: string;
  name: string;
  color: string;
  hand: ResMap;
  contracts: Contract[];
  relics: number;
  /** Secret "Находки" cards in hand. */
  finds: FindId[];
  /** Secret objective (hidden from other players until the game ends). */
  objective: ObjectiveId | null;
  stats: { captures: number; trades: number };
}

export interface TradeOffer {
  from: number;
  give: ResMap;
  get: ResMap;
  /** seat -> answer */
  responses: Record<number, 'accept' | 'decline'>;
}

export type Phase =
  | { kind: 'setup'; step: number }
  | { kind: 'main' }
  | { kind: 'ended'; winner: number };

export interface LogEntry {
  seat: number | null;
  text: string;
}

export interface GameState {
  mapId: string;
  tiles: Record<string, Tile>;
  /** Players in turn order; a player's seat is their index here. */
  players: PlayerState[];
  current: number;
  round: number;
  phase: Phase;
  setupOrder: number[];
  event: EventId | null;
  eventDeck: EventId[];
  contractDeck: Contract[];
  contractSerial: number;
  contractsOpen: Contract[];
  contractDoneThisTurn: boolean;
  findDeck: FindId[];
  findDiscard: FindId[];
  /** Seat holding the "Владыка земель" title. */
  landlord: number | null;
  /** Turns started in the main phase; used for timed effects such as shields. */
  turn: number;
  /** Seat that played "Оберег" this turn: bad events do not apply to them. */
  immune: number | null;
  lastIncome: Partial<ResMap> | null;
  /** Income the current player lost to a bad event this turn (refunded by "Оберег"). */
  missedIncome: ResMap | null;
  trade: TradeOffer | null;
  target: number;
  rng: number;
  log: LogEntry[];
}

export type Action =
  | { t: 'place'; key: string }
  | { t: 'claim'; key: string }
  | { t: 'fortify'; key: string }
  | { t: 'capture'; key: string }
  | { t: 'contract'; id: string }
  | { t: 'bank'; give: Resource; get: Resource }
  | { t: 'offer'; give: ResMap; get: ResMap }
  | { t: 'respond'; accept: boolean }
  | { t: 'confirmTrade'; with: number }
  | { t: 'cancelTrade' }
  | { t: 'buyFind' }
  | { t: 'playFind'; card: FindId; key?: string; res?: Resource[] }
  | { t: 'endTurn' };

/** What a single client is allowed to see. Other players' hands are reduced to counts. */
export interface PlayerView extends Omit<PlayerState, 'hand' | 'finds'> {
  hand: ResMap | null;
  handCount: number;
  finds: FindId[] | null;
  findCount: number;
}

export interface GameView
  extends Omit<
    GameState,
    'players' | 'eventDeck' | 'contractDeck' | 'rng' | 'contractSerial' | 'findDeck' | 'findDiscard'
  > {
  players: PlayerView[];
  eventDeckCount: number;
  contractDeckCount: number;
  findDeckCount: number;
}

export const emptyRes = (): ResMap => ({ wood: 0, grain: 0, stone: 0, crystal: 0 });
