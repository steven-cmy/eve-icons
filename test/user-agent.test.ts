import { describe, expect, it } from 'vitest';
import { buildUserAgent, userAgentFromEnvironment } from '../scripts/user-agent.ts';

describe('buildUserAgent', () => {
  it('follows the guideline format: app/version (contact; +source)', () => {
    expect(buildUserAgent('1.2.3', 'dev@example.com', 'owner/eve-icons')).toBe(
      'eve-icons/1.2.3 (dev@example.com; +https://github.com/owner/eve-icons)',
    );
  });

  it('rejects odd input so a bad secret cannot produce a malformed header', () => {
    expect(() => buildUserAgent('latest', 'dev@example.com', 'o/r')).toThrow();
    expect(() => buildUserAgent('1.0.0', 'not-an-address', 'o/r')).toThrow();
    expect(() => buildUserAgent('1.0.0', 'dev@example.com', 'o/r/extra')).toThrow();
  });
});

describe('userAgentFromEnvironment', () => {
  it('takes the version from package.json and the repository from the environment', () => {
    const agent = userAgentFromEnvironment({ CONTACT_EMAIL: ' dev@example.com ', GITHUB_REPOSITORY: 'o/r' });
    expect(agent).toMatch(/^eve-icons\/\d+\.\d+\.\d+ \(dev@example\.com; \+https:\/\/github\.com\/o\/r\)$/);
  });

  it('fails without a contact address', () => {
    expect(() => userAgentFromEnvironment({})).toThrow(/CONTACT_EMAIL/);
  });
});
