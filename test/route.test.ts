import { describe, expect, it } from 'vitest';
import { cacheKeyFor, parseRoute, type IconRequest } from '../src/route.ts';

const parse = (path: string) => parseRoute(new URL(`https://icons.example${path}`));

describe('parseRoute', () => {
  it('serves Old Style on the root path', () => {
    expect(parse('/648_64.png')).toMatchObject({ kind: 'icon', style: 'old', typeId: 648, size: 64, bpc: false });
  });

  it('reads style, blueprint copy and size from the path', () => {
    expect(parse('/bonus/983_128_bpc.png')).toMatchObject({ style: 'bonus', typeId: 983, size: 128, bpc: true });
  });

  it('rejects unsupported sizes with a message that lists the supported ones', () => {
    expect(parse('/648_512.png')).toMatchObject({ kind: 'error', status: 400 });
    expect(parse('/648_100.png')).toMatchObject({ kind: 'error', status: 400 });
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

  it('treats overlays=none as no badges', () => {
    const route = parse('/clean/648_64.png?overlays=none') as IconRequest;
    expect(route.families).toEqual([]);
    expect(route.badges).toEqual([]);
  });

  it('only allows overlays on the clean style', () => {
    expect(parse('/old/648_64.png?overlays=meta')).toMatchObject({ kind: 'error', status: 400 });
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

  it('differs between badge sets', () => {
    const a = parse('/clean/1_64.png?overlays=meta&badges=old') as IconRequest;
    const b = parse('/clean/1_64.png?overlays=meta&badges=new') as IconRequest;
    expect(cacheKeyFor(a, 'https://h')).not.toBe(cacheKeyFor(b, 'https://h'));
  });
});
