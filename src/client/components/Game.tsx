import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BUILDING_NAMES, COSTS, EVENTS, FINDS, LANDLORD_MIN, OBJECTIVES, TERRAIN_INFO, VP } from '../../shared/content';
import {
  canAfford,
  captureBlock,
  claimMode,
  isSetupCapital,
  isShielded,
  objectiveMet,
  objectiveProgress,
  outpostCost,
  production,
  publicPoints,
  secretPoints,
  setupTargets,
  victoryPoints,
} from '../../shared/game';
import { MAPS } from '../../shared/maps';
import type { RoomView } from '../../shared/protocol';
import { RESOURCES, type FindId, type GameView } from '../../shared/types';
import { Crown, ResIcon, ResList } from '../icons';
import type { RoomConnection } from '../net';
import { Board } from './Board';
import { Chat } from './Chat';
import { FindsPanel } from './Finds';
import { RulesButton } from './Rules';
import { TradePanel } from './Trade';

interface Props {
  room: RoomView;
  conn: RoomConnection;
  onLeave: () => void;
}

export function Game({ room, conn, onLeave }: Props) {
  const game = room.game!;
  const seat = room.seat;
  const me = seat !== null ? game.players[seat] : null;
  const myTurn = seat !== null && game.current === seat && game.phase.kind !== 'ended';
  const colors = game.players.map((p) => p.color);
  const [selected, setSelected] = useState<string | null>(null);
  const [findMode, setFindMode] = useState<FindId | null>(null);
  const isHost = room.members.find((m) => m.id === room.you)?.isHost ?? false;

  // Forget the selection whenever the turn moves on.
  useEffect(() => {
    setSelected(null);
    setFindMode(null);
  }, [game.current, game.phase.kind]);

  // Leave find mode once the card has been played.
  const myFinds = me?.finds ?? [];
  useEffect(() => {
    if (findMode && !myFinds.includes(findMode)) setFindMode(null);
  }, [findMode, myFinds]);

  useEffect(() => {
    document.title = myTurn ? '● Ваш ход — Фронтир' : 'Фронтир';
    return () => {
      document.title = 'Фронтир';
    };
  }, [myTurn]);

  const highlights = useMemo(() => {
    const out = new Map<string, string>();
    if (!myTurn || seat === null) return out;
    if (game.phase.kind === 'setup') {
      for (const k of setupTargets(game, seat)) out.set(k, 'target');
      return out;
    }
    if (findMode === 'guide') {
      for (const k of Object.keys(game.tiles)) if (claimMode(game, seat, k)) out.set(k, 'find');
      return out;
    }
    if (findMode === 'shield') {
      for (const [k, t] of Object.entries(game.tiles)) if (t.owner === seat && t.building === 'outpost') out.set(k, 'find');
      return out;
    }
    const hand = game.players[seat].hand!;
    // Sea targets cover most of the coast, so only show them when an expedition is affordable.
    const seaAffordable = canAfford(hand, outpostCost(game, seat, 'sea'));
    for (const k of Object.keys(game.tiles)) {
      const mode = claimMode(game, seat, k);
      if (mode === 'land') out.set(k, 'target');
      else if (mode === 'sea' && seaAffordable) out.set(k, 'sea');
      else if (captureBlock(game, seat, k) === null) out.set(k, 'danger');
    }
    return out;
  }, [game, seat, myTurn, findMode]);

  const current = game.players[game.current];
  const ev = game.event ? EVENTS[game.event] : null;
  const winner = game.phase.kind === 'ended' ? game.players[game.phase.winner] : null;

  return (
    <div className="game">
      <header className="topbar">
        <button className="btn ghost tiny" onClick={onLeave} title="Выйти на главную">
          ←
        </button>
        <div className="topbar-title">
          <span className="title small">Фронтир</span>
          <span className="muted small">
            {MAPS[game.mapId]?.name} · цель {game.target} · код {room.code}
          </span>
        </div>
        <div className="turn-pill" style={{ ['--pc' as string]: current.color }}>
          {game.phase.kind === 'ended' ? (
            <>Игра окончена</>
          ) : myTurn ? (
            <b>Ваш ход</b>
          ) : (
            <>
              Ходит <b>{current.name}</b>
            </>
          )}
          {game.round > 0 && <span className="muted"> · раунд {game.round}</span>}
        </div>
        <RulesButton className="btn ghost tiny" />
        {isHost && game.phase.kind !== 'ended' && (
          <button
            className="btn ghost tiny"
            onClick={() => {
              if (confirm('Завершить игру для всех и вернуться в лобби?')) conn.send({ type: 'backToLobby' });
            }}
          >
            Завершить
          </button>
        )}
      </header>

      <div className="game-body">
        <section className="board-wrap">
          <Board
            tiles={game.tiles}
            colors={colors}
            event={game.event}
            turn={game.turn}
            highlights={highlights}
            selected={selected}
            onSelect={setSelected}
          />
          {game.phase.kind === 'setup' && (
            <div className="board-hint">
              {myTurn
                ? isSetupCapital(game)
                  ? 'Выберите место для столицы — подсвеченный гекс.'
                  : 'Поставьте заставу рядом со столицей.'
                : `${current.name} выбирает, где поставить ${isSetupCapital(game) ? 'столицу' : 'заставу'}…`}
            </div>
          )}
          {findMode && !selected && (
            <div className="board-hint">
              «{FINDS[findMode].name}»: выберите {findMode === 'shield' ? 'свою заставу' : 'гекс'} на поле
            </div>
          )}
          {selected && game.tiles[selected] && (
            <HexCard game={game} hexKey={selected} seat={seat} myTurn={myTurn} conn={conn} onClose={() => setSelected(null)} />
          )}
        </section>

        <aside className="side">
          {ev && (
            <div className={`event-card tone-${ev.tone}`}>
              <div className="label">Событие раунда</div>
              <div className="event-name">{ev.name}</div>
              <div className="event-text">{ev.text}</div>
            </div>
          )}

          <PlayersPanel room={room} game={game} isHost={isHost} conn={conn} />

          {me && seat !== null && (
            <section className="panel hand">
              <div className="hand-row">
                {RESOURCES.map((r) => (
                  <div key={r} className={`hand-cell ${me.hand![r] === 0 ? 'zero' : ''}`}>
                    <ResIcon r={r} size={26} />
                    <b className="num">{me.hand![r]}</b>
                  </div>
                ))}
              </div>
              {game.phase.kind === 'main' && (
                <div className="income muted small">
                  Доход за ход: <ResList res={production(game, seat)} size={14} empty="ничего" />
                </div>
              )}
              <ObjectiveCard game={game} seat={seat} />
              {myTurn && game.phase.kind === 'main' && (
                <button className="btn primary big end-turn" onClick={() => conn.act({ t: 'endTurn' })}>
                  Закончить ход
                </button>
              )}
            </section>
          )}

          {game.phase.kind === 'main' && <TradePanel game={game} seat={seat} myTurn={myTurn} conn={conn} />}

          {me && seat !== null && game.phase.kind !== 'setup' && (
            <FindsPanel game={game} seat={seat} myTurn={myTurn} conn={conn} findMode={findMode} setFindMode={setFindMode} />
          )}

          <ContractsPanel game={game} seat={seat} myTurn={myTurn} conn={conn} />

          <LogAndChat room={room} game={game} conn={conn} />
        </aside>
      </div>

      {winner && <WinOverlay room={room} game={game} isHost={isHost} conn={conn} />}
    </div>
  );
}

