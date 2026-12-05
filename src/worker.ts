import { composeIcon, resizeIcon, selectBadges, type Badge } from './compose.ts';
import {
  BASE_STYLE,
  BUILD_KEY,
  NATIVE_SIZE,
  STYLES,
  badgeKey,
  blobKey,
  shardKey,
  type Shard,
  type TypeEntry,
} from './layout.ts';
import { cacheKeyFor, parseRoute, type IconRequest } from './route.ts';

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

const CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';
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

async function renderIcon(env: Env, req: IconRequest): Promise<Response> {
  const custom = req.badges.length > 0 || req.families.length > 0;

  if (!custom) {
    const entry = await loadEntry(env.BUCKET, req.style, req.typeId);
    const file = req.bpc ? entry?.c : entry?.i;
    if (!file) return text(404, 'No icon for this type');
    const bytes = await getBytes(env.BUCKET, blobKey(file));
    if (!bytes) return text(404, 'No icon for this type');
    return png(resizeIcon(bytes, req.size), req.size === NATIVE_SIZE ? file : undefined);
  }

  const entry = await loadEntry(env.BUCKET, BASE_STYLE, req.typeId);
  const file = req.bpc ? entry?.c : entry?.i;
  if (!entry || !file) return text(404, 'No icon for this type');
  const base = await getBytes(env.BUCKET, blobKey(file));
  if (!base) return text(404, 'No icon for this type');

  const names = selectBadges(entry.o ?? [], req.families, req.badges);
  const badges: Badge[] = [];
  for (const name of names) {
    const bytes = await getBytes(env.BUCKET, badgeKey(req.badgeSet, name));
    if (bytes) badges.push({ name, png: bytes });
  }
  return png(composeIcon(base, badges, req.size));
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
      return text(200, 'EVE item icons. Icons: /{typeID}_{size}.png (Old Style), /{new|bonus|clean}/{typeID}_{size}.png');
    case 'build': {
      const bytes = await getBytes(env.BUCKET, BUILD_KEY);
      if (!bytes) return text(404, 'No build information');
      return new Response(bytes as BodyInit, {
        headers: baseHeaders({ 'content-type': 'application/json', 'cache-control': 'public, max-age=300' }),
      });
    }
    case 'type': {
      const entry = await loadEntry(env.BUCKET, BASE_STYLE, route.typeId);
      if (!entry) return text(404, 'Unknown type');
      const body = JSON.stringify({ typeId: route.typeId, blueprintCopy: Boolean(entry.c), badges: entry.o ?? [] });
      return new Response(body, {
        headers: baseHeaders({ 'content-type': 'application/json', 'cache-control': CACHE_CONTROL }),
      });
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
