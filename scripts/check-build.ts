/**
 * Compares CCP's current client build with the one the store was generated for.
 * Prints `build=<n>` and `changed=true|false` (appended to $GITHUB_OUTPUT when set).
 *
 *   node --experimental-strip-types scripts/check-build.ts --target r2|dir:<path> [--force] [--once-per-day]
 *
 * With --once-per-day the run stops without asking CCP when today's (UTC) new build is already stored.
 */
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BUILD_KEY, type BuildInfo } from '../src/layout.ts';
import { openStore, type Store } from './store.ts';
import { userAgentFromEnvironment } from './user-agent.ts';

const CLIENT_INFO_URL = 'https://binaries.eveonline.com/eveclient_TQ.json';

export async function currentBuild(userAgent: string): Promise<number> {
  const response = await fetch(CLIENT_INFO_URL, { headers: { 'user-agent': userAgent } });
  if (!response.ok) throw new Error(`${CLIENT_INFO_URL}: HTTP ${response.status}`);
  const { buildNumber } = (await response.json()) as { buildNumber?: string | number };
  const build = Number(buildNumber);
  if (!Number.isInteger(build) || build <= 0) throw new Error(`Unexpected build number: ${String(buildNumber)}`);
  return build;
}

export async function storedInfo(store: Store): Promise<BuildInfo | null> {
  const bytes = await store.get(BUILD_KEY);
  if (!bytes) return null;
  return JSON.parse(new TextDecoder().decode(bytes)) as BuildInfo;
}

export async function storedBuild(store: Store): Promise<number | null> {
  return (await storedInfo(store))?.build ?? null;
}

/** True when the stored build was first generated on the given UTC day (the day's update is done). */
export function updatedOnDay(info: BuildInfo | null, now: Date): boolean {
  const at = info?.newBuildAt;
  return at !== undefined && at.slice(0, 10) === now.toISOString().slice(0, 10);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const {
    values: { target, force, 'once-per-day': oncePerDay },
  } = parseArgs({
    options: {
      target: { type: 'string' },
      force: { type: 'boolean', default: false },
      'once-per-day': { type: 'boolean', default: false },
    },
  });
  if (!target) {
    throw new Error('usage: check-build.ts --target r2|dir:<path> [--force] [--once-per-day]');
  }
  const store = openStore(target);
  const info = await storedInfo(store);
  if (oncePerDay && !force && updatedOnDay(info, new Date())) {
    console.log(`today's build ${info?.build} is already stored, nothing to do`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `build=${info?.build}\nchanged=false\n`);
    process.exit(0);
  }
  const userAgent = process.env.USER_AGENT || userAgentFromEnvironment();

  const build = await currentBuild(userAgent);
  const stored = info?.build ?? null;
  const changed = force || stored !== build;
  console.log(`client build ${build}, stored ${stored ?? 'none'}, changed=${changed}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `build=${build}\nchanged=${changed}\n`);
}
