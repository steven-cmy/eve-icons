import { PhotonImage, SamplingFilter, resize } from '@cf-wasm/photon';
import { BADGE_POSITION, NATIVE_SIZE, badgeFamily, type BadgeFamily } from './layout.ts';

/** An 8-bit RGBA image. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface Badge {
  name: string;
  png: Uint8Array;
}

/** Layers of the blueprint look: background and overlay for one of original / copy. */
export interface BlueprintLayers {
  background: Uint8Array;
  overlay: Uint8Array;
}

export function decode(png: Uint8Array): Raster {
  const image = PhotonImage.new_from_byteslice(png);
  try {
    return { width: image.get_width(), height: image.get_height(), data: image.get_raw_pixels() };
  } finally {
    image.free();
  }
}

/** Encodes as PNG, resampling to `size` when it differs from the raster's size. */
export function encode(raster: Raster, size: number): Uint8Array {
  const image = new PhotonImage(raster.data, raster.width, raster.height);
  try {
    if (raster.width === size && raster.height === size) return image.get_bytes();
    const scaled = resize(image, size, size, SamplingFilter.Lanczos3);
    try {
      return scaled.get_bytes();
    } finally {
      scaled.free();
    }
  } finally {
    image.free();
  }
}

/**
 * Alpha "over": draws `src` on `dst` with its top-left corner at (x, y). Changes `dst`.
 * Same arithmetic (single precision, truncating) as the Rust `image` crate that CCP-icon tooling uses,
 * so the results match pixel for pixel.
 */
export function over(dst: Raster, src: Raster, x: number, y: number): void {
  const f = Math.fround;
  for (let sy = 0; sy < src.height; sy++) {
    const dy = sy + y;
    if (dy < 0 || dy >= dst.height) continue;
    for (let sx = 0; sx < src.width; sx++) {
      const dx = sx + x;
      if (dx < 0 || dx >= dst.width) continue;
      const s = (sy * src.width + sx) * 4;
      const d = (dy * dst.width + dx) * 4;
      if (src.data[s + 3] === 0) continue;
      if (src.data[s + 3] === 255) {
        dst.data.set(src.data.subarray(s, s + 4), d);
        continue;
      }
      const fgA = f(src.data[s + 3] / 255);
      const bgA = f(dst.data[d + 3] / 255);
      const outA = f(f(bgA + fgA) - f(bgA * fgA));
      if (outA === 0) continue;
      for (let c = 0; c < 3; c++) {
        const fg = f(f(src.data[s + c] / 255) * fgA);
        const bg = f(f(dst.data[d + c] / 255) * bgA);
        const out = f(fg + f(bg * f(1 - fgA)));
        dst.data[d + c] = Math.min(255, Math.trunc(f(255 * f(out / outA))));
      }
      dst.data[d + 3] = Math.min(255, Math.trunc(f(255 * outA)));
    }
  }
}

/**
 * Adds the colour of `src` to `dst`, weighted by the alpha of `src`; alpha of `dst` is kept.
 * Same arithmetic as the `image-blend` crate's `pixel_add` with colour-only blending.
 */
export function addWeighted(dst: Raster, src: Raster): void {
  const pixels = Math.min(dst.data.length, src.data.length) / 4;
  for (let i = 0; i < pixels; i++) {
    const weight = src.data[i * 4 + 3] / 255;
    if (weight === 0) continue;
    for (let c = 0; c < 3; c++) {
      const a = dst.data[i * 4 + c] / 255;
      const b = src.data[i * 4 + c] / 255;
      const value = (a + b) * weight + a * (1 - weight);
      dst.data[i * 4 + c] = Math.trunc(Math.min(1, Math.max(0, value)) * 255);
    }
  }
}

const FAMILY_ORDER: BadgeFamily[] = ['meta', 'module', 'clone'];

/**
 * Picks the badges that belong to a type, in drawing order (meta, module, clone): every badge of the
 * chosen families, plus the single badges named in `explicit` that the type has.
 */
export function selectBadges(available: string[], families: readonly string[], explicit: string[]): string[] {
  const picked = new Set<string>();
  const hasMeta = available.some((name) => badgeFamily(name) === 'meta');
  for (const name of available) {
    if (families.includes(badgeFamily(name)) || explicit.includes(name)) picked.add(name);
  }
  // meta-t1 is not part of the type data: it applies to types that have no other meta badge.
  if (explicit.includes('meta-t1') && !hasMeta) picked.add('meta-t1');
  return [...picked].sort((a, b) => FAMILY_ORDER.indexOf(badgeFamily(a)) - FAMILY_ORDER.indexOf(badgeFamily(b)));
}

function drawBadges(image: Raster, badges: Badge[]): void {
  for (const badge of badges) {
    const [x, y] = BADGE_POSITION[badgeFamily(badge.name)];
    over(image, decode(badge.png), x, y);
  }
}

/**
 * Draws badges on a 64x64 icon in the order given, then resamples to `size`. Badges are drawn at
 * the native size, so other sizes are the same picture scaled.
 */
export function composeIcon(base: Uint8Array, badges: Badge[], size: number): Uint8Array {
  const image = decode(base);
  drawBadges(image, badges);
  return encode(image, size);
}

/**
 * Gives an icon the blueprint look: background, the icon, the overlay added on top, then badges.
 * The same steps CCP's client art uses for blueprints.
 */
export function composeBlueprint(icon: Uint8Array, layers: BlueprintLayers, badges: Badge[], size: number): Uint8Array {
  const image = decode(layers.background);
  over(image, decode(icon), 0, 0);
  addWeighted(image, decode(layers.overlay));
  drawBadges(image, badges);
  return encode(image, size);
}

/**
 * A badge alone: a transparent 64x64 canvas with the badge at the corner where it sits on an icon,
 * so it lines up when laid over an icon of any size. With `crop` it is the artwork only, scaled like on an icon.
 */
export function composeBadge(badge: Badge, size: number, crop = false): Uint8Array {
  if (crop) {
    // The artwork alone, at the scale it would have on an icon of `size`.
    const art = decode(badge.png);
    return encode(art, Math.max(1, Math.round((art.width * size) / NATIVE_SIZE)));
  }
  const image: Raster = { width: NATIVE_SIZE, height: NATIVE_SIZE, data: new Uint8Array(NATIVE_SIZE * NATIVE_SIZE * 4) };
  drawBadges(image, [badge]);
  return encode(image, size);
}

/** Resamples a PNG to `size`; returns the input unchanged at the native size. */
export function resizeIcon(png: Uint8Array, size: number): Uint8Array {
  if (size === NATIVE_SIZE) return png;
  return encode(decode(png), size);
}
