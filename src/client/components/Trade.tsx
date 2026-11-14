import { useState } from 'react';
import { RESOURCE_NAMES } from '../../shared/content';
import { bankRate, canAfford } from '../../shared/game';
import { RESOURCES, emptyRes, type GameView, type ResMap, type Resource } from '../../shared/types';
import { ResIcon, ResList } from '../icons';
import type { RoomConnection } from '../net';

interface Props {
  game: GameView;
  seat: number | null;
  myTurn: boolean;
  conn: RoomConnection;
}

export function TradePanel({ game, seat, myTurn, conn }: Props) {
  const trade = game.trade;
  return (
    <section className="panel trade">
      <h3 className="panel-title">Торговля</h3>
      {trade ? (
        <ActiveOffer game={game} seat={seat} conn={conn} />
      ) : myTurn ? (
        <OfferBuilder game={game} seat={seat!} conn={conn} />
      ) : (
        <p className="muted small">Обмен предлагает игрок, чей сейчас ход.</p>
      )}
      {myTurn && seat !== null && <Bank game={game} seat={seat} conn={conn} />}
    </section>
  );
}

function Bank({ game, seat, conn }: { game: GameView; seat: number; conn: RoomConnection }) {
  const hand = game.players[seat].hand!;
  const [give, setGive] = useState<Resource | null>(null);
  return (
    <div className="bank">
      <div className="label">Банк {give ? '— что получить?' : '— что отдать?'}</div>
      <div className="bank-row">
        {RESOURCES.map((r) => {
          const rate = bankRate(game, seat, r);
          if (give) {
            return (
              <button
                key={r}
                className="bank-btn"
                disabled={r === give}
                onClick={() => {
                  conn.act({ t: 'bank', give, get: r });
                  setGive(null);
                }}
                aria-label={`Получить ${RESOURCE_NAMES[r]}`}
              >
                <ResIcon r={r} size={20} />
                <span className="small">+1</span>
              </button>
            );
          }
          return (
            <button
              key={r}
              className="bank-btn"
              disabled={hand[r] < rate}
              onClick={() => setGive(r)}
              aria-label={`Отдать ${rate} ${RESOURCE_NAMES[r]}`}
            >
              <ResIcon r={r} size={20} />
              <span className={`small ${rate < 4 ? 'good' : ''}`}>{rate}:1</span>
            </button>
          );
        })}
        {give && (
          <button className="btn tiny ghost" onClick={() => setGive(null)}>
            Отмена
          </button>
        )}
      </div>
    </div>
  );
}

function Stepper({ value, onChange, max }: { value: number; onChange: (v: number) => void; max: number }) {
  return (
    <span className="mini-stepper">
      <button className="btn tiny" disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label="Меньше">
        −
      </button>
      <b className="num">{value}</b>
      <button className="btn tiny" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Больше">
        +
      </button>
    </span>
  );
}

function OfferBuilder({ game, seat, conn }: { game: GameView; seat: number; conn: RoomConnection }) {
  const hand = game.players[seat].hand!;
  const [open, setOpen] = useState(false);
  const [give, setGive] = useState<ResMap>(emptyRes());
  const [get, setGet] = useState<ResMap>(emptyRes());
  const total = (m: ResMap) => RESOURCES.reduce((s, r) => s + m[r], 0);
  const valid = total(give) > 0 && total(get) > 0 && canAfford(hand, give);

  if (!open) {
    return (
      <button className="btn" onClick={() => setOpen(true)} disabled={game.players.length < 2}>
        Предложить обмен игрокам
      </button>
    );
  }
  return (
    <div className="offer-builder">
      <div className="offer-grid">
        <span />
        <span className="label">Отдаю</span>
        <span className="label">Прошу</span>
        {RESOURCES.map((r) => (
          <div className="offer-line" key={r}>
            <ResIcon r={r} size={20} />
            <Stepper
              value={give[r]}
              max={hand[r]}
              onChange={(v) => {
                setGive({ ...give, [r]: v });
                if (v > 0) setGet({ ...get, [r]: 0 });
              }}
            />
            <Stepper
              value={get[r]}
              max={9}
              onChange={(v) => {
                setGet({ ...get, [r]: v });
                if (v > 0) setGive({ ...give, [r]: 0 });
              }}
            />
          </div>
        ))}
      </div>
      <div className="row gap">
        <button
          className="btn primary"
          disabled={!valid}
          onClick={() => {
            conn.act({ t: 'offer', give, get });
            setGive(emptyRes());
            setGet(emptyRes());
            setOpen(false);
          }}
        >
          Предложить
        </button>
        <button className="btn ghost" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </div>
  );
}

function ActiveOffer({ game, seat, conn }: { game: GameView; seat: number | null; conn: RoomConnection }) {
  const trade = game.trade!;
  const from = game.players[trade.from];
  const mine = seat === trade.from;
  const myHand = seat !== null ? game.players[seat].hand : null;

  return (
    <div className="active-offer">
      <div className="offer-summary">
        <div>
          <span className="label">{mine ? 'Вы отдаёте' : `${from.name} отдаёт`}</span>
          <ResList res={trade.give} />
        </div>
        <span className="swap" aria-hidden>
          ⇄
        </span>
        <div>
          <span className="label">{mine ? 'Вы просите' : 'и просит'}</span>
          <ResList res={trade.get} hand={mine ? null : myHand} />
        </div>
      </div>

      {mine ? (
        <>
          <ul className="responses">
            {game.players.map((p, i) => {
              if (i === seat) return null;
              const r = trade.responses[i];
              return (
                <li key={p.id}>
                  <span className="swatch sm" style={{ background: p.color }} /> {p.name}
                  {r === 'accept' ? (
                    <button className="btn tiny primary" onClick={() => conn.act({ t: 'confirmTrade', with: i })}>
                      Обменяться
                    </button>
                  ) : r === 'decline' ? (
                    <span className="muted small">отказ</span>
                  ) : (
                    <span className="muted small">думает…</span>
                  )}
                </li>
              );
            })}
          </ul>
          <button className="btn ghost tiny" onClick={() => conn.act({ t: 'cancelTrade' })}>
            Отменить предложение
          </button>
        </>
      ) : seat !== null ? (
        <div className="row gap">
          <button
            className={`btn ${trade.responses[seat] === 'accept' ? 'primary' : ''}`}
            disabled={!myHand || !canAfford(myHand, trade.get)}
            onClick={() => conn.act({ t: 'respond', accept: true })}
          >
            {trade.responses[seat] === 'accept' ? 'Согласие отправлено' : 'Согласиться'}
          </button>
          <button
            className={`btn ghost ${trade.responses[seat] === 'decline' ? 'active' : ''}`}
            onClick={() => conn.act({ t: 'respond', accept: false })}
          >
            Отказаться
          </button>
        </div>
      ) : null}
    </div>
  );
}
