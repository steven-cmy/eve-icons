import { describe, expect, it } from 'vitest';
import { composeIcon, resizeIcon, selectBadges } from '../src/compose.ts';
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
