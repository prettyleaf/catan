// End-to-end check against a running server.
// Start `npm run dev:server`, then: SERVER=ws://localhost:8787 npx vitest run test/server.integration.test.ts
import { describe, expect, it } from 'vitest';
import { canAfford, claimMode, outpostCost, setupTargets } from '../src/shared/game';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type ClientMsg, type RoomView, type ServerMsg } from '../src/shared/protocol';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const SERVER = env.SERVER;

class Client {
  ws!: WebSocket;
  room: RoomView | null = null;
  errors: ServerMsg[] = [];
  private waiters: (() => void)[] = [];

  constructor(
    public token: string,
    public name: string,
  ) {}

  connect(code: string, create: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`${SERVER}/room/${code}`);
      this.ws.onopen = () => {
        this.send({ type: 'hello', token: this.token, name: this.name, create });
        resolve();
      };
      this.ws.onerror = reject;
      this.ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data)) as ServerMsg;
        if (msg.type === 'room') this.room = msg.room;
        else this.errors.push(msg);
        this.waiters.splice(0).forEach((w) => w());
      };
    });
  }

  send(msg: ClientMsg) {
    this.ws.send(JSON.stringify(msg));
  }

  async until(pred: (c: Client) => boolean, ms = 3000) {
    const end = Date.now() + ms;
    while (!pred(this)) {
      if (Date.now() > end) throw new Error(`timeout waiting for ${this.name}`);
      await new Promise<void>((r) => {
        this.waiters.push(r);
        setTimeout(r, 100);
      });
    }
  }
}

const token = (i: number) => `test-token-${Date.now()}-${i}-xxxxxxxx`;

describe.skipIf(!SERVER)('server', () => {
  it('rejects unknown rooms', async () => {
    const c = new Client(token(9), 'Ghost');
    await c.connect('ZZZZZ', false);
    await c.until((x) => x.errors.some((e) => e.type === 'error' && e.fatal));
  });

  it('plays a game with three clients', async () => {
    const code = Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)]).join('');
    const [a, b, c] = [new Client(token(1), 'Аня'), new Client(token(2), 'Боря'), new Client(token(3), 'Вика')];
    await a.connect(code, true);
    await a.until((x) => !!x.room);
    await b.connect(code, false);
    await c.connect(code, false);
    await a.until((x) => x.room!.members.length === 3);
    expect(a.room!.members.find((m) => m.id === a.room!.you)!.isHost).toBe(true);

    // only the host can change settings
    b.send({ type: 'settings', settings: { mapId: 'twins' } });
    await b.until((x) => x.errors.length > 0);
    a.send({ type: 'settings', settings: { mapId: 'archipelago', target: 10 } });
    await c.until((x) => x.room!.settings.mapId === 'archipelago');

    a.send({ type: 'start' });
    const clients = [a, b, c];
    await Promise.all(clients.map((x) => x.until((y) => !!y.room?.game)));

    // nobody sees other hands
    for (const x of clients) {
      const g = x.room!.game!;
      g.players.forEach((p, i) => expect(p.hand === null).toBe(i !== x.room!.seat));
    }

    const bySeat = (seat: number) => clients.find((x) => x.room!.seat === seat)!;
    const version = () => a.room!.game!.log.length;

    // setup
    for (let i = 0; i < 6; i++) {
      const g = a.room!.game!;
      const cur = bySeat(g.current);
      const before = version();
      cur.send({ type: 'action', action: { t: 'place', key: setupTargets(cur.room!.game!, cur.room!.seat!)[0] } });
      await a.until(() => version() > before);
    }
    expect(a.room!.game!.phase.kind).toBe('main');

    // a few turns: claim when possible, then end turn
    for (let turn = 0; turn < 9; turn++) {
      const cur = bySeat(a.room!.game!.current);
      const g = cur.room!.game!;
      const seat = cur.room!.seat!;
      const hand = g.players[seat].hand!;
      const target = Object.keys(g.tiles).find((k) => claimMode(g, seat, k) === 'land');
      if (target && canAfford(hand, outpostCost(g, seat))) {
        const before = version();
        cur.send({ type: 'action', action: { t: 'claim', key: target } });
        await a.until(() => version() > before);
      }
      const prev = a.room!.game!.current;
      cur.send({ type: 'action', action: { t: 'endTurn' } });
      await a.until((x) => x.room!.game!.current !== prev);
    }

    // out-of-turn action is rejected
    const idle = clients.find((x) => x.room!.seat !== a.room!.game!.current)!;
    const errs = idle.errors.length;
    idle.send({ type: 'action', action: { t: 'endTurn' } });
    await idle.until((x) => x.errors.length > errs);

    // reconnect keeps the seat
    const seatB = b.room!.seat;
    b.ws.close();
    await a.until((x) => !x.room!.members.find((m) => m.name === 'Боря')!.online);
    const b2 = new Client(b.token, 'Боря');
    await b2.connect(code, false);
    await b2.until((x) => !!x.room);
    expect(b2.room!.seat).toBe(seatB);
    await a.until((x) => x.room!.members.find((m) => m.name === 'Боря')!.online);

    // host can skip a turn
    const prev = a.room!.game!.current;
    a.send({ type: 'skip' });
    await a.until((x) => x.room!.game!.current !== prev);

    // chat
    c.send({ type: 'chat', text: 'привет' });
    await a.until((x) => x.room!.chat.some((m) => m.text === 'привет'));

    // late joiner becomes a spectator
    const d = new Client(token(4), 'Гоша');
    await d.connect(code, false);
    await d.until((x) => !!x.room?.game);
    expect(d.room!.seat).toBeNull();
    expect(d.room!.game!.players.every((p) => p.hand === null)).toBe(true);

    for (const x of [a, b2, c, d]) x.ws.close();
  }, 30000);
});
