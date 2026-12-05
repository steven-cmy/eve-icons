import { PhotonImage, SamplingFilter, resize, watermark } from '@cf-wasm/photon';
import { BADGE_POSITION, NATIVE_SIZE, badgeFamily, type BadgeFamily } from './layout.ts';

export interface Badge {
  name: string;
  png: Uint8Array;
}

const FAMILY_ORDER: BadgeFamily[] = ['meta', 'module', 'clone'];

/** Picks the badges to draw for a type, in drawing order (meta, module, clone). */
export function selectBadges(available: string[], families: string[], explicit: string[]): string[] {
  const picked = new Set<string>();
  const hasMeta = available.some((name) => badgeFamily(name) === 'meta');
  for (const name of available) {
    if (families.includes(badgeFamily(name)) || explicit.includes(name)) picked.add(name);
  }
  // meta-t1 is not part of the type data: it applies to types that have no other meta badge.
  if (explicit.includes('meta-t1') && !hasMeta) picked.add('meta-t1');
  return [...picked].sort((a, b) => FAMILY_ORDER.indexOf(badgeFamily(a)) - FAMILY_ORDER.indexOf(badgeFamily(b)));
}

/**
 * Draws badges on a 64x64 base icon, then resamples to `size`. Badges are drawn at the native
 * size, so the result at other sizes is the same picture scaled.
 */
export function composeIcon(base: Uint8Array, badges: Badge[], size: number): Uint8Array {
  let image = PhotonImage.new_from_byteslice(base);
  try {
    for (const badge of badges) {
      const [x, y] = BADGE_POSITION[badgeFamily(badge.name)];
      const layer = PhotonImage.new_from_byteslice(badge.png);
      try {
        watermark(image, layer, BigInt(x), BigInt(y));
      } finally {
        layer.free();
      }
    }
    return encode(image, size);
  } finally {
    image.free();
  }
}

/** Resamples a PNG to `size`; returns the input unchanged at the native size. */
export function resizeIcon(png: Uint8Array, size: number): Uint8Array {
  if (size === NATIVE_SIZE) return png;
  const image = PhotonImage.new_from_byteslice(png);
  try {
    return encode(image, size);
  } finally {
    image.free();
  }
}

function encode(image: PhotonImage, size: number): Uint8Array {
  if (size === NATIVE_SIZE && image.get_width() === NATIVE_SIZE && image.get_height() === NATIVE_SIZE) {
    return image.get_bytes();
  }
  const scaled = resize(image, size, size, SamplingFilter.Lanczos3);
  try {
    return scaled.get_bytes();
  } finally {
    scaled.free();
  }
}
