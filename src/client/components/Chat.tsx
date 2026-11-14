import { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../shared/protocol';
import type { RoomConnection } from '../net';

export function Chat({ room, conn }: { room: RoomView; conn: RoomConnection }) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [room.chat.length]);

  return (
    <div className="chat">
      <div className="chat-list" ref={listRef}>
        {room.chat.length === 0 && <p className="muted small">Сообщений пока нет.</p>}
        {room.chat.map((m) => (
          <p key={m.id} className="chat-msg">
            <b style={{ color: m.color }}>{m.name}:</b> {m.text}
          </p>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          conn.send({ type: 'chat', text });
          setText('');
        }}
      >
        <input value={text} maxLength={300} placeholder="Написать…" onChange={(e) => setText(e.target.value)} aria-label="Сообщение" />
        <button className="btn tiny" disabled={!text.trim()}>
          ↵
        </button>
      </form>
    </div>
  );
}
