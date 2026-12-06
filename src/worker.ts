import { composeBadge, composeBlueprint, composeIcon, resizeIcon, selectBadges, type Badge } from './compose.ts';
import {
  BASE_STYLE,
  BUILD_KEY,
  NATIVE_SIZE,
  STYLES,
  STYLE_RECIPES,
  assetKey,
  BADGE_CATALOG,
  BADGE_LIST,
  badgeKey,
  blobKey,
  shardKey,
  type BadgeSet,
  type Shard,
  type TypeEntry,
  type Variant,
} from './layout.ts';
import { buildOpenApi } from './openapi.ts';
import { badgeCacheKey, cacheKeyFor, parseRoute, type BadgeRequest, type IconRequest } from './route.ts';

/** The subset of an R2 bucket the Worker needs; lets tests supply an in-memory store. */
export interface ObjectStore {
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
}

export interface Env {
  BUCKET: ObjectStore;
}

export interface CacheLike {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

export interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

// Icons only change with a game patch, so browsers may keep them for a day.
const CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';
const SHARD_TTL_MS = 5 * 60 * 1000;
const shardCache = new Map<string, { at: number; shard: Shard | null }>();

const baseHeaders = (extra: Record<string, string> = {}): Headers =>
  new Headers({ 'access-control-allow-origin': '*', ...extra });

const text = (status: number, message: string): Response =>
  new Response(message + '\n', { status, headers: baseHeaders({ 'content-type': 'text/plain; charset=utf-8' }) });

const png = (bytes: Uint8Array, etag?: string): Response =>
  new Response(bytes as BodyInit, {
    headers: baseHeaders({
      'content-type': 'image/png',
      'cache-control': CACHE_CONTROL,
      ...(etag ? { etag: `"${etag}"` } : {}),
    }),
  });

async function getBytes(store: ObjectStore, key: string): Promise<Uint8Array | null> {
  const object = await store.get(key);
  return object ? new Uint8Array(await object.arrayBuffer()) : null;
}

async function loadEntry(store: ObjectStore, style: (typeof STYLES)[number], typeId: number): Promise<TypeEntry | null> {
  const key = shardKey(style, typeId);
  const now = Date.now();
  let cached = shardCache.get(key);
  if (!cached || now - cached.at > SHARD_TTL_MS) {
    const bytes = await getBytes(store, key);
    cached = { at: now, shard: bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as Shard) : null };
    shardCache.set(key, cached);
  }
  return cached.shard?.[String(typeId)] ?? null;
}

type Plan = { kind: 'stored'; file: string } | { kind: 'synth' } | { kind: 'none' };

/** Where the image for a variant comes from. `stored` is a ready-made file; `synth` is drawn from the plain icon. */
function plan(entry: TypeEntry, variant: Variant): Plan {
  switch (variant) {
    case 'icon':
      return { kind: 'stored', file: entry.i };
    case 'bpo':
      if (entry.k === 'bp' || entry.k === 're') return { kind: 'stored', file: entry.i };
      return entry.k ? { kind: 'none' } : { kind: 'synth' };
    case 'bpc':
      if (entry.k === 'bp') return entry.c ? { kind: 'stored', file: entry.c } : { kind: 'none' };
      return entry.k ? { kind: 'none' } : { kind: 'synth' };
  }
}

async function loadBadges(store: ObjectStore, set: BadgeSet, names: string[]): Promise<Map<string, Badge>> {
  const found = new Map<string, Badge>();
  for (const name of names) {
    const bytes = await getBytes(store, badgeKey(set, name));
    if (bytes) found.set(name, { name, png: bytes });
  }
  return found;
}

async function renderBadge(env: Env, req: BadgeRequest): Promise<Response> {
  const bytes = await getBytes(env.BUCKET, badgeKey(req.badgeSet, req.name));
  if (!bytes) return text(404, `Unknown badge "${req.name}". Available: ${BADGE_LIST}`);
  return png(composeBadge({ name: req.name, png: bytes }, req.size));
}

