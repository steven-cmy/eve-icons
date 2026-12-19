import { describe, expect, it } from 'vitest';
import { cacheKeyFor, parseRoute, type IconRequest } from '../src/route.ts';

const parse = (path: string) => parseRoute(new URL(`https://icons.example${path}`));

describe('parseRoute', () => {
  it('serves Old Style on the root path', () => {
    expect(parse('/648_64.png')).toMatchObject({ kind: 'icon', style: 'old', typeId: 648, size: 64, variant: 'icon' });
  });

  it('reads style, variant and size from the path', () => {
    expect(parse('/bonus/983_128_bpc.png')).toMatchObject({ style: 'bonus', typeId: 983, size: 128, variant: 'bpc' });
    expect(parse('/983_64_bpo.png')).toMatchObject({ style: 'old', variant: 'bpo' });
    expect(parse('/983_64.png')).toMatchObject({ variant: 'icon' });
    expect(parse('/983_64_bpx.png')).toMatchObject({ kind: 'error', status: 404 });
  });

  it('rejects unsupported sizes with a message that lists the supported ones', () => {
    expect(parse('/648_512.png')).toMatchObject({ kind: 'error', status: 400 });
    expect(parse('/648_100.png')).toMatchObject({ kind: 'error', status: 400 });
  });

  it('serves every size up to MAX_SIZE and nothing above it', () => {
    const at = (path: string, max?: string) => parseRoute(new URL(`https://icons.example${path}`), max);
    expect(at('/648_512.png', '512')).toMatchObject({ kind: 'icon', size: 512 });
    expect(at('/648_1024.png', '1024')).toMatchObject({ kind: 'icon', size: 1024 });
    expect(at('/648_1024.png', '512')).toMatchObject({ kind: 'error', status: 400 });
    expect(at('/badges/meta-t2_1024.png', '1024')).toMatchObject({ kind: 'badge', size: 1024 });
    expect(at('/badges/meta-t2_512.png')).toMatchObject({ kind: 'error', status: 400 });
    expect(at('/648_512.png', 'bogus')).toMatchObject({ kind: 'error', status: 400 });
    expect(at('/648_256.png', '')).toMatchObject({ kind: 'icon', size: 256 });
  });

  it('returns 404 for unknown paths, styles and type id 0', () => {
    expect(parse('/default/648_64.png')).toMatchObject({ kind: 'error', status: 404 });
    expect(parse('/648_64.jpg')).toMatchObject({ kind: 'error', status: 404 });
    expect(parse('/0_64.png')).toMatchObject({ kind: 'error', status: 404 });
    expect(parse('/old/extra/648_64.png')).toMatchObject({ kind: 'error', status: 404 });
  });

  it('parses badge families and single badges on the clean style', () => {
    const route = parse('/clean/648_64.png?overlays=meta,module,meta-t2&badges=new') as IconRequest;
    expect(route.families).toEqual(['meta', 'module']);
    expect(route.badges).toEqual(['meta-t2']);
    expect(route.badgeSet).toBe('new');
  });

  it('parses free badges in the given order and removes repeats', () => {
    const route = parse('/clean/648_64.png?add=module-high,meta-t2,module-high,clone-omega') as IconRequest;
    expect(route.add).toEqual(['module-high', 'meta-t2', 'clone-omega']);
    expect(route.families).toEqual([]);
  });

  it('keeps overlays (the type\'s own badges) and add (free badges) as separate lists', () => {
    const route = parse('/clean/648_64.png?overlays=meta&add=clone-omega') as IconRequest;
    expect(route.families).toEqual(['meta']);
    expect(route.add).toEqual(['clone-omega']);
  });

  it('only accepts single badge names in add', () => {
    expect(parse('/clean/648_64.png?add=meta')).toMatchObject({ kind: 'error', status: 400 });
    expect(parse('/clean/648_64.png?add=../x')).toMatchObject({ kind: 'error', status: 400 });
  });

  it('limits the number of badges in one request', () => {
    const many = Array.from({ length: 40 }, (_, i) => `meta-x${i}`).join(',');
    expect(parse(`/clean/648_64.png?add=${many}`)).toMatchObject({ kind: 'error', status: 400 });
  });

  it('treats overlays=none as no badges', () => {
    const route = parse('/clean/648_64.png?overlays=none') as IconRequest;
    expect(route.families).toEqual([]);
    expect(route.badges).toEqual([]);
  });

  it('only allows overlays and add on the clean style', () => {
    expect(parse('/old/648_64.png?overlays=meta')).toMatchObject({ kind: 'error', status: 400 });
    expect(parse('/old/648_64.png?add=meta-t2')).toMatchObject({ kind: 'error', status: 400 });
  });

  it('rejects names that are not badges, so they cannot be used to read other objects', () => {
    expect(parse('/clean/648_64.png?overlays=../index/clean/1')).toMatchObject({ kind: 'error', status: 400 });
    expect(parse('/clean/648_64.png?overlays=foo-bar')).toMatchObject({ kind: 'error', status: 400 });
    expect(parse('/clean/648_64.png?badges=other')).toMatchObject({ kind: 'error', status: 400 });
  });

  it('routes the metadata endpoints', () => {
    expect(parse('/types/2048.json')).toEqual({ kind: 'type', typeId: 2048 });
    expect(parse('/build.json')).toEqual({ kind: 'build' });
    expect(parse('/')).toEqual({ kind: 'info' });
  });
});

describe('cacheKeyFor', () => {
  it('is independent of overlay order and repeated entries', () => {
    const a = parse('/clean/1_64.png?overlays=module,meta') as IconRequest;
    const b = parse('/clean/1_64.png?overlays=meta,module,meta') as IconRequest;
    expect(cacheKeyFor(a, 'https://h')).toBe(cacheKeyFor(b, 'https://h'));
  });

  it('depends on the order of free badges and on the variant', () => {
    const a = parse('/clean/1_64.png?add=meta-t2,meta-t3') as IconRequest;
    const b = parse('/clean/1_64.png?add=meta-t3,meta-t2') as IconRequest;
    const c = parse('/clean/1_64_bpc.png?add=meta-t2,meta-t3') as IconRequest;
    expect(cacheKeyFor(a, 'https://h')).not.toBe(cacheKeyFor(b, 'https://h'));
    expect(cacheKeyFor(a, 'https://h')).not.toBe(cacheKeyFor(c, 'https://h'));
  });

  it('differs between badge sets', () => {
    const a = parse('/clean/1_64.png?overlays=meta&badges=old') as IconRequest;
    const b = parse('/clean/1_64.png?overlays=meta&badges=new') as IconRequest;
    expect(cacheKeyFor(a, 'https://h')).not.toBe(cacheKeyFor(b, 'https://h'));
  });
});
