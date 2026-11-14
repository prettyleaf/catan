import type { Contract, EventId, FindId, ObjectiveId, ResMap, Resource, Terrain } from './types';

export const RESOURCE_NAMES: Record<Resource, string> = {
  wood: 'Дерево',
  grain: 'Зерно',
  stone: 'Камень',
  crystal: 'Кристалл',
};

export const TERRAIN_INFO: Record<Terrain, { name: string; produces: Resource | null }> = {
  forest: { name: 'Лес', produces: 'wood' },
  fields: { name: 'Поля', produces: 'grain' },
  rocks: { name: 'Скалы', produces: 'stone' },
  mine: { name: 'Кристальные копи', produces: 'crystal' },
  ruins: { name: 'Руины', produces: null },
  lake: { name: 'Озеро', produces: null },
};

export const BUILDING_NAMES = {
  capital: 'Столица',
  outpost: 'Застава',
  fort: 'Крепость',
} as const;

export const COSTS = {
  outpost: { wood: 1, grain: 1, stone: 1 },
  /** Claiming a coastal hex that is not adjacent to your land. */
  expedition: { wood: 3, grain: 1, stone: 1 },
  fort: { stone: 3, grain: 1, crystal: 1 },
  capture: { grain: 2, stone: 2, crystal: 1 },
  find: { wood: 1, grain: 1, crystal: 1 },
} satisfies Record<string, Partial<ResMap>>;

export const VP = { outpost: 1, fort: 2, capital: 2, relic: 1, objective: 3, landlord: 2 } as const;

/** Hexes needed before anyone can hold the "Владыка земель" title. */
export const LANDLORD_MIN = 6;
/** "Сборщик налогов": players holding more than this lose half of each resource. */
export const TAX_LIMIT = 10;

/** Tunables (mutable so balance experiments can tweak them). */
export const RULES = {
  /** Chance that a basic terrain hex is rich (yield 2). */
  richChance: 0.15,
  /** Every N owned hexes make the next outpost cost one more resource. 0 disables. */
  escalateEvery: 2,
  capitalMultiplier: 1,
  fortMultiplier: 2,
};

export const BANK_RATE = 4;
/** Owning this many hexes of a terrain lets you trade its resource 2:1. */
export const SPECIALIST_HEXES = 3;
export const SPECIALIST_RATE = 2;
/** Neighbouring hexes you need around an enemy outpost to capture it. */
export const CAPTURE_ADJACENT = 2;

export const EVENTS: Record<EventId, { name: string; text: string; tone: 'good' | 'bad' | 'neutral' }> = {
  calm: { name: 'Тихий сезон', text: 'Ничего необычного.', tone: 'neutral' },
  harvest: { name: 'Богатый урожай', text: 'Каждое поле даёт +1 зерно.', tone: 'good' },
  drought: { name: 'Засуха', text: 'Поля ничего не дают.', tone: 'bad' },
  lumber: { name: 'Лесная артель', text: 'Каждый лес даёт +1 дерево.', tone: 'good' },
  quarry: { name: 'Каменотёсы', text: 'Каждые скалы дают +1 камень.', tone: 'good' },
  vein: { name: 'Новая жила', text: 'Каждые копи дают +1 кристалл.', tone: 'good' },
  collapse: { name: 'Обвал', text: 'Копи ничего не дают.', tone: 'bad' },
  storm: {
    name: 'Шторм',
    text: 'Прибрежные земли ничего не дают, морские экспедиции невозможны.',
    tone: 'bad',
  },
  fair: { name: 'Ярмарка', text: 'Любой обмен с банком идёт 2:1.', tone: 'good' },
  mice: { name: 'Мыши в амбарах', text: 'Каждый теряет половину зерна (с округлением вниз).', tone: 'bad' },
  taxes: {
    name: 'Сборщик налогов',
    text: 'У кого больше 10 ресурсов, тот теряет половину каждого вида (с округлением вниз).',
    tone: 'bad',
  },
  truce: { name: 'Перемирие', text: 'Захваты запрещены.', tone: 'neutral' },
};

export const EVENT_DECK: EventId[] = [
  'calm', 'calm', 'calm', 'calm',
  'harvest', 'harvest',
  'lumber', 'lumber',
  'quarry', 'quarry',
  'vein',
  'drought',
  'collapse',
  'storm',
  'fair', 'fair',
  'mice',
  'taxes', 'taxes',
  'truce',
];

