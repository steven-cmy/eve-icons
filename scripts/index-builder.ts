import { blobKey, shardIndex, type Shard, type SpecialKind, type Style } from '../src/layout.ts';

/** `service_metadata.json` of a generated service bundle: typeID -> icon kind -> file name. */
export type ServiceMetadata = Record<string, Partial<Record<'icon' | 'bp' | 'bpc' | 'reaction' | 'relic' | 'render', string>>>;

/** `overlay_metadata.json` of the clean bundle: typeID -> badge names. */
export type OverlayMetadata = Record<string, string[]>;

export interface BuiltIndex {
  /** Shard number -> shard content. */
  shards: Map<number, Shard>;
  /** Blob keys referenced by the shards, mapped to the file name inside the bundle. */
  blobs: Map<string, string>;
  typeCount: number;
}

/** Turns a bundle's metadata into index shards. Types without an icon are left out. */
export function buildIndex(style: Style, meta: ServiceMetadata, overlays?: OverlayMetadata): BuiltIndex {
  const shards = new Map<number, Shard>();
  const blobs = new Map<string, string>();
  let typeCount = 0;

  const ids = Object.keys(meta)
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b);

  for (const id of ids) {
    const kinds = meta[String(id)];
    if (!kinds?.icon) continue;
    const entry: Shard[string] = { i: kinds.icon };
    // Reactions also list a `bp` icon (the same image), so check for them first.
    const special: SpecialKind | undefined = kinds.reaction ? 're' : kinds.relic ? 'rl' : kinds.bp ? 'bp' : undefined;
    if (special) entry.k = special;
    blobs.set(blobKey(kinds.icon), kinds.icon);
    if (kinds.bpc) {
      entry.c = kinds.bpc;
      blobs.set(blobKey(kinds.bpc), kinds.bpc);
    }
    const badges = overlays?.[String(id)];
    if (style === 'clean' && badges?.length) entry.o = [...badges].sort();

    const index = shardIndex(id);
    let shard = shards.get(index);
    if (!shard) shards.set(index, (shard = {}));
    shard[String(id)] = entry;
    typeCount++;
  }
  return { shards, blobs, typeCount };
}
