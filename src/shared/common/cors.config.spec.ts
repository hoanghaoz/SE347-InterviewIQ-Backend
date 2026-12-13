import { corsOriginCallback, getCorsOrigins } from './cors.config';

describe('cors.config', () => {
  const originalEnv = process.env.CORS_ORIGINS;

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = originalEnv;
  });

  describe('getCorsOrigins', () => {
    it('falls back to the local dev ports when nothing is configured', () => {
      expect(getCorsOrigins(undefined)).toEqual([
        'http://localhost:5173',
        'http://localhost:3000',
      ]);
      expect(getCorsOrigins('  , ')).toEqual([
        'http://localhost:5173',
        'http://localhost:3000',
      ]);
    });

    it('splits a comma-separated list, trims it and drops trailing slashes', () => {
      expect(
        getCorsOrigins(' https://app.vercel.app/ , https://iq.example.com '),
      ).toEqual(['https://app.vercel.app', 'https://iq.example.com']);
    });
  });

  describe('corsOriginCallback', () => {
    const decide = (origin: string | undefined): boolean | undefined => {
      let allowed: boolean | undefined;
      corsOriginCallback(origin, (_error, allow) => {
        allowed = allow;
      });
      return allowed;
    };

    it('allows only configured origins and reads the env on every call', () => {
      process.env.CORS_ORIGINS = 'https://app.vercel.app';

      expect(decide('https://app.vercel.app')).toBe(true);
      expect(decide('https://evil.example.com')).toBe(false);
      // The dev defaults are replaced, not merged, once CORS_ORIGINS is set.
      expect(decide('http://localhost:5173')).toBe(false);

      process.env.CORS_ORIGINS = 'https://other.vercel.app';
      expect(decide('https://app.vercel.app')).toBe(false);
      expect(decide('https://other.vercel.app')).toBe(true);
    });

    it('never treats a wildcard as "allow everything"', () => {
      process.env.CORS_ORIGINS = '*';

      expect(decide('https://evil.example.com')).toBe(false);
    });

    it('lets requests without an Origin header through (curl, health pings)', () => {
      process.env.CORS_ORIGINS = 'https://app.vercel.app';

      expect(decide(undefined)).toBe(true);
    });
  });
});
