import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser, JwtPayload } from './auth.types';
import { jwtAccessSecret } from './jwt.config';

/**
 * Validates `Authorization: Bearer <access-token>` and attaches an
 * AuthUser to the request. The user is re-read from the DB so deleted
 * users and accountType changes take effect immediately, not at token expiry.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtAccessSecret(),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (payload.type !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true, email: true, name: true, isSeller: true, accountType: true,
        sellerProfile: { select: { shopName: true } },
      },
    });
    if (!user) throw new UnauthorizedException('Invalid token');
    const { sellerProfile, ...rest } = user;
    return { ...rest, shopName: sellerProfile?.shopName ?? null };
  }
}
