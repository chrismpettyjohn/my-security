import type {JSX} from 'solid-js';

const stroked = (d: JSX.Element, width = 2, cls?: string) => (
  <svg
    class={cls}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width={width}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {d}
  </svg>
);

export const Icon = {
  more: () =>
    stroked(
      <>
        <circle cx="5" cy="12" r="1" fill="currentColor" />
        <circle cx="12" cy="12" r="1" fill="currentColor" />
        <circle cx="19" cy="12" r="1" fill="currentColor" />
      </>,
      1.9,
    ),
  chevron: () => stroked(<path d="m9 6 6 6-6 6" />, 2.5, 'chev'),
  check: () => stroked(<path d="m5 12 5 5 9-10" />, 2.5, 'check'),
};

export const Glyph = {
  shield: () => stroked(<path d="M12 3 5 6v5.5c0 4.6 3 8.2 7 9.5 4-1.3 7-4.9 7-9.5V6z" />),
  camera: () =>
    stroked(
      <>
        <rect x="3" y="7" width="13" height="10" rx="2" />
        <path d="m16 10.5 5-3v9l-5-3" />
      </>,
    ),
  plug: () =>
    stroked(
      <>
        <path d="M9 3v5M15 3v5" />
        <path d="M6 8h12v3a6 6 0 0 1-12 0z" />
        <path d="M12 17v4" />
      </>,
    ),
  sync: () =>
    stroked(
      <>
        <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
        <path d="M4 4v4h4" />
        <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
        <path d="M20 20v-4h-4" />
      </>,
    ),
  alert: () =>
    stroked(
      <>
        <path d="M12 4 2.8 19.5h18.4z" />
        <path d="M12 10v4" />
        <circle cx="12" cy="17" r="0.6" fill="currentColor" />
      </>,
    ),
};

export const TILE = {
  simplisafe: 'linear-gradient(135deg,#7d7aff,#5856d6)',
  blink: 'linear-gradient(135deg,#7ad7ff,#32ade6)',
  bridge: 'linear-gradient(135deg,#a1a1a6,#636366)',
  sync: 'linear-gradient(135deg,#5de07a,#28b446)',
  alert: 'linear-gradient(135deg,#ff8a80,#ff3b30)',
} as const;

export function IconTile(p: {color: string; children: JSX.Element}) {
  return (
    <span class="icon-tile" style={{background: p.color}}>
      {p.children}
    </span>
  );
}
