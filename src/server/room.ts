import { DurableObject } from 'cloudflare:workers';
import { DEFAULT_TARGET, MAX_PLAYERS, MAX_TARGET, MIN_TARGET, PLAYER_COLORS } from '../shared/content';
import { applyAction, createGame, skipTurn, toView } from '../shared/game';
import { MAPS } from '../shared/maps';
import type { ChatMessage, ClientMsg, RoomSettings, RoomView, ServerMsg } from '../shared/protocol';
import type { GameState } from '../shared/types';
import type { Env } from './worker';

interface Member {
  id: string;
  /** Secret that identifies a browser across reconnects. Never sent to other clients. */
  token: string;
  name: string;
  color: string;
  spectator: boolean;
}

interface RoomData {
  code: string;
  hostId: string | null;
  members: Member[];
  settings: RoomSettings;
  game: GameState | null;
  chat: ChatMessage[];
}

interface Attachment {
  memberId: string | null;
}

class RoomError extends Error {}
const fail = (msg: string): never => {
  throw new RoomError(msg);
};

const IDLE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_MEMBERS = 24;

function randomId(len = 10): string {
  const abc = 'abcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

function cleanName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 20) : '';
  return name || 'Игрок';
}

export class Room extends DurableObject<Env> {
  private data: RoomData = {
    code: '',
    hostId: null,
    members: [],
    settings: { mapId: 'continent', target: DEFAULT_TARGET },
    game: null,
    chat: [],
  };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<RoomData>('room');
      if (stored) this.data = stored;
    });
  }

  async fetch(req: Request): Promise<Response> {
    if (!this.data.code) this.data.code = new URL(req.url).pathname.split('/').pop() ?? '';
    const { 0: client, 1: server } = new WebSocketPair();
    // Hibernatable sockets: the object can sleep between messages, which keeps it on the free tier.
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ memberId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 8000) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      if (msg.type === 'hello') {
        this.hello(ws, msg);
        if (this.data.members.length === 0) return; // unknown room: nothing to persist
      } else {
        const { memberId } = (ws.deserializeAttachment() ?? {}) as Attachment;
        const member = this.data.members.find((m) => m.id === memberId);
        if (!member) return this.send(ws, { type: 'error', message: 'Вы не в комнате', fatal: true });
        this.handle(ws, member, msg);
      }
    } catch (e) {
      if (e instanceof RoomError) return this.send(ws, { type: 'error', message: e.message });
      console.error(e);
      return this.send(ws, { type: 'error', message: 'Ошибка сервера' });
    }
    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws: WebSocket) {
    this.onDisconnect(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.onDisconnect(ws);
  }

  async alarm() {
    if (this.openSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_TTL_MS);
      return;
    }
    // Room unused for two weeks: free the storage.
    await this.ctx.storage.deleteAll();
  }

  // ---------------------------------------------------------------- handlers

  private hello(ws: WebSocket, msg: Extract<ClientMsg, { type: 'hello' }>) {
    const token = typeof msg.token === 'string' ? msg.token : '';
    if (token.length < 16 || token.length > 64) fail('Некорректный токен');
    let member = this.data.members.find((m) => m.token === token);
    if (!member) {
      if (this.data.members.length === 0 && !msg.create) {
        this.send(ws, { type: 'error', message: 'Комната не найдена. Проверьте код.', fatal: true });
        ws.close(4004, 'not found');
        return;
      }
      if (this.data.members.length >= MAX_MEMBERS) fail('Комната переполнена');
      const players = this.data.members.filter((m) => !m.spectator);
      member = {
        id: randomId(),
        token,
        name: cleanName(msg.name),
        color: this.freeColor(),
        spectator: this.data.game !== null || players.length >= MAX_PLAYERS,
      };
      this.data.members.push(member);
    } else if (!this.data.game) {
      member.name = cleanName(msg.name);
    }
    if (!this.data.hostId || !this.data.members.some((m) => m.id === this.data.hostId)) {
      this.data.hostId = member.id;
    }
    ws.serializeAttachment({ memberId: member.id } satisfies Attachment);
  }

  private handle(ws: WebSocket, me: Member, msg: ClientMsg) {
    const isHost = this.data.hostId === me.id;
    const host = () => {
      if (!isHost) fail('Только хост может это сделать');
    };
    const lobby = () => {
      if (this.data.game) fail('Игра уже идёт');
    };

    switch (msg.type) {
      case 'setName': {
        me.name = cleanName(msg.name);
        const p = this.data.game?.players.find((pl) => pl.id === me.id);
        if (p) p.name = me.name;
        return;
      }
      case 'setColor': {
        lobby();
        if (!PLAYER_COLORS.includes(msg.color)) fail('Нет такого цвета');
        if (this.data.members.some((m) => m.id !== me.id && !m.spectator && m.color === msg.color)) {
          fail('Цвет уже занят');
        }
        me.color = msg.color;
        return;
      }
      case 'settings': {
        host();
        lobby();
        const { mapId, target } = msg.settings ?? {};
        if (mapId !== undefined) {
          if (!MAPS[mapId]) fail('Нет такой карты');
          this.data.settings.mapId = mapId;
        }
        if (target !== undefined) {
          if (!Number.isInteger(target) || target < MIN_TARGET || target > MAX_TARGET) fail('Некорректная цель');
          this.data.settings.target = target;
        }
        return;
      }
      case 'kick': {
        host();
        if (msg.id === me.id) fail('Нельзя выгнать себя');
        if (this.data.game?.players.some((p) => p.id === msg.id)) fail('Нельзя выгнать участника идущей игры');
        this.data.members = this.data.members.filter((m) => m.id !== msg.id);
        for (const sock of this.socketsOf(msg.id)) {
          this.send(sock, { type: 'error', message: 'Хост удалил вас из комнаты', fatal: true });
          sock.close(4003, 'kicked');
        }
        return;
      }
      case 'start': {
        host();
        lobby();
        const players = this.data.members.filter((m) => !m.spectator).slice(0, MAX_PLAYERS);
        if (players.length < 1) fail('Нет игроков');
        this.data.game = createGame({
          players: players.map((m) => ({ id: m.id, name: m.name, color: m.color })),
          mapId: this.data.settings.mapId,
          target: this.data.settings.target,
          seed: crypto.getRandomValues(new Uint32Array(1))[0],
        });
        return;
      }
      case 'backToLobby': {
        host();
        this.data.game = null;
        // Spectators get a seat at the table for the next game if there is room.
        let seats = this.data.members.filter((m) => !m.spectator).length;
        for (const m of this.data.members) {
          if (m.spectator && seats < MAX_PLAYERS) {
            m.spectator = false;
            if (this.data.members.some((o) => o !== m && !o.spectator && o.color === m.color)) m.color = this.freeColor();
            seats++;
          }
        }
        return;
      }
      case 'skip': {
        host();
        const game = this.data.game;
        if (!game || game.phase.kind === 'ended') return fail('Нечего пропускать');
        this.data.game = skipTurn(game);
        return;
      }
      case 'chat': {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 300) : '';
        if (!text) return;
        this.data.chat.push({ id: randomId(6), name: me.name, color: me.color, text, at: Date.now() });
        if (this.data.chat.length > 60) this.data.chat.splice(0, this.data.chat.length - 60);
        return;
      }
      case 'action': {
        const game = this.data.game ?? fail('Игра не началась');
        const seat = game.players.findIndex((p) => p.id === me.id);
        if (seat < 0) fail('Вы зритель в этой игре');
        const res = applyAction(game, seat, msg.action);
        if (!res.ok) fail(res.error);
        else this.data.game = res.state;
        return;
      }
      default:
        this.send(ws, { type: 'error', message: 'Неизвестная команда' });
    }
  }

  private onDisconnect(ws: WebSocket) {
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    // If the host left, hand the role to someone who is still here so the game never gets stuck.
    const online = new Set(this.onlineIds(ws));
    if (this.data.hostId && !online.has(this.data.hostId)) {
      const next =
        this.data.members.find((m) => online.has(m.id) && !m.spectator) ??
        this.data.members.find((m) => online.has(m.id));
      if (next) {
        this.data.hostId = next.id;
        void this.save();
      }
    }
    this.broadcast(ws);
  }

  // ---------------------------------------------------------------- plumbing

  private freeColor(): string {
    const used = new Set(this.data.members.filter((m) => !m.spectator).map((m) => m.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
  }

  private openSockets(exclude?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((s) => s !== exclude && s.readyState === WebSocket.OPEN);
  }

  private socketsOf(memberId: string): WebSocket[] {
    return this.openSockets().filter((s) => (s.deserializeAttachment() as Attachment | null)?.memberId === memberId);
  }

  private onlineIds(exclude?: WebSocket): string[] {
    return this.openSockets(exclude)
      .map((s) => (s.deserializeAttachment() as Attachment | null)?.memberId)
      .filter((id): id is string => !!id);
  }

  private async save() {
    await this.ctx.storage.put('room', this.data);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_TTL_MS);
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket went away */
    }
  }

  private broadcast(exclude?: WebSocket) {
    const online = new Set(this.onlineIds(exclude));
    for (const ws of this.openSockets(exclude)) {
      const { memberId } = (ws.deserializeAttachment() ?? {}) as Attachment;
      if (!memberId) continue;
      this.send(ws, { type: 'room', room: this.view(memberId, online) });
    }
  }

  private view(memberId: string, online: Set<string>): RoomView {
    const game = this.data.game;
    const seatIdx = game ? game.players.findIndex((p) => p.id === memberId) : -1;
    const seat = seatIdx >= 0 ? seatIdx : null;
    return {
      code: this.data.code,
      you: memberId,
      members: this.data.members.map((m) => ({
        id: m.id,
        name: m.name,
        color: m.color,
        online: online.has(m.id),
        isHost: m.id === this.data.hostId,
        spectator: m.spectator,
      })),
      settings: this.data.settings,
      seat,
      game: game ? toView(game, seat) : null,
      chat: this.data.chat,
    };
  }
}
