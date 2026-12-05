import { PhotonImage } from '@cf-wasm/photon';
import type { ObjectStore } from '../src/worker.ts';

/** Solid-colour RGBA PNG. */
export function solidPng(width: number, height: number, rgba: [number, number, number, number]): Uint8Array {
  const raw = new Uint8Array(width * height * 4);
  for (let i = 0; i < raw.length; i += 4) raw.set(rgba, i);
  const image = new PhotonImage(raw, width, height);
  const bytes = image.get_bytes();
  image.free();
  return bytes;
}

export function decode(png: Uint8Array): { width: number; height: number; pixels: Uint8Array } {
  const image = PhotonImage.new_from_byteslice(png);
  const result = { width: image.get_width(), height: image.get_height(), pixels: image.get_raw_pixels() };
  image.free();
  return result;
}

export const pixelAt = (img: { width: number; pixels: Uint8Array }, x: number, y: number): number[] => {
  const o = (y * img.width + x) * 4;
  return [...img.pixels.slice(o, o + 4)];
};

/** In-memory object store. */
export function memoryStore(files: Record<string, Uint8Array | string>): ObjectStore & { reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    async get(key: string) {
      reads.push(key);
      const value = files[key];
      if (value === undefined) return null;
      const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
      return { arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer };
    },
  };
}
