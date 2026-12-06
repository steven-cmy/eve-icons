import { describe, expect, it } from 'vitest';
import { updatedOnDay } from '../scripts/check-build.ts';
import type { BuildInfo } from '../src/layout.ts';

const info = (newBuildAt?: string): BuildInfo => ({ build: 1, generatedAt: '2026-01-01T00:00:00Z', newBuildAt, types: {} });

describe('updatedOnDay', () => {
  const now = new Date('2026-12-06T11:40:00Z');
  it('is true when the new build was stored today (UTC)', () => {
    expect(updatedOnDay(info('2026-12-06T11:35:00Z'), now)).toBe(true);
  });
  it('is false for an earlier day, a missing marker, or an empty store', () => {
    expect(updatedOnDay(info('2026-12-05T11:35:00Z'), now)).toBe(false);
    expect(updatedOnDay(info(undefined), now)).toBe(false);
    expect(updatedOnDay(null, now)).toBe(false);
  });
});
