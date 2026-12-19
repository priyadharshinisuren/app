// The authenticated principal attached to requests/sockets by the JWT
// guard/strategy. Never carries passwordHash or refresh-token material.

/** Buyer vs Seller login. Mirrors the Prisma AccountType enum. */
export type AccountType = 'BUYER' | 'SELLER';

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
  accountType: AccountType;
  /** Derived: accountType === 'SELLER'. Kept for older clients. */
  isSeller: boolean;
  /** Seller shop name, when the account has a seller profile. */
  shopName: string | null;
}

export interface JwtPayload {
  sub: string; // user id
  email: string | null;
  accountType: AccountType;
  type: 'access' | 'refresh';
  jti?: string; // refresh tokens only — makes each rotation unique
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number; // access-token lifetime, seconds
}

export interface AuthResponse extends AuthTokens {
  user: AuthUser;
}
