import { CspPlacementError, placePolicyFirst } from './csp-first';

const POLICY = `<meta http-equiv="content-security-policy" content="script-src 'self' 'sha256-abc='">`;

describe('placePolicyFirst', () => {
  it('moves the policy from the end of the head to right after the charset', () => {
    const built = `<!DOCTYPE html><html><head><meta charset="utf-8"><script>go()</script><title>T</title>${POLICY}</head><body></body></html>`;

    expect(placePolicyFirst(built, 'index.html')).toBe(
      `<!DOCTYPE html><html><head><meta charset="utf-8">${POLICY}<script>go()</script><title>T</title></head><body></body></html>`,
    );
  });

  it('moves a policy holding replacement patterns such as $& unchanged', () => {
    const policy = `<meta http-equiv="content-security-policy" content="script-src 'sha256-a$&b$1c$$d='">`;
    const built = `<html><head><meta charset="utf-8"><script>go()</script>${policy}</head></html>`;

    expect(placePolicyFirst(built, 'index.html')).toBe(
      `<html><head><meta charset="utf-8">${policy}<script>go()</script></head></html>`,
    );
  });

  it('refuses a page without a policy, naming it', () => {
    expect(() =>
      placePolicyFirst('<html><head><meta charset="utf-8"></head></html>', 'docs/index.html'),
    ).toThrow(new CspPlacementError('docs/index.html has no CSP meta tag to move.'));
  });

  it('refuses a page without a charset, naming it', () => {
    expect(() => placePolicyFirst(`<html><head>${POLICY}</head></html>`, '404.html')).toThrow(
      new CspPlacementError(
        '404.html has no <meta charset="utf-8"> to put the CSP meta tag after.',
      ),
    );
  });
});
