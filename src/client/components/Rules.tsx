import { useEffect, useState } from 'react';
import {
  BANK_RATE,
  CAPTURE_ADJACENT,
  COSTS,
  DEFAULT_TARGET,
  EVENTS,
  FINDS,
  LANDLORD_MIN,
  OBJECTIVES,
  RULES,
  SPECIALIST_HEXES,
  SPECIALIST_RATE,
  VP,
} from '../../shared/content';
import { ResIcon, ResList } from '../icons';

export function RulesButton({ className = 'btn ghost' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        Правила
      </button>
      {open && <RulesModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function RulesModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal rules" role="dialog" aria-modal="true" aria-label="Правила" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Закрыть">
          ×
        </button>
        <h2>Как играть</h2>

        <h3>Цель</h3>
        <p>
          Первым набрать нужное число очков (по умолчанию {DEFAULT_TARGET}). Побеждает тот, кто набрал их в свой ход —
          партия заканчивается сразу. Если очки (например, тайная цель) набрались в чужой ход, победа засчитывается в
          начале вашего следующего хода.
        </p>

        <h3>Земля</h3>
        <p>
          Поле состоит из гексов. Каждый гекс производит свой ресурс: лес — <ResIcon r="wood" /> дерево, поля —{' '}
          <ResIcon r="grain" /> зерно, скалы — <ResIcon r="stone" /> камень, копи — <ResIcon r="crystal" /> кристаллы.
          Точки внизу гекса показывают, сколько он даёт за ход. Руины ничего не производят, зато первый, кто их займёт,
          находит реликвию (+{VP.relic} очко).
        </p>

        <h3>Начало</h3>
        <p>
          Игроки по очереди ставят <b>столицу</b> (не вплотную к чужой земле), затем в обратном порядке — <b>заставу</b>{' '}
          рядом со столицей.
        </p>

        <h3>Ход</h3>
        <p>
          В начале своего хода вы получаете ресурсы со всех своих гексов. Затем в любом порядке и сколько угодно раз
          можно:
        </p>
        <ul>
          <li>
            <b>Поставить заставу</b> на свободный гекс рядом со своей землёй — <ResList res={COSTS.outpost} />. Цена растёт
            вместе с территорией: +1 ресурс за каждые {RULES.escalateEvery} ваших гекса сверх первых двух.
          </li>
          <li>
            <b>Морская экспедиция</b>: если у вас есть гекс на побережье, можно занять любой свободный прибрежный гекс на
            карте — <ResList res={COSTS.expedition} /> (тоже дорожает).
          </li>
          <li>
            <b>Укрепить</b> заставу в крепость — <ResList res={COSTS.fort} />. Крепость даёт вдвое больше ресурсов, 2 очка и
            не может быть захвачена.
          </li>
          <li>
            <b>Захватить</b> чужую заставу, если рядом с ней не меньше {CAPTURE_ADJACENT} ваших гексов —{' '}
            <ResList res={COSTS.capture} />. Столицы и крепости захватить нельзя.
          </li>
          <li>
            <b>Выполнить заказ</b> (не больше одного за ход): отдайте ресурсы с карточки и получите её очки.
          </li>
          <li>
            <b>Купить находку</b> — <ResList res={COSTS.find} />. Это тайная карта с особым эффектом, её можно сыграть в
            любой свой ход, в том числе сразу.
          </li>
          <li>
            <b>Торговать</b> с игроками: предложите обмен, кто-то соглашается, вы выбираете с кем меняться.
          </li>
          <li>
            <b>Обменять с банком</b> {BANK_RATE}:1. Если у вас {SPECIALIST_HEXES}+ гекса одного типа, их ресурс идёт{' '}
            {SPECIALIST_RATE}:1.
          </li>
        </ul>

        <h3>Очки</h3>
        <p>
          Застава — {VP.outpost}, столица и крепость — по {VP.capital}, реликвия — {VP.relic}, заказы — по числу на
          карточке, титул «Владыка земель» — {VP.landlord}, выполненная тайная цель — {VP.objective}.
        </p>

        <h3>Тайная цель</h3>
        <p>
          В начале каждый получает секретную цель. Пока она выполнена, она даёт +{VP.objective} очка, но другие игроки
          этих очков не видят — цели раскрываются в конце партии. Возможные цели:
        </p>
        <ul>
          {Object.entries(OBJECTIVES).map(([id, o]) => (
            <li key={id}>
              <b>{o.name}.</b> {o.text}.
            </li>
          ))}
        </ul>

        <h3>Владыка земель</h3>
        <p>
          Первый, у кого {LANDLORD_MIN}+ гексов, получает титул (+{VP.landlord} очка). Его забирает тот, у кого гексов
          становится строго больше. При равенстве титул остаётся у владельца.
        </p>

        <h3>Находки</h3>
        <ul>
          {Object.entries(FINDS).map(([id, f]) => (
            <li key={id}>
              <b>{f.name}.</b> {f.text}
            </li>
          ))}
        </ul>

        <h3>События</h3>
        <p>Каждый раунд открывается событие, которое действует до конца раунда:</p>
        <ul className="events-list">
          {Object.entries(EVENTS).map(([id, e]) => (
            <li key={id}>
              <b className={`tone-${e.tone}`}>{e.name}.</b> {e.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
