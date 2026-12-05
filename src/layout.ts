/** Storage layout and URL contract shared by the Worker and the sync scripts. */

export const STYLES = ['old', 'new', 'bonus', 'clean'] as const;
export type Style = (typeof STYLES)[number];

/** Style served on the root path. */
export const DEFAULT_STYLE: Style = 'old';

/** Style whose base icons are used for custom badge combinations. */
export const BASE_STYLE: Style = 'clean';

/** Pixel sizes the Worker will produce. Source icons are 64px; other sizes are resampled. */
export const SIZES = [32, 64, 128, 256] as const;
export const NATIVE_SIZE = 64;

export const BADGE_SETS = ['old', 'new'] as const;
export type BadgeSet = (typeof BADGE_SETS)[number];
export const DEFAULT_BADGE_SET: BadgeSet = 'old';

export const BADGE_FAMILIES = ['meta', 'module', 'clone'] as const;
export type BadgeFamily = (typeof BADGE_FAMILIES)[number];

/** Top-left corner of each badge family on the 64x64 icon. */
export const BADGE_POSITION: Record<BadgeFamily, readonly [number, number]> = {
  meta: [0, 0],
  module: [48, 48],
  clone: [48, 0],
};

/** typeIDs per index shard. */
export const SHARD_SIZE = 512;

export const BUILD_KEY = 'meta/build.json';

export const shardIndex = (typeId: number): number => Math.floor(typeId / SHARD_SIZE);
export const shardKey = (style: Style, typeId: number): string => `index/${style}/${shardIndex(typeId)}.json`;
export const blobKey = (file: string): string => `blobs/${file}`;
export const badgeKey = (set: BadgeSet, name: string): string => `badges/${set}/${name}.png`;

/** One type in an index shard. */
export interface TypeEntry {
  /** Icon file name under `blobs/`. */
  i: string;
  /** Blueprint-copy icon file name, if the type is a blueprint. */
  c?: string;
  /** Badges that apply to the type (only present in the `clean` index). */
  o?: string[];
}

/** Shard content: typeID -> entry. */
export type Shard = Record<string, TypeEntry>;

export interface BuildInfo {
  /** CCP client build the files were generated for. */
  build: number;
  generatedAt: string;
  /** Count of types per style. */
  types: Record<string, number>;
}

const BADGE_NAME = /^(meta|module|clone)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isBadgeName = (name: string): boolean => BADGE_NAME.test(name);

export const badgeFamily = (name: string): BadgeFamily => name.split('-')[0] as BadgeFamily;
