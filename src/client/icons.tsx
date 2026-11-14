import type { ReactNode } from 'react';
import { RESOURCE_NAMES } from '../shared/content';
import { RESOURCES, type Building, type ResMap, type Resource, type Terrain } from '../shared/types';

export const RES_COLOR: Record<Resource, string> = {
  wood: '#67c27a',
  grain: '#f2c14e',
  stone: '#aab4c3',
  crystal: '#b794ff',
};

const RES_PATH: Record<Resource, ReactNode> = {
  wood: <path d="M12 2 5 11h3l-4 6h7v5h2v-5h7l-4-6h3z" />,
  grain: (
    <g>
      <path d="M12 22V5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {[7, 11, 15].map((y) => (
        <g key={y}>
          <ellipse cx="9.2" cy={y} rx="2.6" ry="1.5" transform={`rotate(-35 9.2 ${y})`} />
          <ellipse cx="14.8" cy={y} rx="2.6" ry="1.5" transform={`rotate(35 14.8 ${y})`} />
        </g>
      ))}
      <ellipse cx="12" cy="3.6" rx="1.4" ry="2.2" />
    </g>
  ),
  stone: (
    <g>
      <path d="M2.5 19 6.5 9.5 11.5 6l6 3 4 10z" />
      <path d="M6.5 9.5 10 13l1.5-7M10 13l7.5-4M10 13l-3 6m3-6 6 6" stroke="rgba(0,0,0,.35)" strokeWidth="1" fill="none" />
    </g>
  ),
  crystal: (
    <g>
      <path d="M12 2.5 19.5 9 12 21.5 4.5 9z" />
      <path d="M4.5 9h15M12 2.5 9 9l3 12.5L15 9z" stroke="rgba(0,0,0,.3)" strokeWidth="1" fill="none" />
    </g>
  ),
};

export function ResIcon({ r, size = 18 }: { r: Resource; size?: number }) {
  return (
    <svg
      className="res-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={RES_COLOR[r]}
      style={{ color: RES_COLOR[r] }}
      aria-label={RESOURCE_NAMES[r]}
      role="img"
    >
      {RES_PATH[r]}
    </svg>
  );
}

/** Inline list of resource amounts, e.g. cost badges. */
export function ResList({
  res,
  hand,
  size = 16,
  empty = '—',
}: {
  res: Partial<ResMap>;
  hand?: ResMap | null;
  size?: number;
  empty?: string;
}) {
  const items = RESOURCES.filter((r) => (res[r] ?? 0) > 0);
  if (!items.length) return <span className="muted">{empty}</span>;
  return (
    <span className="res-list">
      {items.map((r) => (
        <span key={r} className={`res-chip ${hand && hand[r] < (res[r] ?? 0) ? 'short' : ''}`}>
          <ResIcon r={r} size={size} />
          <b className="num">{res[r]}</b>
        </span>
      ))}
    </span>
  );
}

// ------------------------------------------------------------- board art

export const TERRAIN_FILL: Record<Terrain, [string, string]> = {
  forest: ['#2b6a3d', '#3d8a52'],
  fields: ['#c49a2f', '#e3bf57'],
  rocks: ['#6f7782', '#949ca7'],
  mine: ['#46397a', '#6a58a8'],
  ruins: ['#9c8763', '#bba783'],
  lake: ['#235780', '#2c6893'],
};

/** Terrain decoration drawn around (0,0) in a hex of radius ~40. */
export function TerrainArt({ terrain, compact }: { terrain: Terrain; compact: boolean }) {
  const s = compact ? 0.55 : 1;
  const ty = compact ? -19 : -5;
  let art: ReactNode = null;
  switch (terrain) {
    case 'forest':
      art = (
        <g fill="#1d4d2b" stroke="#16391f" strokeWidth="0.6">
          {[
            [-11, 4, 0.85],
            [11, 4, 0.85],
            [0, -1, 1.1],
          ].map(([x, y, k], i) => (
            <path key={i} transform={`translate(${x} ${y}) scale(${k})`} d="M0-13-7-2h3l-5 7h18l-5-7h3z M-1.3 5h2.6v4h-2.6z" />
          ))}
        </g>
      );
      break;
    case 'fields':
      art = (
        <g stroke="#9c7a1f" strokeWidth="1.6" fill="none" strokeLinecap="round">
          {[-12, -4, 4, 12].map((x) => (
            <g key={x}>
              <path d={`M${x} 10 Q${x + 1} 0 ${x - 1} -10`} />
              <path d={`M${x - 0.5} -5 l-3 -3 M${x} 0 l-3 -3 M${x - 0.5} -5 l3 -3 M${x} 0 l3 -3`} />
            </g>
          ))}
        </g>
      );
      break;
    case 'rocks':
      art = (
        <g>
          <path d="M-18 10-6-12 3 2 8-6 19 10z" fill="#565d67" />
          <path d="M-6-12-10-5-6-7-3-4zM8-6 5-1 8-3 11-1z" fill="#e8edf3" />
        </g>
      );
      break;
    case 'mine':
      art = (
        <g stroke="#2a1f52" strokeWidth="0.8">
          <path d="M-4 10-9-4-4-14 1-4z" fill="#c4a7ff" />
          <path d="M5 10 1 0 6-8 10 0z" fill="#9a7cf0" />
          <path d="M-12 10-15 2-11-4-8 2z" fill="#a98cf7" />
        </g>
      );
      break;
    case 'ruins':
      art = (
        <g fill="#e6dcc6" stroke="#6b5a3c" strokeWidth="0.8">
          <rect x="-14" y="-8" width="5" height="18" />
          <rect x="-3" y="-12" width="5" height="22" />
          <path d="M8 10V-2l5 3v9z" />
          <rect x="-17" y="9" width="34" height="3" />
        </g>
      );
      break;
    case 'lake':
      art = (
        <g stroke="#6fb0de" strokeWidth="1.4" fill="none" opacity="0.7" strokeLinecap="round">
          <path d="M-12-3q3-3 6 0t6 0 6 0M-8 5q3-3 6 0t6 0 6 0" />
        </g>
      );
      break;
  }
  return <g transform={`translate(0 ${ty}) scale(${s})`}>{art}</g>;
}

export function BuildingArt({ building, color }: { building: Building; color: string }) {
  const stroke = '#0b1118';
  switch (building) {
    case 'outpost':
      return (
        <g stroke={stroke} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M-9 3 0-7l9 10v8H-9z" fill={color} />
          <path d="M-2.5 11V5h5v6" fill="rgba(0,0,0,.35)" />
        </g>
      );
    case 'fort':
      return (
        <g stroke={stroke} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M-10 12V-4h3.5v-4H-3v4h6v-4h3.5v4H10v16z" fill={color} />
          <path d="M-3 12V5a3 3 0 0 1 6 0v7" fill="rgba(0,0,0,.35)" />
        </g>
      );
    case 'capital':
      return (
        <g stroke={stroke} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M0-9V-19" fill="none" />
          <path d="M0-19l8 3-8 3z" fill={color} />
          <path d="M-13 12V-2h3v-3h3v3h3v-7h8v7h3v-3h3v3h3v14z" fill={color} />
          <path d="M-3 12V6a3 3 0 0 1 6 0v6" fill="rgba(0,0,0,.35)" />
        </g>
      );
  }
}

export function Crown({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#e9b949" aria-label="Хост" role="img">
      <path d="M3 18 2 7l5.5 4L12 4l4.5 7L22 7l-1 11z" />
    </svg>
  );
}