export const FINDS: Record<FindId, { name: string; text: string; target: 'claim' | 'own-outpost' | null }> = {
  guide: {
    name: 'Проводник',
    text: 'Займите любой доступный гекс бесплатно — по суше или морем.',
    target: 'claim',
  },
  shield: {
    name: 'Щит',
    text: 'Ваша застава не может быть захвачена до начала вашего следующего хода.',
    target: 'own-outpost',
  },
  caravan: { name: 'Караван', text: 'Возьмите из банка 2 любых ресурса.', target: null },
  charm: {
    name: 'Оберег',
    text: 'До конца хода плохое событие на вас не действует: потерянный доход возвращается, экспедиции и захваты разрешены.',
    target: null,
  },
  change: { name: 'Перемены', text: 'Сбросьте все открытые заказы и откройте новые.', target: null },
};

export const FIND_DECK: FindId[] = [
  'guide', 'guide', 'guide',
  'shield', 'shield', 'shield',
  'caravan', 'caravan', 'caravan',
  'charm', 'charm',
  'change', 'change',
];

export const OBJECTIVES: Record<ObjectiveId, { name: string; text: string; target: number }> = {
  farmer: { name: 'Хлебороб', text: 'Владейте 4 полями', target: 4 },
  forester: { name: 'Лесничий', text: 'Владейте 4 лесами', target: 4 },
  mason: { name: 'Каменщик', text: 'Владейте 4 скалами', target: 4 },
  miner: { name: 'Рудознатец', text: 'Владейте 3 копями', target: 3 },
  sailor: { name: 'Мореход', text: 'Владейте 6 прибрежными гексами', target: 6 },
  builder: { name: 'Зодчий', text: 'Постройте 3 крепости', target: 3 },
  contractor: { name: 'Подрядчик', text: 'Выполните 3 заказа', target: 3 },
  conqueror: { name: 'Завоеватель', text: 'Захватите 2 заставы', target: 2 },
  merchant: { name: 'Купец', text: 'Совершите 4 обмена с игроками', target: 4 },
  collector: { name: 'Собиратель', text: 'Владейте гексами всех четырёх видов ресурсов', target: 4 },
};

type ContractTemplate = Omit<Contract, 'id'>;

export const CONTRACTS: ContractTemplate[] = [
  { name: 'Амбар', cost: { grain: 3, wood: 2 }, vp: 2 },
  { name: 'Мельница', cost: { wood: 2, stone: 1, grain: 2 }, vp: 2 },
  { name: 'Мост', cost: { wood: 3, stone: 2 }, vp: 2 },
  { name: 'Пир', cost: { grain: 4, wood: 1 }, vp: 2 },
  { name: 'Акведук', cost: { stone: 4, grain: 1 }, vp: 2 },
  { name: 'Стена', cost: { stone: 5 }, vp: 2 },
  { name: 'Порт', cost: { wood: 3, stone: 1, grain: 1 }, vp: 2 },
  { name: 'Рыночная площадь', cost: { wood: 1, grain: 1, stone: 1, crystal: 1 }, vp: 2 },
  { name: 'Библиотека', cost: { wood: 2, crystal: 1, grain: 1 }, vp: 2 },
  { name: 'Караван', cost: { grain: 3, crystal: 1 }, vp: 2 },
  { name: 'Маяк', cost: { stone: 3, wood: 1, crystal: 1 }, vp: 3 },
  { name: 'Храм', cost: { stone: 3, crystal: 2 }, vp: 3 },
  { name: 'Обсерватория', cost: { stone: 2, crystal: 2, wood: 1 }, vp: 3 },
  { name: 'Корона', cost: { crystal: 3, stone: 1 }, vp: 3 },
  { name: 'Флот', cost: { wood: 4, grain: 2 }, vp: 3 },
  { name: 'Гильдия', cost: { wood: 2, grain: 2, crystal: 1 }, vp: 3 },
  { name: 'Сокровищница', cost: { crystal: 2, stone: 2, grain: 2 }, vp: 4 },
  { name: 'Академия', cost: { wood: 2, stone: 2, crystal: 2 }, vp: 4 },
  { name: 'Цитадель', cost: { stone: 4, wood: 2, crystal: 1 }, vp: 4 },
  { name: 'Дворец', cost: { stone: 3, crystal: 3, grain: 1 }, vp: 5 },
];

export const PLAYER_COLORS = [
  '#e5484d', // red
  '#3e8ef7', // blue
  '#f5a524', // amber
  '#ffffff', // white
  '#30a46c', // green
  '#a855f7', // violet
  '#f97316', // orange
  '#14b8c4', // teal
  '#ec4899', // pink
  '#8b5e34', // brown
];

export const MAX_PLAYERS = 8;
export const DEFAULT_TARGET = 17;
export const MIN_TARGET = 6;
export const MAX_TARGET = 25;
