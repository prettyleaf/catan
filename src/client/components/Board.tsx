import { memo, useMemo } from 'react';
import { TERRAIN_INFO } from '../../shared/content';
import { tileIncome } from '../../shared/game';
import { hexPoints, key, neighborKeys, parseKey, toPixel } from '../../shared/hex';
import type { EventId, Tile } from '../../shared/types';
import { BuildingArt, TERRAIN_FILL, TerrainArt } from '../icons';

const SIZE = 40;
// Edge i of a pointy-top hex (between corners i and i+1) faces this neighbour.
const EDGE_NEIGHBOR: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

function corner(cx: number, cy: number, size: number, i: number) {
  const a = (Math.PI / 180) * (60 * i - 30);
  return { x: cx + size * Math.cos(a), y: cy + size * Math.sin(a) };
}

interface BoardProps {
  tiles: Record<string, Tile>;
  colors: string[];
  event?: EventId | null;
  /** Current game turn, used to show active shields. */
  turn?: number;
  /** hex key -> highlight style ('target' | 'sea' | 'danger') */
  highlights?: Map<string, string>;
  selected?: string | null;
  onSelect?: (key: string | null) => void;
  mini?: boolean;
}

export const Board = memo(function Board({ tiles, colors, event = null, turn = 0, highlights, selected, onSelect, mini }: BoardProps) {
  const layout = useMemo(() => {
    const land = Object.entries(tiles);
    const sea = new Set<string>();
    for (const [k] of land) for (const n of neighborKeys(k)) if (!tiles[n]) sea.add(n);
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    const pos = new Map<string, { x: number; y: number }>();
    for (const k of [...land.map(([k]) => k), ...sea]) {
      const { q, r } = parseKey(k);
      const p = toPixel(q, r, SIZE);
      pos.set(k, p);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const pad = SIZE * 0.6;
    const viewBox = `${minX - SIZE - pad} ${minY - SIZE - pad} ${maxX - minX + 2 * (SIZE + pad)} ${maxY - minY + 2 * (SIZE + pad)}`;
    return { land, sea: [...sea], pos, viewBox };
  }, [tiles]);

  const { land, sea, pos, viewBox } = layout;

  return (
    <svg className={`board ${mini ? 'mini' : ''}`} viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
      <defs>
        {Object.entries(TERRAIN_FILL).map(([t, [a, b]]) => (
          <linearGradient key={t} id={`g-${t}`} x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor={b} />
            <stop offset="1" stopColor={a} />
          </linearGradient>
        ))}
      </defs>

      {/* sea ring */}
      <g className="sea">
        {sea.map((k) => {
          const p = pos.get(k)!;
          return <polygon key={k} points={hexPoints(p.x, p.y, SIZE)} />;
        })}
      </g>

      {/* terrain */}
      <g>
        {land.map(([k, t]) => {
          const p = pos.get(k)!;
          const clickable = !!onSelect && t.terrain !== 'lake';
          return (
            <g
              key={k}
              transform={`translate(${p.x} ${p.y})`}
              className={`tile ${clickable ? 'clickable' : ''}`}
              onClick={clickable ? () => onSelect!(selected === k ? null : k) : undefined}
            >
              <polygon className="hex" points={hexPoints(0, 0, SIZE)} fill={`url(#g-${t.terrain})`} />
              {t.owner !== null && (
                <polygon points={hexPoints(0, 0, SIZE)} fill={colors[t.owner]} opacity={0.2} />
              )}
              {!mini && <TerrainArt terrain={t.terrain} compact={!!t.building} />}
              {!mini && <Pips tile={t} event={event} />}
            </g>
          );
        })}
      </g>

      {/* territory borders */}
      <g className="borders" pointerEvents="none">
        {land.map(([k, t]) => {
          if (t.owner === null) return null;
          const p = pos.get(k)!;
          const { q, r } = parseKey(k);
          return EDGE_NEIGHBOR.map(([dq, dr], i) => {
            const n = tiles[key(q + dq, r + dr)];
            if (n && n.owner === t.owner) return null;
            const a = corner(p.x, p.y, SIZE * 0.87, i);
            const b = corner(p.x, p.y, SIZE * 0.87, i + 1);
            return (
              <g key={`${k}-${i}`}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#0b1118" strokeWidth={mini ? 6 : 7} strokeLinecap="round" />
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={colors[t.owner!]} strokeWidth={mini ? 4 : 4.5} strokeLinecap="round" />
              </g>
            );
          });
        })}
      </g>

      {/* buildings */}
      {!mini && (
        <g pointerEvents="none">
          {land.map(([k, t]) => {
            if (!t.building || t.owner === null) return null;
            const p = pos.get(k)!;
            const shielded = t.shield !== undefined && turn < t.shield;
            return (
              <g key={k}>
                <g transform={`translate(${p.x} ${p.y + 3}) scale(1.15)`}>
                  <BuildingArt building={t.building} color={colors[t.owner]} />
                </g>
                {shielded && (
                  <g transform={`translate(${p.x + 17} ${p.y - 6})`} className="shield-mark">
                    <title>Под щитом</title>
                    <path d="M0-8 7-5v5c0 5-3.5 8-7 9.5C-3.5 8-7 5-7 0v-5z" />
                  </g>
                )}
              </g>
            );
          })}
        </g>
      )}

      {/* highlights */}
      {!mini && (
        <g pointerEvents="none">
          {highlights &&
            [...highlights].map(([k, style]) => {
              const p = pos.get(k);
              if (!p) return null;
              return <polygon key={k} className={`hl ${style}`} points={hexPoints(p.x, p.y, SIZE * 0.8)} />;
            })}
          {selected && pos.get(selected) && (
            <polygon className="sel" points={hexPoints(pos.get(selected)!.x, pos.get(selected)!.y, SIZE * 0.93)} />
          )}
        </g>
      )}
    </svg>
  );
});

function Pips({ tile, event }: { tile: Tile; event: EventId | null }) {
  if (!TERRAIN_INFO[tile.terrain].produces) return null;
  const base = tile.yield;
  const owned = tile.owner !== null;
  // compare against an owned outpost so the pips show the event effect, not the building multiplier
  const probe = { ...tile, owner: 0, building: 'outpost' as const };
  const withEvent = tileIncome(probe, event);
  const zeroed = withEvent === 0;
  const bonus = Math.max(0, withEvent - base);
  const dots = base + bonus;
  const y = owned ? 27 : 22;
  return (
    <g className="pips">
      {Array.from({ length: dots }, (_, i) => {
        const x = (i - (dots - 1) / 2) * 7.5;
        const isBonus = i >= base;
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={2.9}
            className={zeroed ? 'pip off' : isBonus ? 'pip bonus' : 'pip'}
          />
        );
      })}
    </g>
  );
}
