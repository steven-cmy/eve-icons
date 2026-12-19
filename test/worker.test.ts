import { describe, expect, it } from 'vitest';
import { handle, type CacheLike } from '../src/worker.ts';
import { decode, memoryStore, pixelAt, solidPng } from './helpers.ts';

const red: [number, number, number, number] = [255, 0, 0, 255];
const green: [number, number, number, number] = [0, 255, 0, 255];
const yellow: [number, number, number, number] = [255, 255, 0, 255];
const white: [number, number, number, number] = [255, 255, 255, 255];

// Types: 648 plain ship (clone-alpha, meta-t2), 983 blueprint, 4001 reaction formula, 5001 relic.
const files = () => ({
  'index/old/1.json': JSON.stringify({
    '648': { i: 'ship-old.png' },
    '983': { i: 'bp-old.png', c: 'bpc-old.png', k: 'bp' },
  }),
  'index/old/7.json': JSON.stringify({ '4001': { i: 're-old.png', k: 're' }, '3600': { i: 'rl-old.png', k: 'rl' } }),
  'index/clean/1.json': JSON.stringify({
    '648': { i: 'ship-clean.png', o: ['clone-alpha', 'meta-t2'] },
    '983': { i: 'bp-clean.png', c: 'bpc-clean.png', k: 'bp', o: ['meta-t2'] },
  }),
  'index/clean/7.json': JSON.stringify({ '4001': { i: 're-clean.png', k: 're' }, '3600': { i: 'rl-clean.png', k: 'rl' } }),
  'index/new/1.json': JSON.stringify({ '648': { i: 'ship-new.png' } }),
  'blobs/ship-old.png': solidPng(64, 64, [10, 10, 10, 255]),
  'blobs/bp-old.png': solidPng(64, 64, [20, 20, 20, 255]),
  'blobs/bpc-old.png': solidPng(64, 64, [30, 30, 30, 255]),
  'blobs/re-old.png': solidPng(64, 64, [40, 40, 40, 255]),
  'blobs/rl-old.png': solidPng(64, 64, [50, 50, 50, 255]),
  'blobs/ship-clean.png': solidPng(64, 64, [0, 0, 255, 255]),
  'blobs/bp-clean.png': solidPng(64, 64, [0, 0, 200, 255]),
  'blobs/bpc-clean.png': solidPng(64, 64, [0, 0, 100, 255]),
  'blobs/re-clean.png': solidPng(64, 64, [0, 0, 50, 255]),
  'blobs/rl-clean.png': solidPng(64, 64, [0, 0, 20, 255]),
  'blobs/ship-new.png': solidPng(64, 64, [11, 11, 11, 255]),
  'badges/old/meta-t2.png': solidPng(16, 16, red),
  'badges/old/meta-t3.png': solidPng(16, 16, white),
  'badges/old/clone-alpha.png': solidPng(16, 16, yellow),
  'badges/old/clone-omega.png': solidPng(16, 16, green),
  'badges/old/module-high.png': solidPng(16, 16, white),
  'badges/new/meta-t2.png': solidPng(16, 16, green),
  'assets/bpo.png': solidPng(64, 64, [0, 100, 0, 255]),
  'assets/bpo_overlay.png': solidPng(64, 64, [5, 5, 5, 255]),
  'assets/bpc.png': solidPng(64, 64, [100, 0, 0, 255]),
  'assets/bpc_overlay.png': solidPng(64, 64, [7, 7, 7, 255]),
  'meta/build.json': JSON.stringify({ build: 1 }),
});

const ctx = { waitUntil: () => {} };
const run = (path: string, store = memoryStore(files()), cache?: CacheLike) =>
  handle(new Request(`https://icons.example${path}`), { BUCKET: store }, ctx, cache);
const image = async (path: string) => decode(new Uint8Array(await (await run(path)).arrayBuffer()));

