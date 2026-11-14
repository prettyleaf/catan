import { useState } from 'react';
import { COSTS, FINDS, RESOURCE_NAMES } from '../../shared/content';
import { canAfford, resTotal } from '../../shared/game';
import { RESOURCES, type FindId, type GameView, type Resource } from '../../shared/types';
import { ResIcon, ResList } from '../icons';
import type { RoomConnection } from '../net';

interface Props {
  game: GameView;
  seat: number;
  myTurn: boolean;
  conn: RoomConnection;
  /** Targeted find currently waiting for a hex click. */
  findMode: FindId | null;
  setFindMode: (f: FindId | null) => void;
}

export function FindsPanel({ game, seat, myTurn, conn, findMode, setFindMode }: Props) {
  const me = game.players[seat];
  const hand = me.hand!;
  const finds = me.finds ?? [];
  const canPlay = myTurn && game.phase.kind === 'main';
  const [caravan, setCaravan] = useState<Resource[] | null>(null);

  // group duplicates: [card, count]
  const grouped = [...new Set(finds)].map((f) => [f, finds.filter((x) => x === f).length] as const);

  return (
    <section className="panel finds-panel">
      <h3 className="panel-title">
        Находки <span className="muted small">в колоде: {game.findDeckCount}</span>
      </h3>

      {grouped.length === 0 && <p className="muted small">У вас пока нет находок.</p>}

      <div className="finds">
        {grouped.map(([f, count]) => {
          const info = FINDS[f];
          const active = findMode === f;
          const refund = f === 'charm' ? game.missedIncome : null;
          return (
            <div key={f} className={`find-card ${active ? 'active' : ''}`}>
              <div className="find-head">
                <b>{info.name}</b>
                {count > 1 && <span className="tag">×{count}</span>}
              </div>
              <p className="small find-text">{info.text}</p>
              {f === 'charm' && canPlay && refund && resTotal(refund) > 0 && (
                <p className="small">
                  Вернёт: <ResList res={refund} size={14} />
                </p>
              )}
              {canPlay &&
                (f === 'caravan' && caravan ? (
                  <div className="caravan-pick">
                    <div className="bank-row">
                      {RESOURCES.map((r) => (
                        <button
                          key={r}
                          className="bank-btn"
                          disabled={caravan.length >= 2}
                          onClick={() => setCaravan([...caravan, r])}
                          aria-label={`Взять ${RESOURCE_NAMES[r]}`}
                        >
                          <ResIcon r={r} size={20} />
                          <span className="small">{caravan.filter((x) => x === r).length || ''}</span>
                        </button>
                      ))}
                    </div>
                    <div className="row gap">
                      <button
                        className="btn tiny primary"
                        disabled={caravan.length !== 2}
                        onClick={() => {
                          conn.act({ t: 'playFind', card: 'caravan', res: caravan });
                          setCaravan(null);
                        }}
                      >
                        Взять
                      </button>
                      <button className="btn tiny ghost" onClick={() => setCaravan(null)}>
                        Отмена
                      </button>
                    </div>
                  </div>
                ) : info.target ? (
                  <button className={`btn tiny ${active ? 'primary' : ''}`} onClick={() => setFindMode(active ? null : f)}>
                    {active ? 'Выберите гекс на поле…' : 'Сыграть'}
                  </button>
                ) : (
                  <button
                    className="btn tiny"
                    disabled={f === 'charm' && game.immune === seat}
                    onClick={() => (f === 'caravan' ? setCaravan([]) : conn.act({ t: 'playFind', card: f }))}
                  >
                    {f === 'charm' && game.immune === seat ? 'Уже действует' : 'Сыграть'}
                  </button>
                ))}
            </div>
          );
        })}
      </div>

      {canPlay && (
        <div className="action-row">
          <button className="btn" disabled={!canAfford(hand, COSTS.find)} onClick={() => conn.act({ t: 'buyFind' })}>
            Купить находку
          </button>
          <ResList res={COSTS.find} hand={hand} />
        </div>
      )}
    </section>
  );
}
