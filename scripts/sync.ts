/**
 * Uploads generated service bundles to the object store.
 *
 *   node --experimental-strip-types scripts/sync.ts --bundles <dir> --target r2|dir:<path> --build <number>
 *
 * `<dir>` holds one `<style>.zip` per style (old, new, bonus, clean). Blobs are content-addressed,
 * so only files the store does not have yet are uploaded. Index shards go up after the blobs and
 * `meta/build.json` last, so readers never see an index that points at missing files.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { BUILD_KEY, SHARD_SIZE, STYLES, badgeKey, shardKey, type BadgeSet, type BuildInfo, type Style } from '../src/layout.ts';
import { buildIndex, type OverlayMetadata, type ServiceMetadata } from './index-builder.ts';
import { md5, openStore, type Store } from './store.ts';

const MIN_TYPES = 20_000;
const CONCURRENCY = 16;
const IMMUTABLE = 'public, max-age=31536000, immutable';

async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

function extract(zip: string, dir: string): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  // Renders (jpg) are not served, so skip them.
  execFileSync('unzip', ['-q', '-o', zip, '-x', '*.jpg', '-d', dir], { stdio: 'inherit' });
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

export async function sync(options: { bundles: string; work: string; store: Store; build: number }): Promise<void> {
  const { bundles, work, store, build } = options;

  const indexes = new Map<Style, ReturnType<typeof buildIndex>>();
  const dirs = new Map<Style, string>();
  for (const style of STYLES) {
    const dir = path.join(work, style);
    extract(path.join(bundles, `${style}.zip`), dir);
    dirs.set(style, dir);

    const meta = readJson<ServiceMetadata>(path.join(dir, 'service_metadata.json'));
    const overlays =
      style === 'clean' ? readJson<OverlayMetadata>(path.join(dir, 'overlay_metadata.json')) : undefined;
    const index = buildIndex(style, meta, overlays);
    if (index.typeCount < MIN_TYPES) {
      throw new Error(`${style}: only ${index.typeCount} types, refusing to publish (expected at least ${MIN_TYPES})`);
    }
    const present = new Set(readdirSync(dir));
    for (const [key, file] of index.blobs) {
      if (!present.has(file)) throw new Error(`${style}: ${file} (${key}) is missing from the bundle`);
    }
    indexes.set(style, index);
    console.log(`${style}: ${index.typeCount} types, ${index.blobs.size} files`);
  }

  // 1. Blobs the store does not have yet.
  const existing = await store.list('blobs/');
  const uploads = new Map<string, string>();
  for (const [style, index] of indexes) {
    for (const [key, file] of index.blobs) {
      if (!existing.has(key) && !uploads.has(key)) uploads.set(key, path.join(dirs.get(style)!, file));
    }
  }
  console.log(`uploading ${uploads.size} new files`);
  await mapLimit([...uploads], CONCURRENCY, async ([key, file]) => {
    await store.put(key, readFileSync(file), { contentType: 'image/png', cacheControl: IMMUTABLE });
  });

  // 2. Badge images (small, rewritten when they differ).
  const cleanDir = dirs.get('clean')!;
  const existingBadges = await store.list('badges/');
  for (const set of ['old', 'new'] as BadgeSet[]) {
    const dir = path.join(cleanDir, 'overlay', set);
    const names = readdirSync(dir).filter((name) => name.endsWith('.png'));
    if (!names.length) throw new Error(`no ${set} badges in the clean bundle`);
    for (const name of names) {
      const key = badgeKey(set, name.slice(0, -4));
      const body = readFileSync(path.join(dir, name));
      if (existingBadges.get(key) !== md5(body)) {
        await store.put(key, body, { contentType: 'image/png', cacheControl: 'public, max-age=86400' });
      }
    }
  }

  // 3. Index shards that changed.
  const existingShards = await store.list('index/');
  let shardWrites = 0;
  for (const [style, index] of indexes) {
    for (const [number, shard] of index.shards) {
      const key = shardKey(style, number * SHARD_SIZE);
      const body = JSON.stringify(shard);
      if (existingShards.get(key) !== md5(body)) {
        await store.put(key, body, { contentType: 'application/json', cacheControl: 'public, max-age=300' });
        shardWrites++;
      }
    }
  }
  console.log(`wrote ${shardWrites} index shards`);

  // 4. Build marker last.
  const info: BuildInfo = {
    build,
    generatedAt: new Date().toISOString(),
    types: Object.fromEntries([...indexes].map(([style, index]) => [style, index.typeCount])),
  };
  await store.put(BUILD_KEY, JSON.stringify(info), { contentType: 'application/json', cacheControl: 'no-cache' });
  console.log(`done: build ${build}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const {
    values: { bundles, target, build, work },
  } = parseArgs({
    options: {
      bundles: { type: 'string' },
      target: { type: 'string' },
      build: { type: 'string' },
      work: { type: 'string', default: 'work' },
    },
  });
  if (!bundles || !target || !build || !work) {
    throw new Error('usage: sync.ts --bundles <dir> --target r2|dir:<path> --build <number> [--work <dir>]');
  }
  await sync({ bundles, work, store: openStore(target), build: Number(build) });
}
