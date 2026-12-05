import {Icon, svgIcon, type GradientName} from '@ex-operato/design-kit';

export const Glyph = {
  bell: Icon.bell,
  plug: Icon.plug,
  shield: () => svgIcon(<path d="M12 3 5 6v5.5c0 4.6 3 8.2 7 9.5 4-1.3 7-4.9 7-9.5V6z" />),
  camera: () =>
    svgIcon(
      <>
        <rect x="3" y="7" width="13" height="10" rx="2" />
        <path d="m16 10.5 5-3v9l-5-3" />
      </>,
    ),
  sync: () =>
    svgIcon(
      <>
        <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
        <path d="M4 4v4h4" />
        <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
        <path d="M20 20v-4h-4" />
      </>,
    ),
  alert: () =>
    svgIcon(
      <>
        <path d="M12 4 2.8 19.5h18.4z" />
        <path d="M12 10v4" />
        <circle cx="12" cy="17" r="0.6" fill="currentColor" />
      </>,
    ),
};

export const TILE = {
  simplisafe: 'indigo',
  blink: 'cyan',
  bridge: 'graphite',
  sync: 'green',
  alert: 'red',
  notifications: 'red',
} as const satisfies Record<string, GradientName>;
