import { describe, expect, it } from 'vitest';
import { buildIndex, type ServiceMetadata } from '../scripts/index-builder.ts';
import { shardIndex } from '../src/layout.ts';

const meta: ServiceMetadata = {
  '648': { icon: 'A.png', render: 'R.jpg' },
  '983': { icon: 'B.png', bp: 'B.png', bpc: 'C.png' },
  '2048': { icon: 'D.png' },
  '999': { render: 'only-render.jpg' },
  '0': { icon: 'zero.png' },
};

describe('buildIndex', () => {
  it('keeps types with an icon, adds blueprint copies and skips renders', () => {
    const index = buildIndex('old', meta);
    expect(index.typeCount).toBe(3);
    expect([...index.blobs.values()].sort()).toEqual(['A.png', 'B.png', 'C.png', 'D.png']);
    expect(index.shards.get(shardIndex(983))?.['983']).toEqual({ i: 'B.png', k: 'bp', c: 'C.png' });
  });

  it('groups types into shards by id', () => {
    const index = buildIndex('old', meta);
    expect(index.shards.get(shardIndex(648))).toHaveProperty('648');
    expect(index.shards.get(shardIndex(2048))).toHaveProperty('2048');
    expect(shardIndex(648)).not.toBe(shardIndex(2048));
  });

  it('marks blueprints, reactions and relics, reactions first', () => {
    const index = buildIndex('old', {
      '10': { icon: 'R.png', bp: 'R.png', reaction: 'R.png' },
      '11': { icon: 'L.png', relic: 'L.png' },
      '12': { icon: 'P.png', bp: 'P.png', bpc: 'Q.png' },
      '13': { icon: 'I.png' },
    });
    const shard = index.shards.get(shardIndex(10))!;
    expect(shard['10'].k).toBe('re');
    expect(shard['11'].k).toBe('rl');
    expect(shard['12'].k).toBe('bp');
    expect(shard['13'].k).toBeUndefined();
  });

  it('records badges only for the clean style', () => {
    const overlays = { '2048': ['module-low', 'clone-alpha', 'meta-t2'] };
    expect(buildIndex('clean', meta, overlays).shards.get(shardIndex(2048))?.['2048'].o).toEqual([
      'clone-alpha',
      'meta-t2',
      'module-low',
    ]);
    expect(buildIndex('old', meta, overlays).shards.get(shardIndex(2048))?.['2048'].o).toBeUndefined();
  });
});
