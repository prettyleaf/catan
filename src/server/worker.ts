import { isRoomCode } from '../shared/protocol';
import { Room } from './room';

export { Room };

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const match = url.pathname.match(/^\/room\/([A-Z]+)$/);
    if (match && isRoomCode(match[1])) {
      if (req.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected a WebSocket upgrade', { status: 426 });
      }
      // One Durable Object per room code: all players of a room talk to the same instance.
      const stub = env.ROOMS.get(env.ROOMS.idFromName(match[1]));
      return stub.fetch(req);
    }
    if (url.pathname === '/') {
      return new Response('Frontier game server is running', {
        headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' },
      });
    }
    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
