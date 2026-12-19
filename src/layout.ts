/** Storage layout and URL contract shared by the Worker and the sync scripts. */

export const STYLES = ['old', 'new', 'bonus', 'clean'] as const;
export type Style = (typeof STYLES)[number];

/** Style served on the root path. */
export const DEFAULT_STYLE: Style = 'old';

/** Style whose base icons are used for custom badge combinations. */
export const BASE_STYLE: Style = 'clean';

/** Every size the code can produce, the same set CCP's image server offers. Source icons are 64px; other sizes are resampled. */
export const ALL_SIZES = [32, 64, 128, 256, 512, 1024] as const;
/** Largest size served when `MAX_SIZE` is not set. Fits the free Workers plan's 10 ms CPU limit. */
export const DEFAULT_MAX_SIZE = 256;

/** The sizes served for a `MAX_SIZE` setting. Anything missing or not a size from `ALL_SIZES` means the default. */
export function sizesFor(maxSize?: string | number | null): readonly number[] {
  const max = maxSize === undefined || maxSize === null || maxSize === '' ? DEFAULT_MAX_SIZE : Number(maxSize);
  const limit = (ALL_SIZES as readonly number[]).includes(max) ? max : DEFAULT_MAX_SIZE;
  return ALL_SIZES.filter((size) => size <= limit);
}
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

/**
 * Badges a preset style draws on every type, as the style's own badge artwork and families.
 * `clean` draws none.
 */
export const STYLE_RECIPES: Record<Style, { set: BadgeSet; families: readonly BadgeFamily[] } | null> = {
  old: { set: 'old', families: ['meta'] },
  new: { set: 'new', families: ['meta'] },
  bonus: { set: 'new', families: ['meta', 'module', 'clone'] },
  clean: null,
};

export const VARIANTS = ['icon', 'bpo', 'bpc'] as const;
/** `icon` is the type as it is; `bpo` and `bpc` show it with the original or copy blueprint look. */
export type Variant = (typeof VARIANTS)[number];

/** Layers used to draw the blueprint look on items that have none of their own. */
export const BLUEPRINT_ASSETS = ['bpo', 'bpo_overlay', 'bpc', 'bpc_overlay'] as const;
export type BlueprintAsset = (typeof BLUEPRINT_ASSETS)[number];
export const assetKey = (name: BlueprintAsset): string => `assets/${name}.png`;

/** typeIDs per index shard. */
export const SHARD_SIZE = 512;

export const BUILD_KEY = 'meta/build.json';

export const shardIndex = (typeId: number): number => Math.floor(typeId / SHARD_SIZE);
export const shardKey = (style: Style, typeId: number): string => `index/${style}/${shardIndex(typeId)}.json`;
export const blobKey = (file: string): string => `blobs/${file}`;
export const badgeKey = (set: BadgeSet, name: string): string => `badges/${set}/${name}.png`;

/** One type in an index shard. */
/** Types whose icon already has a special background: `bp` blueprint, `re` reaction formula, `rl` relic. */
export type SpecialKind = 'bp' | 're' | 'rl';

export interface TypeEntry {
  /** Icon file name under `blobs/`. */
  i: string;
  /** Set when the icon already has a blueprint, reaction or relic background. */
  k?: SpecialKind;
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

/** Badges shipped with the game. The Worker accepts any name that exists in storage; this list is for humans and error messages. */
export const BADGE_CATALOG: Record<string, string> = {
  'meta-t1': 'Tech I',
  'meta-t2': 'Tech II',
  'meta-t3': 'Tech III',
  'meta-faction': 'Faction',
  'meta-deadspace': 'Deadspace',
  'meta-officer': 'Officer',
  'meta-storyline': 'Storyline',
  'meta-abyssal': 'Abyssal',
  'meta-aberrant': 'Aberrant',
  'meta-academy': 'Academy',
  'meta-nes': 'New Eden Store',
  'meta-timelimited': 'Time-limited',
  'meta-structure-t1': 'Structure Tech I',
  'meta-structure-t2': 'Structure Tech II',
  'meta-structure-faction': 'Structure Faction',
  'module-high': 'High slot',
  'module-medium': 'Mid slot',
  'module-low': 'Low slot',
  'module-rig': 'Rig slot',
  'module-subsystem': 'Subsystem slot',
  'clone-alpha': 'Alpha clone',
  'clone-omega': 'Omega clone',
};
export const BADGE_LIST = Object.keys(BADGE_CATALOG).join(', ');
