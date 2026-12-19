import { Logger } from '@nestjs/common';

// JWT secret resolution. Production must set real secrets (the API refuses
// to start otherwise — see JwtStrategy/AuthService construction); local
// development falls back to clearly-marked insecure defaults so the
// scaffold runs out of the box. Generate real ones with:
//   openssl rand -hex 32
// Access and refresh tokens use different secrets so a leaked access
// token can never be replayed as a refresh token (payload `type` is
// checked too).

const logger = new Logger('JwtConfig');
const warned = new Set<string>();

function resolveSecret(envName: string, devFallback: string): string {
  const value = process.env[envName]?.trim();
  if (value) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `${envName} must be set in production. Generate one with: openssl rand -hex 32`,
    );
  }
  if (!warned.has(envName)) {
    warned.add(envName);
    logger.warn(
      `${envName} is not set — using an insecure development default. ` +
        'Set it in apps/api/.env (openssl rand -hex 32).',
    );
  }
  return devFallback;
}

export const jwtAccessSecret = () =>
  resolveSecret('JWT_SECRET', 'dev-only-insecure-access-secret-change-me');

export const jwtRefreshSecret = () =>
  resolveSecret(
    'JWT_REFRESH_SECRET',
    'dev-only-insecure-refresh-secret-change-me',
  );

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