async function renderIcon(env: Env, req: IconRequest): Promise<Response> {
  const store = env.BUCKET;
  const custom = req.families.length > 0 || req.badges.length > 0 || req.add.length > 0;
  const entry = await loadEntry(store, req.style, req.typeId);
  if (!entry) return text(404, 'No icon for this type');
  const chosen = plan(entry, req.variant);
  if (chosen.kind === 'none') return text(404, 'No such variant for this type');

  if (chosen.kind === 'stored' && !custom) {
    const bytes = await getBytes(store, blobKey(chosen.file));
    if (!bytes) return text(404, 'No icon for this type');
    return png(resizeIcon(bytes, req.size), req.size === NATIVE_SIZE ? chosen.file : undefined);
  }

  // Everything else is drawn from the plain icon.
  const clean = req.style === BASE_STYLE ? entry : await loadEntry(store, BASE_STYLE, req.typeId);
  if (!clean) return text(404, 'No icon for this type');
  const baseFile = chosen.kind === 'stored' && req.variant === 'bpc' ? clean.c : clean.i;
  const base = baseFile ? await getBytes(store, blobKey(baseFile)) : null;
  if (!base) return text(404, 'No icon for this type');

  // Which badges to draw, and from which artwork.
  const recipe = STYLE_RECIPES[req.style];
  const set = custom ? req.badgeSet : (recipe?.set ?? req.badgeSet);
  const own = custom
    ? selectBadges(clean.o ?? [], req.families, req.badges)
    : recipe
      ? selectBadges(clean.o ?? [], recipe.families, [])
      : [];
  const names = [...own, ...req.add.filter((name) => !own.includes(name))];
  const available = await loadBadges(store, set, names);
  const unknown = req.add.find((name) => !available.has(name));
  if (unknown) return text(400, `Unknown badge "${unknown}". Available: ${BADGE_LIST}`);
  const badges = names.flatMap((name) => available.get(name) ?? []);

  if (chosen.kind === 'stored' || req.variant === 'icon') return png(composeIcon(base, badges, req.size));

  const kind = req.variant;
  const [background, overlay] = await Promise.all([
    getBytes(store, assetKey(kind)),
    getBytes(store, assetKey(`${kind}_overlay`)),
  ]);
  if (!background || !overlay) return text(503, 'Blueprint artwork is not available');
  return png(composeBlueprint(base, { background, overlay }, badges, req.size));
}

export async function handle(request: Request, env: Env, ctx: Context, cache?: CacheLike): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed\n', { status: 405, headers: baseHeaders({ allow: 'GET, HEAD' }) });
  }
  const url = new URL(request.url);
  const route = parseRoute(url);

  switch (route.kind) {
    case 'error':
      return text(route.status, route.message);
    case 'info':
      return new Response(JSON.stringify(buildOpenApi(url.origin)), {
        headers: baseHeaders({ 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' }),
      });
    case 'build': {
      const bytes = await getBytes(env.BUCKET, BUILD_KEY);
      if (!bytes) return text(404, 'No build information');
      return new Response(bytes as BodyInit, {
        headers: baseHeaders({ 'content-type': 'application/json', 'cache-control': 'public, max-age=300' }),
      });
    }
    case 'badges':
      return new Response(JSON.stringify({ badges: BADGE_CATALOG }), {
        headers: baseHeaders({ 'content-type': 'application/json', 'cache-control': CACHE_CONTROL }),
      });
    case 'type': {
      const entry = await loadEntry(env.BUCKET, BASE_STYLE, route.typeId);
      if (!entry) return text(404, 'Unknown type');
      const body = JSON.stringify({
        typeId: route.typeId,
        kind: entry.k ?? null,
        blueprintCopy: Boolean(entry.c),
        badges: entry.o ?? [],
      });
      return new Response(body, {
        headers: baseHeaders({ 'content-type': 'application/json', 'cache-control': CACHE_CONTROL }),
      });
    }
    case 'badge': {
      const key = badgeCacheKey(route, url.origin);
      const hit = await cache?.match(key);
      if (hit) return hit;
      const response = await renderBadge(env, route);
      if (response.status === 200 && cache) ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    }
    case 'icon': {
      const key = cacheKeyFor(route, url.origin);
      const hit = await cache?.match(key);
      if (hit) return hit;
      const response = await renderIcon(env, route);
      if (response.status === 200 && cache) ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    }
  }
}

export default {
  fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    return handle(request, env, ctx, (globalThis as unknown as { caches?: { default: CacheLike } }).caches?.default);
  },
};