// ------------------------------------------------------------------ hex card

function HexCard({
  game,
  hexKey,
  seat,
  myTurn,
  conn,
  onClose,
}: {
  game: GameView;
  hexKey: string;
  seat: number | null;
  myTurn: boolean;
  conn: RoomConnection;
  onClose: () => void;
}) {
  const t = game.tiles[hexKey];
  const info = TERRAIN_INFO[t.terrain];
  const owner = t.owner !== null ? game.players[t.owner] : null;
  const hand = seat !== null ? game.players[seat].hand : null;
  const actions: ReactNode[] = [];

  const act = (a: Parameters<RoomConnection['act']>[0]) => {
    conn.act(a);
    onClose();
  };

  if (myTurn && seat !== null && hand) {
    if (game.phase.kind === 'setup') {
      if (setupTargets(game, seat).includes(hexKey)) {
        actions.push(
          <button key="place" className="btn primary" onClick={() => act({ t: 'place', key: hexKey })}>
            Поставить {isSetupCapital(game) ? 'столицу' : 'заставу'}
          </button>,
        );
      }
    } else if (game.phase.kind === 'main') {
      const mode = claimMode(game, seat, hexKey);
      if (mode) {
        const cost = outpostCost(game, seat, mode);
        actions.push(
          <ActionRow
            key="claim"
            label={mode === 'sea' ? 'Морская экспедиция' : 'Поставить заставу'}
            cost={cost}
            hand={hand}
            onClick={() => act({ t: 'claim', key: hexKey })}
          />,
        );
      }
      const finds = game.players[seat].finds ?? [];
      if (mode && finds.includes('guide')) {
        actions.push(
          <ActionRow key="guide" label="«Проводник»: занять бесплатно" cost={{}} hand={hand} find onClick={() => act({ t: 'playFind', card: 'guide', key: hexKey })} />,
        );
      }
      if (t.owner === seat && t.building === 'outpost') {
        actions.push(
          <ActionRow key="fort" label="Укрепить в крепость" cost={COSTS.fort} hand={hand} onClick={() => act({ t: 'fortify', key: hexKey })} />,
        );
        if (finds.includes('shield') && !isShielded(game, t)) {
          actions.push(
            <ActionRow key="shield" label="«Щит»: защитить заставу" cost={{}} hand={hand} find onClick={() => act({ t: 'playFind', card: 'shield', key: hexKey })} />,
          );
        }
      }
      if (t.owner !== null && t.owner !== seat) {
        const block = captureBlock(game, seat, hexKey);
        actions.push(
          <ActionRow
            key="cap"
            label="Захватить"
            cost={COSTS.capture}
            hand={hand}
            blocked={block}
            danger
            onClick={() => act({ t: 'capture', key: hexKey })}
          />,
        );
      }
      if (!mode && t.owner === null && t.terrain !== 'lake') {
        actions.push(
          <p key="far" className="muted small">
            Слишком далеко: нужен соседний гекс{t.coastal ? ' или своё побережье для экспедиции' : ''}.
          </p>,
        );
      }
    }
  }

  return (
    <div className="hex-card" role="dialog" aria-label={info.name}>
      <button className="modal-close" onClick={onClose} aria-label="Закрыть">
        ×
      </button>
      <div className="hex-card-head">
        <b>{info.name}</b>{' '}
        {info.produces && (
          <span className="muted small">
            · {t.yield} <ResIcon r={info.produces} size={14} /> за ход{t.coastal ? ' · побережье' : ''}
          </span>
        )}
        {t.terrain === 'ruins' && <span className="muted small"> · реликвия +1 очко первому</span>}
      </div>
      {owner && (
        <div className="small">
          <span className="swatch sm" style={{ background: owner.color }} /> {owner.name} — {BUILDING_NAMES[t.building!]}
          {isShielded(game, t) && <span className="muted"> · под щитом</span>}
        </div>
      )}
      {actions.length > 0 && <div className="hex-actions">{actions}</div>}
    </div>
  );
}

