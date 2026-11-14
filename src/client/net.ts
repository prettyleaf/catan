import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMsg, RoomView, ServerMsg } from '../shared/protocol';
import type { Action } from '../shared/types';
import { SERVER_URL } from './config';
import { getName, getToken } from './identity';

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'fatal';

export interface RoomConnection {
  room: RoomView | null;
  status: ConnStatus;
  fatal: string | null;
  errors: { id: number; text: string }[];
  send: (msg: ClientMsg) => void;
  act: (action: Action) => void;
}

let errorSeq = 0;

export function useRoom(code: string, create: boolean): RoomConnection {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<ConnStatus>('connecting');
  const [fatal, setFatal] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ id: number; text: string }[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!SERVER_URL) {
      setFatal('Адрес игрового сервера не настроен (VITE_SERVER_URL).');
      setStatus('fatal');
      return;
    }
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isFirst = create;

    const connect = () => {
      const ws = new WebSocket(`${SERVER_URL}/room/${code}`);
      wsRef.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setStatus('open');
        ws.send(JSON.stringify({ type: 'hello', token: getToken(), name: getName(), create: isFirst } satisfies ClientMsg));
        isFirst = false;
      };
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data as string) as ServerMsg;
        if (msg.type === 'room') setRoom(msg.room);
        else if (msg.type === 'error') {
          if (msg.fatal) {
            stopped = true;
            setFatal(msg.message);
            setStatus('fatal');
          } else {
            const id = ++errorSeq;
            setErrors((e) => [...e.slice(-2), { id, text: msg.message }]);
            setTimeout(() => setErrors((e) => e.filter((x) => x.id !== id)), 3500);
          }
        }
      };
      ws.onclose = () => {
        if (stopped) return;
        setStatus('reconnecting');
        const delay = Math.min(8000, 500 * 2 ** attempt++);
        timer = setTimeout(connect, delay);
      };
    };
    connect();

    const onVisible = () => {
      // Phones kill sockets in the background; reconnect right away when the tab comes back.
      if (document.visibilityState === 'visible' && wsRef.current?.readyState === WebSocket.CLOSED && !stopped) {
        clearTimeout(timer);
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      wsRef.current?.close();
    };
  }, [code, create]);

  const send = useCallback((msg: ClientMsg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  const act = useCallback((action: Action) => send({ type: 'action', action }), [send]);

  return { room, status, fatal, errors, send, act };
}
