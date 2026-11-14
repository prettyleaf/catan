import { useMemo, useState } from 'react';
import { MAX_PLAYERS, MAX_TARGET, MIN_TARGET, PLAYER_COLORS } from '../../shared/content';
import { MAP_LIST, MAPS } from '../../shared/maps';
import type { RoomView } from '../../shared/protocol';
import { Rng } from '../../shared/rng';
import { Crown } from '../icons';
import { saveName } from '../identity';
import type { RoomConnection } from '../net';
import { Board } from './Board';
import { Chat } from './Chat';
import { RulesButton } from './Rules';

export function Lobby({ room, conn, onLeave }: { room: RoomView; conn: RoomConnection; onLeave: () => void }) {
  const me = room.members.find((m) => m.id === room.you)!;
  const isHost = me.isHost;
  const players = room.members.filter((m) => !m.spectator);
  const spectators = room.members.filter((m) => m.spectator);
  const takenColors = new Set(players.filter((m) => m.id !== me.id).map((m) => m.color));
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${location.pathname}#/r/${room.code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      prompt('Скопируйте ссылку:', link);
    }
  };

  return (
    <div className="lobby">
      <header className="lobby-head">
        <button className="btn ghost" onClick={onLeave}>
          ← Выйти
        </button>
        <h1 className="title small">Фронтир</h1>
        <RulesButton />
      </header>

      <section className="panel invite">
        <div>
          <div className="label">Код комнаты</div>
          <div className="room-code">{room.code}</div>
        </div>
        <button className="btn primary" onClick={copy}>
          {copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
        </button>
        <p className="muted small">Отправьте ссылку друзьям. Игра начнётся, когда хост нажмёт «Начать».</p>
      </section>

      <div className="lobby-grid">
        <section className="panel">
          <h2>
            Игроки <span className="muted">{players.length}/{MAX_PLAYERS}</span>
          </h2>
          <ul className="member-list">
            {players.map((m) => (
              <li key={m.id} className={m.online ? '' : 'offline'}>
                <span className="swatch" style={{ background: m.color }} />
                <span className="member-name">
                  {m.name}
                  {m.id === me.id && <span className="muted"> (вы)</span>}
                </span>
                {m.isHost && <Crown />}
                {!m.online && <span className="tag">не в сети</span>}
                {isHost && m.id !== me.id && (
                  <button className="btn tiny ghost" onClick={() => conn.send({ type: 'kick', id: m.id })}>
                    Убрать
                  </button>
                )}
              </li>
            ))}
          </ul>
          {spectators.length > 0 && (
            <p className="muted small">Зрители: {spectators.map((s) => s.name).join(', ')}</p>
          )}

          <div className="me-edit">
            <NameEditor initial={me.name} onSave={(name) => conn.send({ type: 'setName', name })} />
            {!me.spectator && (
              <div className="color-row" role="radiogroup" aria-label="Цвет">
                {PLAYER_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`color-dot ${c === me.color ? 'active' : ''}`}
                    style={{ background: c }}
                    disabled={takenColors.has(c)}
                    aria-label={`Цвет ${c}`}
                    aria-checked={c === me.color}
                    role="radio"
                    onClick={() => conn.send({ type: 'setColor', color: c })}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <h2>Карта</h2>
          <MapPicker
            value={room.settings.mapId}
            players={Math.max(2, players.length)}
            disabled={!isHost}
            onChange={(mapId) => conn.send({ type: 'settings', settings: { mapId } })}
          />
          <div className="target-row">
            <label htmlFor="target">Очков для победы</label>
            <div className="stepper">
              <button
                className="btn tiny"
                disabled={!isHost || room.settings.target <= MIN_TARGET}
                onClick={() => conn.send({ type: 'settings', settings: { target: room.settings.target - 1 } })}
                aria-label="Меньше"
              >
                −
              </button>
              <output id="target" className="num">
                {room.settings.target}
              </output>
              <button
                className="btn tiny"
                disabled={!isHost || room.settings.target >= MAX_TARGET}
                onClick={() => conn.send({ type: 'settings', settings: { target: room.settings.target + 1 } })}
                aria-label="Больше"
              >
                +
              </button>
            </div>
          </div>
          {isHost ? (
            <button className="btn primary big" onClick={() => conn.send({ type: 'start' })}>
              Начать игру
            </button>
          ) : (
            <p className="muted center">Ждём, пока хост начнёт игру…</p>
          )}
        </section>

        <section className="panel chat-panel">
          <h2>Чат</h2>
          <Chat room={room} conn={conn} />
        </section>
      </div>
    </div>
  );
}

function NameEditor({ initial, onSave }: { initial: string; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const dirty = name.trim() !== initial && name.trim().length > 0;
  return (
    <form
      className="name-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty) return;
        saveName(name.trim());
        onSave(name.trim());
      }}
    >
      <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} aria-label="Ваше имя" />
      <button className="btn tiny" disabled={!dirty}>
        Сохранить
      </button>
    </form>
  );
}

function MapPicker({
  value,
  players,
  disabled,
  onChange,
}: {
  value: string;
  players: number;
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const previews = useMemo(
    () =>
      Object.fromEntries(
        MAP_LIST.filter((m) => m.id !== 'random').map((m) => [m.id, m.generate(players, new Rng(42 + players))]),
      ),
    [players],
  );
  const selected = MAPS[value] ?? MAP_LIST[0];
  return (
    <div>
      <div className="map-grid">
        {MAP_LIST.map((m) => (
          <button
            key={m.id}
            className={`map-card ${m.id === value ? 'active' : ''}`}
            disabled={disabled && m.id !== value}
            onClick={() => onChange(m.id)}
            aria-pressed={m.id === value}
          >
            <div className="map-thumb">
              {previews[m.id] ? <Board tiles={previews[m.id]} colors={[]} mini /> : <span className="q">?</span>}
            </div>
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      <p className="map-desc">{selected.description}</p>
    </div>
  );
}