function ActionRow({
  label,
  cost,
  hand,
  blocked,
  danger,
  find,
  onClick,
}: {
  label: string;
  cost: Partial<Record<(typeof RESOURCES)[number], number>>;
  hand: NonNullable<GameView['players'][number]['hand']>;
  blocked?: string | null;
  danger?: boolean;
  find?: boolean;
  onClick: () => void;
}) {
  const affordable = RESOURCES.every((r) => hand[r] >= (cost[r] ?? 0));
  return (
    <div className="action-row">
      <button className={`btn ${danger ? 'danger' : find ? 'find' : 'primary'}`} disabled={!affordable || !!blocked} onClick={onClick}>
        {label}
      </button>
      {!find && <ResList res={cost} hand={hand} />}
      {blocked && <span className="muted small block">{blocked}</span>}
    </div>
  );
}

// ------------------------------------------------------------------ players

function PlayersPanel({ room, game, isHost, conn }: { room: RoomView; game: GameView; isHost: boolean; conn: RoomConnection }) {
  const online = new Map(room.members.map((m) => [m.id, m]));
  return (
    <section className="panel players">
      {game.players.map((p, i) => {
        const m = online.get(p.id);
        const isCur = i === game.current && game.phase.kind !== 'ended';
        return (
          <div key={p.id} className={`player-row ${isCur ? 'current' : ''} ${m?.online ? '' : 'offline'}`} style={{ ['--pc' as string]: p.color }}>
            <span className="swatch" style={{ background: p.color }} />
            <div className="player-main">
              <div className="player-name">
                {p.name}
                {i === room.seat && <span className="muted"> (вы)</span>}
                {m?.isHost && <Crown size={12} />}
                {!m?.online && <span className="tag">не в сети</span>}
              </div>
              <div className="player-meta muted small">
                <span title="Ресурсов в руке">ресурсов: {p.handCount}</span>
                <span title="Находок в руке">находок: {p.findCount}</span>
                <span title="Выполнено заказов">заказов: {p.contracts.length}</span>
                {p.relics > 0 && <span title="Реликвии">реликвий: {p.relics}</span>}
              </div>
              {game.landlord === i && (
                <div className="title-badge" title={`Больше всех гексов (минимум ${LANDLORD_MIN}). +${VP.landlord} очка`}>
                  Владыка земель +{VP.landlord}
                </div>
              )}
            </div>
            <div className="vp" title="Победные очки">
              <b className="num">{publicPoints(game, i)}</b>
              {secretPoints(game, i) > 0 && (
                <b className="secret-vp num" title={i === room.seat ? 'Тайная цель выполнена — видно только вам' : 'Тайная цель'}>
                  +{secretPoints(game, i)}
                </b>
              )}
              <span className="muted small">/{game.target}</span>
            </div>
            {isHost && isCur && i !== room.seat && (
              <button
                className="btn tiny ghost"
                title="Пропустить ход этого игрока"
                onClick={() => {
                  if (confirm(`Пропустить ход игрока ${p.name}?`)) conn.send({ type: 'skip' });
                }}
              >
                Пропустить
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

// ------------------------------------------------------------------ contracts

function ContractsPanel({ game, seat, myTurn, conn }: { game: GameView; seat: number | null; myTurn: boolean; conn: RoomConnection }) {
  const hand = seat !== null ? game.players[seat].hand : null;
  return (
    <section className="panel contracts-panel">
      <h3 className="panel-title">
        Заказы {game.contractDoneThisTurn && myTurn && <span className="muted small">— уже выполнен в этом ходу</span>}
      </h3>
      <div className="contracts">
        {game.contractsOpen.map((c) => {
          const affordable = !!hand && RESOURCES.every((r) => hand[r] >= (c.cost[r] ?? 0));
          const can = myTurn && game.phase.kind === 'main' && !game.contractDoneThisTurn && affordable;
          return (
            <div key={c.id} className="contract">
              <div className="contract-vp num">{c.vp}</div>
              <div className="contract-body">
                <div className="contract-name">{c.name}</div>
                <ResList res={c.cost} hand={hand} size={15} />
              </div>
              {myTurn && game.phase.kind === 'main' && (
                <button className="btn tiny" disabled={!can} onClick={() => conn.act({ t: 'contract', id: c.id })}>
                  Выполнить
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ log & chat

export function RichText({ text, game }: { text: string; game: GameView }) {
  const parts = text.split(/(\[[a-z]+:\d+\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[([a-z]+):(\d+)\]$/);
        if (!m) return <Fragment key={i}>{part}</Fragment>;
        const [, tag, num] = m;
        if (tag === 'p') {
          const p = game.players[Number(num)];
          return (
            <b key={i} style={{ color: p?.color }}>
              {p?.name ?? '?'}
            </b>
          );
        }
        if ((RESOURCES as readonly string[]).includes(tag)) {
          return (
            <span key={i} className="res-chip inline">
              <ResIcon r={tag as (typeof RESOURCES)[number]} size={14} />
              <b className="num">{num}</b>
            </span>
          );
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

function LogAndChat({ room, game, conn }: { room: RoomView; game: GameView; conn: RoomConnection }) {
  const [tab, setTab] = useState<'log' | 'chat'>('log');
  const [seenChat, setSeenChat] = useState(room.chat.length);
  useEffect(() => {
    if (tab === 'chat') setSeenChat(room.chat.length);
  }, [tab, room.chat.length]);
  const unread = room.chat.length - seenChat;

  return (
    <section className="panel log-panel">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'log'} className={tab === 'log' ? 'active' : ''} onClick={() => setTab('log')}>
          Журнал
        </button>
        <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'active' : ''} onClick={() => setTab('chat')}>
          Чат {unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </div>
      {tab === 'log' ? <GameLog game={game} /> : <Chat room={room} conn={conn} />}
    </section>
  );
}

function GameLog({ game }: { game: GameView }) {
  const items = [...game.log].reverse().slice(0, 60);
  return (
    <div className="log">
      {items.map((e, i) => (
        <p key={game.log.length - i} className={e.seat === null ? 'log-system' : ''}>
          <RichText text={e.text} game={game} />
        </p>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ end

function WinOverlay({ room, game, isHost, conn }: { room: RoomView; game: GameView; isHost: boolean; conn: RoomConnection }) {
  const [hidden, setHidden] = useState(false);
  if (game.phase.kind !== 'ended' || hidden) {
    return isHost ? (
      <button className="btn primary floating" onClick={() => conn.send({ type: 'backToLobby' })}>
        Новая игра
      </button>
    ) : null;
  }
  const winner = game.players[game.phase.winner];
  const standings = game.players
    .map((p, i) => ({ p, i, vp: victoryPoints(game, i) }))
    .sort((a, b) => b.vp - a.vp);
  return (
    <div className="modal-backdrop">
      <div className="modal win" role="dialog" aria-modal="true">
        <div className="label">Победа</div>
        <h2 style={{ color: winner.color }}>{winner.name}</h2>
        <ol className="standings">
          {standings.map(({ p, i, vp }) => (
            <li key={p.id}>
              <span className="swatch" style={{ background: p.color }} />
              <span className="standing-name">
                {p.name}
                {i === room.seat && <span className="muted"> (вы)</span>}
                {p.objective && (
                  <span className={`small block ${objectiveMet(game, i) ? 'good' : 'muted'}`}>
                    {OBJECTIVES[p.objective].name}: {objectiveMet(game, i) ? `выполнена, +${VP.objective}` : 'не выполнена'}
                  </span>
                )}
              </span>
              <b className="num">{vp}</b>
            </li>
          ))}
        </ol>
        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setHidden(true)}>
            Посмотреть поле
          </button>
          {isHost ? (
            <button className="btn primary" onClick={() => conn.send({ type: 'backToLobby' })}>
              Новая игра
            </button>
          ) : (
            <span className="muted small">Хост может начать новую игру</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ objective

function ObjectiveCard({ game, seat }: { game: GameView; seat: number }) {
  const id = game.players[seat].objective;
  if (!id) return null;
  const o = OBJECTIVES[id];
  const progress = Math.min(o.target, objectiveProgress(game, seat, id));
  const done = objectiveMet(game, seat);
  return (
    <div className={`objective ${done ? 'done' : ''}`}>
      <div className="label">Тайная цель · +{VP.objective} очка · видна только вам</div>
      <div className="objective-row">
        <b>{o.name}</b>
        <span className="num small">{done ? 'выполнена' : `${progress}/${o.target}`}</span>
      </div>
      <div className="small muted">{o.text}</div>
      <div className="progress" aria-hidden>
        <span style={{ width: `${(progress / o.target) * 100}%` }} />
      </div>
    </div>
  );
}
