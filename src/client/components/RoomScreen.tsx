import { useRoom } from '../net';
import { Game } from './Game';
import { Lobby } from './Lobby';

export function RoomScreen({ code, create, onLeave }: { code: string; create: boolean; onLeave: () => void }) {
  const conn = useRoom(code, create);
  const { room, status, fatal, errors } = conn;

  if (fatal) {
    return (
      <div className="center-screen">
        <div className="panel narrow">
          <h2>Не получилось войти</h2>
          <p>{fatal}</p>
          <button className="btn primary" onClick={onLeave}>
            На главную
          </button>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="center-screen">
        <div className="loader" aria-hidden />
        <p className="muted">{status === 'reconnecting' ? 'Сервер не отвечает, пробуем снова…' : 'Подключаемся к комнате…'}</p>
      </div>
    );
  }

  return (
    <>
      {room.game ? <Game room={room} conn={conn} onLeave={onLeave} /> : <Lobby room={room} conn={conn} onLeave={onLeave} />}
      {status !== 'open' && <div className="conn-banner">Связь потеряна, переподключаемся…</div>}
      <div className="toasts" aria-live="polite">
        {errors.map((e) => (
          <div key={e.id} className="toast">
            {e.text}
          </div>
        ))}
      </div>
    </>
  );
}
