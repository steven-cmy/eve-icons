import {
  BADGE_FAMILIES,
  BASE_STYLE,
  DEFAULT_BADGE_SET,
  DEFAULT_STYLE,
  SIZES,
  STYLES,
  isBadgeName,
  type BadgeSet,
  type Style,
} from './layout.ts';

export interface IconRequest {
  kind: 'icon';
  style: Style;
  typeId: number;
  size: number;
  /** Blueprint-copy variant. */
  bpc: boolean;
  /** Badge names to draw on the clean base icon; empty for a plain preset. */
  badges: string[];
  /** Badge families to draw (resolved against the type's badge list). */
  families: string[];
  badgeSet: BadgeSet;
}

export type Route =
  | IconRequest
  | { kind: 'type'; typeId: number }
  | { kind: 'info' }
  | { kind: 'build' }
  | { kind: 'error'; status: number; message: string };

const ICON_PATH = /^\/(?:(old|new|bonus|clean)\/)?(\d{1,9})_(\d{1,4})(_bpc)?\.png$/;
const TYPE_PATH = /^\/types\/(\d{1,9})\.json$/;

const error = (status: number, message: string): Route => ({ kind: 'error', status, message });

/**
 * `overlays` is a comma-separated list of badge families (`meta`, `module`, `clone`) or single
 * badge names (`meta-t2`). `none` or empty means no badges.
 */
const parseOverlays = (value: string): { families: string[]; badges: string[] } | string => {
  const families: string[] = [];
  const badges: string[] = [];
  for (const raw of value.split(',')) {
    const token = raw.trim().toLowerCase();
    if (!token || token === 'none') continue;
    if ((BADGE_FAMILIES as readonly string[]).includes(token)) {
      if (!families.includes(token)) families.push(token);
    } else if (isBadgeName(token)) {
      if (!badges.includes(token)) badges.push(token);
    } else {
      return `Unknown overlay "${token}"`;
    }
  }
  return { families, badges };
};

export function parseRoute(url: URL): Route {
  const path = url.pathname;
  if (path === '/') return { kind: 'info' };
  if (path === '/build.json') return { kind: 'build' };

  const type = TYPE_PATH.exec(path);
  if (type) return { kind: 'type', typeId: Number(type[1]) };

  const match = ICON_PATH.exec(path);
  if (!match) return error(404, 'Not found');

  const style = (match[1] as Style | undefined) ?? DEFAULT_STYLE;
  const typeId = Number(match[2]);
  const size = Number(match[3]);
  if (typeId <= 0) return error(404, 'Not found');
  if (!(SIZES as readonly number[]).includes(size)) {
    return error(400, `Unsupported size ${size}. Supported sizes: ${SIZES.join(', ')}`);
  }
  if (!STYLES.includes(style)) return error(404, 'Not found');

  const overlays = url.searchParams.get('overlays');
  const badgeParam = url.searchParams.get('badges');
  let families: string[] = [];
  let badges: string[] = [];
  if (overlays !== null) {
    if (style !== BASE_STYLE) return error(400, `"overlays" is only supported on the ${BASE_STYLE} style`);
    const parsed = parseOverlays(overlays);
    if (typeof parsed === 'string') return error(400, parsed);
    ({ families, badges } = parsed);
  }

  let badgeSet = DEFAULT_BADGE_SET;
  if (badgeParam !== null) {
    if (badgeParam !== 'old' && badgeParam !== 'new') return error(400, `Unknown badge set "${badgeParam}"`);
    badgeSet = badgeParam;
  }

  return { kind: 'icon', style, typeId, size, bpc: Boolean(match[4]), badges, families, badgeSet };
}

/** Stable cache key: parameters sorted and defaults dropped. */
export function cacheKeyFor(req: IconRequest, origin: string): string {
  const path = `${origin}/${req.style}/${req.typeId}_${req.size}${req.bpc ? '_bpc' : ''}.png`;
  if (!req.badges.length && !req.families.length) return path;
  const overlays = [...req.families.slice().sort(), ...req.badges.slice().sort()].join(',');
  return `${path}?overlays=${overlays}&badges=${req.badgeSet}`;
}
