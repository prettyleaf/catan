import type { Action, GameView } from './types';

export interface MemberView {
  id: string;
  name: string;
  color: string;
  online: boolean;
  isHost: boolean;
  spectator: boolean;
}

export interface RoomSettings {
  mapId: string;
  target: number;
}

export interface ChatMessage {
  id: string;
  name: string;
  color: string;
  text: string;
  at: number;
}

export interface RoomView {
  code: string;
  you: string; // your member id
  members: MemberView[];
  settings: RoomSettings;
  /** Seat of `you` in the game, or null for spectators / lobby. */
  seat: number | null;
  game: GameView | null;
  chat: ChatMessage[];
}

export type ClientMsg =
  | { type: 'hello'; token: string; name: string; create: boolean }
  | { type: 'setName'; name: string }
  | { type: 'setColor'; color: string }
  | { type: 'settings'; settings: Partial<RoomSettings> }
  | { type: 'kick'; id: string }
  | { type: 'start' }
  | { type: 'backToLobby' }
  | { type: 'skip' }
  | { type: 'chat'; text: string }
  | { type: 'action'; action: Action };

export type ServerMsg =
  | { type: 'room'; room: RoomView }
  | { type: 'error'; message: string; fatal?: boolean };

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;
export const isRoomCode = (s: string) => new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`).test(s);
