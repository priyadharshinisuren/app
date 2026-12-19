import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  LoginDto,
  RefreshDto,
  RegisterDto,
  RequestOtpDto,
  VerifyOtpDto,
} from './auth.dto';
import type {
  AccountType,
  AuthResponse,
  AuthUser,
  JwtPayload,
} from './auth.types';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  jwtAccessSecret,
  jwtRefreshSecret,
} from './jwt.config';

const BCRYPT_ROUNDS = 10;

type UserRow = {
  id: string;
  email: string | null;
  name: string | null;
  isSeller: boolean;
  accountType: AccountType;
  sellerProfile?: { shopName: string } | null;
};

/** Columns safe to select for an AuthUser (never passwordHash). */
const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  isSeller: true,
  accountType: true,
  sellerProfile: { select: { shopName: true } },
} as const;

/**
 * Email/password auth with JWT access (15m) + rotating refresh (30d)
 * tokens. Refresh tokens are stored only as SHA-256 hashes; every
 * /auth/refresh revokes the presented token and issues a new pair, and
 * presenting an already-revoked token revokes all of the user's tokens
 * (reuse = likely theft).
 *
 * OTP endpoints remain a provider stub (codes in memory, devCode returned
 * outside production) but now issue real JWTs on verify.
 * TODO before production: SMS/email provider, hashed codes in Redis with
 * attempt limits, rate limiting on login/register/otp.
 */
@Injectable()
export class AuthService {
  private readonly codes = new Map<string, { code: string; expiresAt: number }>();
  // Compared against when the email doesn't exist, so login timing
  // doesn't reveal which emails are registered.
  private readonly dummyHash = bcrypt.hash('not-a-real-password', BCRYPT_ROUNDS);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {
    // Fail fast in production if secrets are missing (dev warns instead).
    jwtAccessSecret();
    jwtRefreshSecret();
  }

