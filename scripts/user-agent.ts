/**
 * Builds the User-Agent sent to CCP's servers, in the form their guidelines ask for:
 * `eve-icons/<version> (<contact>; +<source url>)`.
 *
 * The version comes from package.json, so it follows the code. The contact address comes from the
 * environment (a secret in CI) and must never be written to the repository.
 *
 *   CONTACT_EMAIL=you@example.com node --experimental-strip-types scripts/user-agent.ts
 */
import { readFileSync } from 'node:fs';

export const APP_NAME = 'eve-icons';

export function buildUserAgent(version: string, contact: string, repository: string): string {
  if (!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version)) throw new Error(`Unexpected version "${version}"`);
  if (!contact.includes('@')) throw new Error('CONTACT_EMAIL must be an e-mail address');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error(`Unexpected repository "${repository}"`);
  return `${APP_NAME}/${version} (${contact}; +https://github.com/${repository})`;
}

/** Reads the version, e-mail address and repository from package.json and the environment. */
export function userAgentFromEnvironment(env: NodeJS.ProcessEnv = process.env): string {
  const contact = env.CONTACT_EMAIL?.trim();
  if (!contact) throw new Error('Set CONTACT_EMAIL to the address CCP can reach you at');
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  return buildUserAgent(version, contact, env.GITHUB_REPOSITORY ?? 'steven-cmy/eve-icons');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.stdout.write(userAgentFromEnvironment());
}
