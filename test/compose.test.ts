import { describe, expect, it } from 'vitest';
import { addWeighted, composeBlueprint, composeIcon, over, resizeIcon, selectBadges, type Raster } from '../src/compose.ts';
import { decode, pixelAt, solidPng } from './helpers.ts';

describe('selectBadges', () => {
  const available = ['clone-alpha', 'meta-t2', 'module-low'];

  it('picks whole families and keeps drawing order meta, module, clone', () => {
    expect(selectBadges(available, ['clone', 'meta', 'module'], [])).toEqual(['meta-t2', 'module-low', 'clone-alpha']);
  });

  it('picks single badges and ignores ones the type does not have', () => {
    expect(selectBadges(available, [], ['module-low', 'module-high'])).toEqual(['module-low']);
  });

  it('adds meta-t1 only for types without another meta badge', () => {
    expect(selectBadges(['clone-alpha'], [], ['meta-t1'])).toEqual(['meta-t1']);
    expect(selectBadges(available, [], ['meta-t1'])).toEqual([]);
  });
});

describe('composeIcon', () => {
  const base = solidPng(64, 64, [0, 0, 255, 255]);
  const badge = (name: string, color: [number, number, number, number]) => ({ name, png: solidPng(16, 16, color) });

  it('draws each badge family at its corner', () => {
    const out = decode(
      composeIcon(
        base,
        [badge('meta-t2', [255, 0, 0, 255]), badge('module-low', [0, 255, 0, 255]), badge('clone-alpha', [255, 255, 0, 255])],
        64,
      ),
    );
    expect(pixelAt(out, 2, 2)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(out, 60, 60)).toEqual([0, 255, 0, 255]);
    expect(pixelAt(out, 60, 2)).toEqual([255, 255, 0, 255]);
    expect(pixelAt(out, 32, 32)).toEqual([0, 0, 255, 255]);
  });

  it('keeps transparency of the badge', () => {
    const out = decode(composeIcon(base, [badge('meta-t2', [255, 0, 0, 0])], 64));
    expect(pixelAt(out, 2, 2)).toEqual([0, 0, 255, 255]);
  });

  it.each([32, 64, 128, 256])('outputs a %ipx square', (size) => {
    const out = decode(composeIcon(base, [badge('meta-t2', [255, 0, 0, 255])], size));
    expect([out.width, out.height]).toEqual([size, size]);
  });
});

describe('resizeIcon', () => {
  it('returns the input unchanged at the native size', () => {
    const png = solidPng(64, 64, [1, 2, 3, 255]);
    expect(resizeIcon(png, 64)).toBe(png);
  });

  it('resamples to other sizes', () => {
    const out = decode(resizeIcon(solidPng(64, 64, [1, 2, 3, 255]), 32));
    expect([out.width, out.height]).toEqual([32, 32]);
  });
});

const raster = (w: number, h: number, rgba: [number, number, number, number]): Raster => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width: w, height: h, data };
};

describe('over', () => {
  it('replaces with an opaque source and ignores a transparent one', () => {
    const dst = raster(2, 2, [10, 20, 30, 255]);
    over(dst, raster(1, 1, [200, 100, 50, 255]), 1, 1);
    over(dst, raster(1, 1, [1, 2, 3, 0]), 0, 0);
    expect([...dst.data.slice(0, 4)]).toEqual([10, 20, 30, 255]);
    expect([...dst.data.slice(12, 16)]).toEqual([200, 100, 50, 255]);
  });

  it('blends a half-transparent source', () => {
    const dst = raster(1, 1, [0, 0, 0, 255]);
    over(dst, raster(1, 1, [255, 255, 255, 128]), 0, 0);
    expect(dst.data[0]).toBeGreaterThanOrEqual(127);
    expect(dst.data[0]).toBeLessThanOrEqual(128);
    // single-precision arithmetic as in the reference tooling can leave the alpha one step short
    expect(dst.data[3]).toBeGreaterThanOrEqual(254);
  });

  it('clips what falls outside the image', () => {
    const dst = raster(2, 2, [0, 0, 0, 255]);
    over(dst, raster(4, 4, [9, 9, 9, 255]), 1, 1);
    expect([...dst.data.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...dst.data.slice(12, 16)]).toEqual([9, 9, 9, 255]);
  });
});

describe('addWeighted', () => {
  it('adds colour weighted by the overlay alpha and keeps the alpha of the image', () => {
    const dst = raster(1, 1, [100, 100, 100, 200]);
    addWeighted(dst, raster(1, 1, [50, 50, 50, 255]));
    expect([...dst.data]).toEqual([150, 150, 150, 200]);
    const half = raster(1, 1, [100, 100, 100, 200]);
    addWeighted(half, raster(1, 1, [100, 100, 100, 0]));
    expect([...half.data]).toEqual([100, 100, 100, 200]);
  });

  it('saturates at white', () => {
    const dst = raster(1, 1, [200, 200, 200, 255]);
    addWeighted(dst, raster(1, 1, [200, 200, 200, 255]));
    expect([...dst.data.slice(0, 3)]).toEqual([255, 255, 255]);
  });
});

describe('composeBlueprint', () => {
  const layers = {
    background: solidPng(64, 64, [0, 0, 100, 255]),
    overlay: solidPng(64, 64, [10, 10, 10, 255]),
  };
  const transparent = solidPng(64, 64, [0, 0, 0, 0]);

  it('draws background, icon and overlay in that order', () => {
    const plain = decode(composeBlueprint(transparent, layers, [], 64));
    expect(pixelAt(plain, 5, 5)).toEqual([10, 10, 110, 255]);
    const withIcon = decode(composeBlueprint(solidPng(64, 64, [200, 0, 0, 255]), layers, [], 64));
    expect(pixelAt(withIcon, 5, 5)).toEqual([210, 10, 10, 255]);
  });

  it('draws badges on top of the result', () => {
    const out = decode(
      composeBlueprint(transparent, layers, [{ name: 'meta-t2', png: solidPng(16, 16, [255, 0, 0, 255]) }], 64),
    );
    expect(pixelAt(out, 2, 2)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(out, 40, 40)).toEqual([10, 10, 110, 255]);
  });

  it('resamples to the requested size', () => {
    const out = decode(composeBlueprint(transparent, layers, [], 128));
    expect([out.width, out.height]).toEqual([128, 128]);
  });
});