  private publicUser(user: UserRow): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      accountType: user.accountType,
      isSeller: user.accountType === 'SELLER',
      shopName: user.sellerProfile?.shopName ?? null,
    };
  }

  /** "Buyer" / "Seller" label for user-facing messages. */
  private label(type: AccountType): string {
    return type === 'SELLER' ? 'Seller' : 'Buyer';
  }

  /**
   * Buyer/Seller login selector check. Only called after credentials are
   * verified, so it never reveals an account's type to a wrong password.
   */
  private assertAccountType(user: UserRow, wanted?: AccountType): void {
    if (wanted && user.accountType !== wanted) {
      throw new ForbiddenException(
        `This is a ${this.label(user.accountType)} account. ` +
          `Switch to ${this.label(user.accountType)} login.`,
      );
    }
  }

  /** Unique shopName for a new seller profile (slug + numeric suffix). */
  private async uniqueShopName(base: string): Promise<string> {
    const slug =
      base
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 40) || 'shop';
    let candidate = slug;
    for (let n = 2; ; n++) {
      const taken = await this.prisma.sellerProfile.findUnique({
        where: { shopName: candidate },
        select: { id: true },
      });
      if (!taken) return candidate;
      candidate = `${slug}${n}`;
    }
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async register(dto: RegisterDto): Promise<AuthResponse> {
    if (!dto.name.trim()) throw new BadRequestException('Name is required');
    const email = this.normalizeEmail(dto.email);
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }
    const accountType: AccountType = dto.accountType ?? 'BUYER';
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    try {
      const shopName =
        accountType === 'SELLER'
          ? await this.uniqueShopName(dto.shopName ?? dto.name)
          : null;
      const user = await this.prisma.user.create({
        data: {
          name: dto.name.trim(),
          email,
          passwordHash,
          accountType,
          isSeller: accountType === 'SELLER',
          ...(shopName
            ? { sellerProfile: { create: { shopName } } }
            : {}),
        },
        select: USER_SELECT,
      });
      return await this.issueTokens(user);
    } catch (err) {
      // Unique-email race between the check above and the insert.
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw err;
    }
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({ where: { email } });
    const ok = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !user.passwordHash || !ok) {
      throw new UnauthorizedException('Invalid email or password');
    }
    // Buyer/Seller selector: right password, wrong login tab -> 403.
    this.assertAccountType(user, dto.accountType);
    return this.issueTokens(user);
  }

  async refresh(dto: RefreshDto): Promise<AuthResponse> {
    const payload = await this.verifyRefreshToken(dto.refreshToken);
    const tokenHash = this.hashToken(dto.refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: USER_SELECT } },
    });
    if (!stored || stored.userId !== payload.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (stored.revokedAt) {
      // A rotated/logged-out token was presented again: treat as theft
      // and revoke every session for this user.
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (stored.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token expired');
    }
    // Rotation: claim the token atomically (parallel refreshes of the
    // same token: only one wins), then issue a fresh pair.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    return this.issueTokens(stored.user);
  }

  async logout(refreshToken?: string): Promise<{ ok: true }> {
    if (refreshToken) {
      // Idempotent: revoking an unknown/already-revoked token is fine.
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: this.hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_SELECT,
    });
    if (!user) throw new UnauthorizedException('Invalid token');
    return this.publicUser(user);
  }

  /**
   * Upgrade BUYER -> SELLER (creates the seller profile if missing).
   * Idempotent for existing sellers. Returns fresh tokens because
   * accountType is a JWT claim — old tokens keep the Buyer claim until
   * they expire (the DB re-read in JwtStrategy already sees SELLER).
   */
  async becomeSeller(
    userId: string,
    shopName?: string,
  ): Promise<AuthResponse> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_SELECT,
    });
    if (!existing) throw new UnauthorizedException('Invalid token');
    if (existing.accountType === 'SELLER' && existing.sellerProfile) {
      return this.issueTokens(existing);
    }
    const name =
      existing.sellerProfile?.shopName ??
      (await this.uniqueShopName(shopName ?? existing.name ?? 'shop'));
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        accountType: 'SELLER',
        isSeller: true,
        ...(existing.sellerProfile
          ? {}
          : { sellerProfile: { create: { shopName: name } } }),
      },
      select: USER_SELECT,
    });
    return this.issueTokens(user);
  }

  /**
   * Verify an access token outside HTTP (Socket.IO handshake). Returns
   * null instead of throwing: unauthenticated sockets may still watch.
   */
  async verifyAccessToken(token: string | undefined): Promise<AuthUser | null> {
    if (!token) return null;
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: jwtAccessSecret(),
      });
      if (payload.type !== 'access' || !payload.sub) return null;
      return await this.me(payload.sub);
    } catch {
      return null;
    }
  }

  private async issueTokens(user: UserRow): Promise<AuthResponse> {
    const base: JwtPayload = {
      sub: user.id,
      email: user.email,
      accountType: user.accountType,
      type: 'access',
    };
    const accessToken = await this.jwt.signAsync(base, {
      secret: jwtAccessSecret(),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
    const refreshToken = await this.jwt.signAsync(
      { ...base, type: 'refresh', jti: randomUUID() } satisfies JwtPayload,
      {
        secret: jwtRefreshSecret(),
        expiresIn: REFRESH_TOKEN_TTL_SECONDS,
      },
    );
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      },
    });
    return {
      user: this.publicUser(user),
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  private async verifyRefreshToken(token: string): Promise<JwtPayload> {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token, {
        secret: jwtRefreshSecret(),
      });
      if (payload.type !== 'refresh' || !payload.sub) {
        throw new Error('wrong token type');
      }
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  // --- OTP (provider stub; issues real JWTs on verify) ---

  private identifier(dto: RequestOtpDto): string {
    const id = dto.email ? this.normalizeEmail(dto.email) : dto.phone;
    if (!id) throw new BadRequestException('Provide email or phone');
    return id;
  }

  async requestOtp(dto: RequestOtpDto) {
    const id = this.identifier(dto);
    const code = String(Math.floor(100000 + Math.random() * 900000));
    this.codes.set(id, { code, expiresAt: Date.now() + 5 * 60 * 1000 });
    // TODO: send via SMS/email provider here; never return the code then.
    return {
      sent: true,
      ...(process.env.NODE_ENV !== 'production' ? { devCode: code } : {}),
    };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<AuthResponse> {
    const id = this.identifier(dto);
    const entry = this.codes.get(id);
    if (!entry || entry.expiresAt < Date.now() || entry.code !== dto.code) {
      throw new UnauthorizedException('Invalid or expired code');
    }
    this.codes.delete(id);

    // Same Buyer/Seller semantics as register/login: a new account gets
    // the selected type (SELLER also creates a seller profile); an
    // existing account used from the wrong login tab gets 403.
    const accountType: AccountType = dto.accountType ?? 'BUYER';
    const where = dto.email
      ? { email: this.normalizeEmail(dto.email) }
      : { phone: dto.phone };
    const existing = await this.prisma.user.findUnique({
      where,
      select: USER_SELECT,
    });
    if (existing) {
      this.assertAccountType(existing, dto.accountType);
      return this.issueTokens(existing);
    }
    const shopName =
      accountType === 'SELLER'
        ? await this.uniqueShopName(dto.shopName ?? 'shop')
        : null;
    const user = await this.prisma.user.create({
      data: {
        ...where,
        accountType,
        isSeller: accountType === 'SELLER',
        ...(shopName ? { sellerProfile: { create: { shopName } } } : {}),
      },
      select: USER_SELECT,
    });
    return this.issueTokens(user);
  }
}
