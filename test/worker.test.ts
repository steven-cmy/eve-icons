import { beforeEach, describe, expect, it } from 'vitest';
import { handle, type CacheLike } from '../src/worker.ts';
import { decode, memoryStore, pixelAt, solidPng } from './helpers.ts';

const files = () => ({
  'index/old/1.json': JSON.stringify({ '648': { i: 'ship-old.png' }, '983': { i: 'bp-old.png', c: 'bpc-old.png' } }),
  'index/clean/1.json': JSON.stringify({
    '648': { i: 'ship-clean.png', o: ['clone-alpha', 'meta-t2'] },
    '983': { i: 'bp-clean.png', c: 'bpc-clean.png', o: ['meta-t2'] },
  }),
  'blobs/ship-old.png': solidPng(64, 64, [10, 10, 10, 255]),
  'blobs/bp-old.png': solidPng(64, 64, [20, 20, 20, 255]),
  'blobs/bpc-old.png': solidPng(64, 64, [30, 30, 30, 255]),
  'blobs/ship-clean.png': solidPng(64, 64, [0, 0, 255, 255]),
  'blobs/bp-clean.png': solidPng(64, 64, [0, 0, 200, 255]),
  'blobs/bpc-clean.png': solidPng(64, 64, [0, 0, 100, 255]),
  'badges/old/meta-t2.png': solidPng(16, 16, [255, 0, 0, 255]),
  'badges/new/meta-t2.png': solidPng(16, 16, [0, 255, 0, 255]),
  'badges/old/clone-alpha.png': solidPng(16, 16, [255, 255, 0, 255]),
  'meta/build.json': JSON.stringify({ build: 1 }),
});

const ctx = { waitUntil: () => {} };
const run = (path: string, store = memoryStore(files()), cache?: CacheLike) =>
  handle(new Request(`https://icons.example${path}`), { BUCKET: store }, ctx, cache);

// Shards are cached inside the module; each test uses fresh type ids only through its own store content.
describe('worker', () => {
  beforeEach(() => {
    // no shared state to reset besides the module-level shard cache, which is keyed by shard path and
    // holds identical content in every test.
  });

  it('serves the Old Style preset from storage without re-encoding at 64px', async () => {
    const response = await run('/648_64.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('etag')).toBe('"ship-old.png"');
    expect(Buffer.from(await response.arrayBuffer()).equals(Buffer.from(files()['blobs/ship-old.png']))).toBe(true);
  });

  it('serves blueprint copies from the _bpc path and 404s for types without one', async () => {
    const bpc = decode(new Uint8Array(await (await run('/old/983_64_bpc.png')).arrayBuffer()));
    expect(pixelAt(bpc, 5, 5)).toEqual([30, 30, 30, 255]);
    expect((await run('/old/648_64_bpc.png')).status).toBe(404);
  });

  it('returns 404 for unknown types and styles without a shard', async () => {
    expect((await run('/old/12345_64.png')).status).toBe(404);
    expect((await run('/bonus/648_64.png')).status).toBe(404);
  });

  it('resamples presets to other sizes', async () => {
    const out = decode(new Uint8Array(await (await run('/old/648_128.png')).arrayBuffer()));
    expect([out.width, out.height]).toEqual([128, 128]);
  });

  it('composites chosen badges on the clean icon', async () => {
    const out = decode(new Uint8Array(await (await run('/clean/648_64.png?overlays=meta')).arrayBuffer()));
    expect(pixelAt(out, 2, 2)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(out, 60, 2)).toEqual([0, 0, 255, 255]);
  });

  it('uses the requested badge set and draws all families', async () => {
    const out = decode(
      new Uint8Array(await (await run('/clean/648_64.png?overlays=meta,clone&badges=new')).arrayBuffer()),
    );
    expect(pixelAt(out, 2, 2)).toEqual([0, 255, 0, 255]);
    // clone-alpha only exists in the old set in this fixture, so it is skipped for the new set
    expect(pixelAt(out, 60, 2)).toEqual([0, 0, 255, 255]);
  });

  it('applies badges to the blueprint copy too', async () => {
    const out = decode(new Uint8Array(await (await run('/clean/983_64_bpc.png?overlays=meta')).arrayBuffer()));
    expect(pixelAt(out, 2, 2)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(out, 40, 40)).toEqual([0, 0, 100, 255]);
  });

  it('serves the clean icon plain when no overlays are requested', async () => {
    const out = decode(new Uint8Array(await (await run('/clean/648_64.png')).arrayBuffer()));
    expect(pixelAt(out, 2, 2)).toEqual([0, 0, 255, 255]);
  });

  it('reports a type badge list', async () => {
    const body = (await (await run('/types/648.json')).json()) as { badges: string[]; blueprintCopy: boolean };
    expect(body.badges).toEqual(['clone-alpha', 'meta-t2']);
    expect(body.blueprintCopy).toBe(false);
  });

  it('rejects other methods and does not redirect missing icons', async () => {
    const post = await handle(new Request('https://icons.example/648_64.png', { method: 'POST' }), { BUCKET: memoryStore({}) }, ctx);
    expect(post.status).toBe(405);
    const missing = await run('/old/55555_64.png');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('location')).toBeNull();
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
    const url = 'https://icons.example/clean/648_128.png?overlays=meta';
    await handle(new Request(url), { BUCKET: store }, context, cache);
    await Promise.all(waiting);
    store.reads.length = 0;
    const again = await handle(new Request(url), { BUCKET: store }, context, cache);
    expect(again.status).toBe(200);
    expect(store.reads).toEqual([]);
  });
});
