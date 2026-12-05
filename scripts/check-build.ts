/**
 * Compares CCP's current client build with the one the store was generated for.
 * Prints `build=<n>` and `changed=true|false` (appended to $GITHUB_OUTPUT when set).
 *
 *   node --experimental-strip-types scripts/check-build.ts --target r2|dir:<path> [--force]
 */
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BUILD_KEY, type BuildInfo } from '../src/layout.ts';
import { openStore, type Store } from './store.ts';

const CLIENT_INFO_URL = 'https://binaries.eveonline.com/eveclient_TQ.json';

export async function currentBuild(userAgent: string): Promise<number> {
  const response = await fetch(CLIENT_INFO_URL, { headers: { 'user-agent': userAgent } });
  if (!response.ok) throw new Error(`${CLIENT_INFO_URL}: HTTP ${response.status}`);
  const { buildNumber } = (await response.json()) as { buildNumber?: string | number };
  const build = Number(buildNumber);
  if (!Number.isInteger(build) || build <= 0) throw new Error(`Unexpected build number: ${String(buildNumber)}`);
  return build;
}

export async function storedBuild(store: Store): Promise<number | null> {
  const bytes = await store.get(BUILD_KEY);
  if (!bytes) return null;
  return (JSON.parse(new TextDecoder().decode(bytes)) as BuildInfo).build;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const {
    values: { target, force },
  } = parseArgs({
    options: { target: { type: 'string' }, force: { type: 'boolean', default: false } },
  });
  if (!target) {
    throw new Error('usage: check-build.ts --target r2|dir:<path> [--force]');
  }
  const userAgent = process.env.USER_AGENT;
  if (!userAgent) throw new Error('Set USER_AGENT to a string that identifies this project and a contact');

  const build = await currentBuild(userAgent);
  const stored = await storedBuild(openStore(target));
  const changed = force || stored !== build;
  console.log(`client build ${build}, stored ${stored ?? 'none'}, changed=${changed}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `build=${build}\nchanged=${changed}\n`);
}
