import {
  BADGE_FAMILIES,
  BASE_STYLE,
  DEFAULT_BADGE_SET,
  DEFAULT_STYLE,
  sizesFor,
  STYLES,
  BADGE_LIST,
  isBadgeName,
  type BadgeSet,
  type Style,
  type Variant,
} from './layout.ts';

export interface IconRequest {
  kind: 'icon';
  style: Style;
  typeId: number;
  size: number;
  /** `icon` as is, or the type drawn as a blueprint original (`bpo`) or copy (`bpc`). */
  variant: Variant;
  /** Badge families to draw: the type's own badges of these families. */
  families: string[];
  /** Single badges to draw only if the type has them. */
  badges: string[];
  /** Badges to draw whatever the type is, in this order, after the type's own. */
  add: string[];
  badgeSet: BadgeSet;
}

export interface BadgeRequest {
  kind: 'badge';
  name: string;
  size: number;
  badgeSet: BadgeSet;
  /** Only the badge artwork itself, without the empty rest of the canvas. */
  crop: boolean;
}

export type Route =
  | IconRequest
  | BadgeRequest
  | { kind: 'type'; typeId: number }
  | { kind: 'info' }
  | { kind: 'build' }
  | { kind: 'badges' }
  | { kind: 'error'; status: number; message: string };

const ICON_PATH = /^\/(?:(old|new|bonus|clean)\/)?(\d{1,9})_(\d{1,4})(?:_(bpo|bpc))?\.png$/;
const BADGE_PATH = /^\/badges\/([a-z0-9-]{1,40})_(\d{1,4})\.png$/;
const TYPE_PATH = /^\/types\/(\d{1,9})\.json$/;
const MAX_TOKENS = 16;

const error = (status: number, message: string): Route => ({ kind: 'error', status, message });

/**
 * `overlays` is a comma-separated list of badge families (`meta`, `module`, `clone`) or single
 * badge names (`meta-t2`). Only badges the type really has are drawn. `none` or empty means nothing.
 */
const parseOverlays = (value: string): { families: string[]; badges: string[] } | string => {
  const families: string[] = [];
  const badges: string[] = [];
  const tokens = value.split(',');
  if (tokens.length > MAX_TOKENS) return 'Too many overlays';
  for (const raw of tokens) {
    const token = raw.trim().toLowerCase();
    if (!token || token === 'none') continue;
    if ((BADGE_FAMILIES as readonly string[]).includes(token)) {
      if (!families.includes(token)) families.push(token);
    } else if (isBadgeName(token)) {
      if (!badges.includes(token)) badges.push(token);
    } else {
      return `Unknown overlay "${token}". Use meta, module, clone, or one of: ${BADGE_LIST}`;
    }
  }
  return { families, badges };
};

/** `add` is a comma-separated list of single badge names, drawn in the order given. */
const parseAdd = (value: string): string[] | string => {
  const add: string[] = [];
  const tokens = value.split(',');
  if (tokens.length > MAX_TOKENS) return 'Too many badges';
  for (const raw of tokens) {
    const token = raw.trim().toLowerCase();
    if (!token || token === 'none') continue;
    if (!isBadgeName(token)) return `Unknown badge "${token}". Available: ${BADGE_LIST}`;
    if (!add.includes(token)) add.push(token);
  }
  return add;
};

const parseBadgeSet = (value: string | null): { set: BadgeSet } | { message: string } => {
  if (value === null) return { set: DEFAULT_BADGE_SET };
  if (value !== 'old' && value !== 'new') return { message: `Unknown badge set "${value}"` };
  return { set: value };
};

export function parseRoute(url: URL, maxSize?: string | number | null): Route {
  const sizes = sizesFor(maxSize);
  const path = url.pathname;
  if (path === '/' || path === '/openapi.json') return { kind: 'info' };
  if (path === '/build.json') return { kind: 'build' };
  if (path === '/badges.json') return { kind: 'badges' };

  const type = TYPE_PATH.exec(path);
  if (type) return { kind: 'type', typeId: Number(type[1]) };

  const badge = BADGE_PATH.exec(path);
  if (badge) {
    const name = badge[1];
    const size = Number(badge[2]);
    if (!isBadgeName(name)) return error(404, `Unknown badge "${name}". Available: ${BADGE_LIST}`);
    if (!sizes.includes(size)) {
      return error(400, `Unsupported size ${size}. Supported sizes: ${sizes.join(', ')}`);
    }
    const set = parseBadgeSet(url.searchParams.get('badges'));
    if ('message' in set) return error(400, set.message);
    const cropParam = url.searchParams.get('crop');
    if (cropParam !== null && !['', '1', 'true', '0', 'false'].includes(cropParam)) {
      return error(400, `Unknown crop value "${cropParam}". Use crop, crop=1 or crop=0`);
    }
    const crop = cropParam !== null && cropParam !== '0' && cropParam !== 'false';
    return { kind: 'badge', name, size, badgeSet: set.set, crop };
  }

  const match = ICON_PATH.exec(path);
  if (!match) return error(404, 'Not found');

  const style = (match[1] as Style | undefined) ?? DEFAULT_STYLE;
  const typeId = Number(match[2]);
  const size = Number(match[3]);
  const variant = (match[4] as Variant | undefined) ?? 'icon';
  if (typeId <= 0) return error(404, 'Not found');
  if (!sizes.includes(size)) {
    return error(400, `Unsupported size ${size}. Supported sizes: ${sizes.join(', ')}`);
  }
  if (!STYLES.includes(style)) return error(404, 'Not found');

  const overlays = url.searchParams.get('overlays');
  const addParam = url.searchParams.get('add');
  const badgeParam = url.searchParams.get('badges');
  let families: string[] = [];
  let badges: string[] = [];
  let add: string[] = [];

  if ((overlays !== null || addParam !== null) && style !== BASE_STYLE) {
    return error(400, `"overlays" and "add" are only supported on the ${BASE_STYLE} style`);
  }
  if (overlays !== null) {
    const parsed = parseOverlays(overlays);
    if (typeof parsed === 'string') return error(400, parsed);
    ({ families, badges } = parsed);
  }
  if (addParam !== null) {
    const parsed = parseAdd(addParam);
    if (typeof parsed === 'string') return error(400, parsed);
    add = parsed;
  }

  const parsedSet = parseBadgeSet(badgeParam);
  if ('message' in parsedSet) return error(400, parsedSet.message);
  const badgeSet = parsedSet.set;

  return { kind: 'icon', style, typeId, size, variant, families, badges, add, badgeSet };
}

/** Stable cache key. The order of `add` matters because later badges are drawn over earlier ones. */
export function cacheKeyFor(req: IconRequest, origin: string): string {
  const suffix = req.variant === 'icon' ? '' : `_${req.variant}`;
  const path = `${origin}/${req.style}/${req.typeId}_${req.size}${suffix}.png`;
  if (!req.families.length && !req.badges.length && !req.add.length) return path;
  const overlays = [...req.families.slice().sort(), ...req.badges.slice().sort()].join(',');
  return `${path}?overlays=${overlays}&add=${req.add.join(',')}&badges=${req.badgeSet}`;
}

export const badgeCacheKey = (req: BadgeRequest, origin: string): string =>
  `${origin}/badges/${req.name}_${req.size}.png?badges=${req.badgeSet}${req.crop ? '&crop=1' : ''}`;
