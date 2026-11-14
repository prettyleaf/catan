import { useMemo, useState } from 'react';
import { MAPS } from '../../shared/maps';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, isRoomCode } from '../../shared/protocol';
import { Rng } from '../../shared/rng';
import { getName, saveName } from '../identity';
import { Board } from './Board';
import { RulesButton } from './Rules';

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return [...bytes].map((b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}

export function Home({ onOpen }: { onOpen: (code: string, isNew: boolean) => void }) {
  const [name, setName] = useState(getName());
  const [code, setCode] = useState('');
  const hero = useMemo(() => MAPS.archipelago.generate(4, new Rng(7)), []);
  const cleanCode = code.trim().toUpperCase();
  const nameOk = name.trim().length > 0;

  const go = (c: string, isNew: boolean) => {
    saveName(name.trim());
    onOpen(c, isNew);
  };

  return (
    <div className="home">
      <div className="home-hero" aria-hidden>
        <Board tiles={hero} colors={[]} mini />
      </div>
      <main className="home-card">
        <h1 className="title">Фронтир</h1>
        <p className="tagline">
          Делите новые земли, торгуйтесь с соседями и выполняйте заказы. От 2 до 8 игроков, прямо в браузере.
        </p>

        <label className="field">
          <span>Ваше имя</span>
          <input
            value={name}
            maxLength={20}
            placeholder="Например, Ваня"
            onChange={(e) => setName(e.target.value)}
            autoFocus={!name}
          />
        </label>

        <button className="btn primary big" disabled={!nameOk} onClick={() => go(newCode(), true)}>
          Создать комнату
        </button>

        <div className="divider">
          <span>или войти по коду</span>
        </div>

        <form
          className="join-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (nameOk && isRoomCode(cleanCode)) go(cleanCode, false);
          }}
        >
          <input
            className="code-input"
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            placeholder="ABCDE"
            onChange={(e) => setCode(e.target.value.replace(/[^a-z]/gi, ''))}
            aria-label="Код комнаты"
          />
          <button className="btn" type="submit" disabled={!nameOk || !isRoomCode(cleanCode)}>
            Войти
          </button>
        </form>
        {!nameOk && <p className="hint">Сначала введите имя.</p>}

        <div className="home-foot">
          <RulesButton />
        </div>
      </main>
    </div>
  );
}