describe('presets', () => {
  it('serves the Old Style icon as stored, without re-encoding at 64px', async () => {
    const response = await run('/648_64.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('etag')).toBe('"ship-old.png"');
    expect(Buffer.from(await response.arrayBuffer()).equals(Buffer.from(files()['blobs/ship-old.png']))).toBe(true);
  });

  it('serves each style from its own files', async () => {
    expect(pixelAt(await image('/new/648_64.png'), 5, 5)).toEqual([11, 11, 11, 255]);
    expect(pixelAt(await image('/old/648_64.png'), 5, 5)).toEqual([10, 10, 10, 255]);
  });

  it('resamples presets to other sizes', async () => {
    const out = await image('/old/648_128.png');
    expect([out.width, out.height]).toEqual([128, 128]);
  });

  it('serves 512 and 1024 only when MAX_SIZE allows it', async () => {
    const get = (path: string, MAX_SIZE?: string) =>
      handle(new Request(`https://icons.example${path}`), { BUCKET: memoryStore(files()), MAX_SIZE }, ctx);
    expect((await get('/648_512.png')).status).toBe(400);
    expect((await get('/648_1024.png', '512')).status).toBe(400);
    const big = await get('/old/648_1024.png', '1024');
    expect(big.status).toBe(200);
    const out = decode(new Uint8Array(await big.arrayBuffer()));
    expect([out.width, out.height]).toEqual([1024, 1024]);
    const badge = decode(new Uint8Array(await (await get('/badges/meta-t2_512.png', '1024')).arrayBuffer()));
    expect(badge.width).toBe(512);
  });

  it('returns 404 for unknown types and styles without an index, and never redirects', async () => {
    for (const path of ['/old/12345_64.png', '/bonus/648_64.png']) {
      const response = await run(path);
      expect(response.status).toBe(404);
      expect(response.headers.get('location')).toBeNull();
    }
  });

  it('rejects other methods', async () => {
    const post = await handle(new Request('https://icons.example/648_64.png', { method: 'POST' }), { BUCKET: memoryStore({}) }, ctx);
    expect(post.status).toBe(405);
  });
});

describe('blueprints', () => {
  it('serves stored blueprint art for the original and the copy', async () => {
    expect(pixelAt(await image('/old/983_64_bpc.png'), 5, 5)).toEqual([30, 30, 30, 255]);
    expect(pixelAt(await image('/old/983_64_bpo.png'), 5, 5)).toEqual([20, 20, 20, 255]);
    expect(pixelAt(await image('/old/983_64.png'), 5, 5)).toEqual([20, 20, 20, 255]);
  });

  it('draws the blueprint look on an item that has none', async () => {
    // background + overlay, icon is fully opaque so it replaces the background: icon + overlay
    const bpo = await image('/clean/648_64_bpo.png');
    expect(pixelAt(bpo, 30, 30)).toEqual([5, 5, 255, 255]);
    const bpc = await image('/clean/648_64_bpc.png');
    expect(pixelAt(bpc, 30, 30)).toEqual([7, 7, 255, 255]);
  });

  it('adds the style\'s own badges to a drawn blueprint look', async () => {
    const out = await image('/old/648_64_bpo.png');
    expect(pixelAt(out, 2, 2)).toEqual(red); // the old set's meta-t2 badge
    expect(pixelAt(out, 60, 2)).toEqual([0, 0, 255, 255].map((v, i) => (i === 2 ? 255 : v === 0 ? 5 : v)));
  });

  it('has no copy of a reaction formula or relic, and no original of a relic', async () => {
    expect((await run('/old/4001_64_bpc.png')).status).toBe(404);
    expect((await run('/old/3600_64_bpc.png')).status).toBe(404);
    expect((await run('/old/3600_64_bpo.png')).status).toBe(404);
    expect(pixelAt(await image('/old/4001_64_bpo.png'), 5, 5)).toEqual([40, 40, 40, 255]);
  });

  it('reports 503 when the blueprint artwork is missing', async () => {
    const { 'assets/bpo.png': _omit, ...rest } = files();
    expect((await run('/clean/648_64_bpo.png', memoryStore(rest))).status).toBe(503);
  });
});

describe('badges that match the type', () => {
  it('draws the chosen families the type has on the clean icon', async () => {
    const out = await image('/clean/648_64.png?overlays=meta');
    expect(pixelAt(out, 2, 2)).toEqual(red);
    expect(pixelAt(out, 60, 2)).toEqual([0, 0, 255, 255]);
  });

  it('skips badges the type does not have', async () => {
    const out = await image('/clean/648_64.png?overlays=module-high,meta-t3');
    expect(pixelAt(out, 2, 2)).toEqual([0, 0, 255, 255]);
    expect(pixelAt(out, 60, 60)).toEqual([0, 0, 255, 255]);
  });

  it('uses the requested badge set', async () => {
    expect(pixelAt(await image('/clean/648_64.png?overlays=meta&badges=new'), 2, 2)).toEqual(green);
  });

  it('applies to the blueprint copy art too', async () => {
    const out = await image('/clean/983_64_bpc.png?overlays=meta');
    expect(pixelAt(out, 2, 2)).toEqual(red);
    expect(pixelAt(out, 40, 40)).toEqual([0, 0, 100, 255]);
  });

  it('serves the clean icon plain when nothing is asked for', async () => {
    expect(pixelAt(await image('/clean/648_64.png'), 2, 2)).toEqual([0, 0, 255, 255]);
  });
});

describe('free badges', () => {
  it('draws any badge on any item, whatever its properties', async () => {
    // 648 has no module badge and no clone-omega; both are drawn anyway
    const out = await image('/clean/648_64.png?add=module-high,clone-omega');
    expect(pixelAt(out, 60, 60)).toEqual(white);
    expect(pixelAt(out, 60, 2)).toEqual(green);
    expect(pixelAt(out, 2, 2)).toEqual([0, 0, 255, 255]);
  });

  it('draws later badges over earlier ones of the same corner', async () => {
    expect(pixelAt(await image('/clean/648_64.png?add=meta-t3,meta-t2'), 2, 2)).toEqual(red);
    expect(pixelAt(await image('/clean/648_64.png?add=meta-t2,meta-t3'), 2, 2)).toEqual(white);
  });

  it('can be combined with the type\'s own badges, free ones last', async () => {
    const out = await image('/clean/648_64.png?overlays=clone&add=meta-t3,clone-omega');
    expect(pixelAt(out, 2, 2)).toEqual(white);
    expect(pixelAt(out, 60, 2)).toEqual(green); // clone-omega drawn over the type's clone-alpha
  });

  it('works on a drawn blueprint look and on a blueprint copy', async () => {
    const drawn = await image('/clean/648_64_bpc.png?add=meta-t3');
    expect(pixelAt(drawn, 2, 2)).toEqual(white);
    expect(pixelAt(drawn, 30, 30)).toEqual([7, 7, 255, 255]);
    const copy = await image('/clean/983_64_bpo.png?add=clone-omega');
    expect(pixelAt(copy, 60, 2)).toEqual(green);
  });

  it('rejects a badge that does not exist', async () => {
    const response = await run('/clean/648_64.png?add=meta-t9');
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('meta-t9');
  });

  it('keeps the old-set artwork unless the new one is chosen', async () => {
    expect(pixelAt(await image('/clean/648_64.png?add=meta-t2'), 2, 2)).toEqual(red);
    expect(pixelAt(await image('/clean/648_64.png?add=meta-t2&badges=new'), 2, 2)).toEqual(green);
  });
});

describe('other endpoints', () => {
  it('reports a type\'s badges and kind', async () => {
    const body = (await (await run('/types/983.json')).json()) as { badges: string[]; kind: string; blueprintCopy: boolean };
    expect(body).toMatchObject({ kind: 'bp', blueprintCopy: true, badges: ['meta-t2'] });
    expect(((await (await run('/types/648.json')).json()) as { kind: unknown }).kind).toBeNull();
  });

  it('reuses cached responses', async () => {
    const stored = new Map<string, Response>();
    const cache: CacheLike = {
      match: async (key) => stored.get(key)?.clone(),
      put: async (key, response) => void stored.set(key, response),
    };
    const waiting: Promise<unknown>[] = [];
    const context = { waitUntil: (p: Promise<unknown>) => void waiting.push(p) };
    const store = memoryStore(files());
    const url = 'https://icons.example/clean/648_128_bpo.png?add=meta-t2';
    await handle(new Request(url), { BUCKET: store }, context, cache);
    await Promise.all(waiting);
    store.reads.length = 0;
    const again = await handle(new Request(url), { BUCKET: store }, context, cache);
    expect(again.status).toBe(200);
    expect(store.reads).toEqual([]);
  });
});

describe('badge catalog', () => {
  it('lists the available badges', async () => {
    const res = await handle(new Request('https://x.test/badges.json'), { BUCKET: {} as never }, { waitUntil() {} } as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { badges: Record<string, string> };
    expect(body.badges['meta-t2']).toBe('Tech II');
  });
});

describe('root description', () => {
  const ctx = { waitUntil() {} } as never;
  const get = (path: string) => handle(new Request(`https://x.test${path}`), { BUCKET: {} as never }, ctx);

  it('returns an OpenAPI document built from the real constants', async () => {
    for (const path of ['/', '/openapi.json']) {
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/json');
      const doc = (await res.json()) as any;
      expect(doc.openapi).toMatch(/^3\./);
      expect(doc.servers[0].url).toBe('https://x.test');
      expect(doc.paths['/{style}/{typeId}_{size}.png'].get.parameters[0].schema.enum).toEqual(['old', 'new', 'bonus', 'clean']);
      expect(doc.paths['/{typeId}_{size}.png'].get.parameters[1].schema.enum).toEqual([32, 64, 128, 256]);
      expect(Object.keys(doc['x-badges'])).toContain('meta-t2');
    }
  });

  it('contains no contact address', async () => {
    expect(await (await run('/')).text()).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i);
  });
});

describe('standalone badges', () => {
  it('draws the badge alone in its corner on a transparent canvas', async () => {
    const out = await image('/badges/meta-t2_64.png');
    expect(out.width).toBe(64);
    expect(pixelAt(out, 2, 2)).toEqual(red);
    expect(pixelAt(out, 40, 40)).toEqual([0, 0, 0, 0]);
    const clone = await image('/badges/clone-omega_64.png');
    expect(pixelAt(clone, 60, 2)).toEqual(green);
    expect(pixelAt(clone, 2, 2)).toEqual([0, 0, 0, 0]);
  });

  it('scales and honours the badge set', async () => {
    expect((await image('/badges/meta-t2_128.png')).width).toBe(128);
    expect(pixelAt(await image('/badges/meta-t2_64.png?badges=new'), 2, 2)).toEqual(green);
  });

  it('rejects bad names, sizes and sets', async () => {
    expect((await run('/badges/meta-nope_64.png')).status).toBe(404);
    expect((await run('/badges/..%2Fx_64.png')).status).toBe(404);
    expect((await run('/badges/meta-t2_100.png')).status).toBe(400);
    expect((await run('/badges/meta-t2_64.png?badges=x')).status).toBe(400);
  });
});

describe('standalone badge crop', () => {
  it('returns only the artwork, scaled like on an icon', async () => {
    const out = await image('/badges/meta-t2_64.png?crop');
    expect(out.width).toBe(16);
    expect(pixelAt(out, 8, 8)).toEqual(red);
    expect((await image('/badges/meta-t2_128.png?crop=1')).width).toBe(32);
    expect((await image('/badges/meta-t2_64.png?crop=0')).width).toBe(64);
    expect((await run('/badges/meta-t2_64.png?crop=x')).status).toBe(400);
  });
});

describe('caching headers', () => {
  it('lets 404 responses be cached for five minutes', async () => {
    const response = await run('/999999_64.png');
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
  });

  it('keeps icons for a week', async () => {
    expect((await run('/648_64.png')).headers.get('cache-control')).toContain('max-age=604800');
  });

  it('gives every image an ETag and answers If-None-Match with 304', async () => {
    for (const path of ['/648_64.png', '/648_128.png', '/clean/648_64.png?add=meta-t2', '/badges/meta-t2_64.png']) {
      const first = await run(path);
      const etag = first.headers.get('etag');
      expect(etag, path).toBeTruthy();
      const again = await handle(
        new Request(`https://icons.example${path}`, { headers: { 'if-none-match': etag! } }),
        { BUCKET: memoryStore(files()) },
        ctx,
      );
      expect(again.status, path).toBe(304);
      expect(again.headers.get('etag')).toBe(etag);
      const other = await handle(
        new Request(`https://icons.example${path}`, { headers: { 'if-none-match': '"nope"' } }),
        { BUCKET: memoryStore(files()) },
        ctx,
      );
      expect(other.status, path).toBe(200);
    }
  });

  it('answers conditional requests on cache hits too', async () => {
    const store = new Map<string, Response>();
    const cache: CacheLike = {
      match: async (k) => store.get(k)?.clone(),
      put: async (k, r) => void store.set(k, r),
    };
    const path = '/clean/648_64.png?add=meta-t2';
    const first = await run(path, memoryStore(files()), cache);
    store.set(`https://icons.example${path.replace('/clean/648_64.png?add=meta-t2', '/clean/648_64.png?overlays=&add=meta-t2&badges=old')}`, first.clone());
    const etag = first.headers.get('etag')!;
    const again = await handle(new Request(`https://icons.example${path}`, { headers: { 'if-none-match': etag } }), { BUCKET: memoryStore(files()) }, ctx, cache);
    expect(again.status).toBe(304);
  });
});
