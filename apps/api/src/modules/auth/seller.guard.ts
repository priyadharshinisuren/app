import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { AuthUser } from './auth.types';

/**
 * Seller-only endpoints (create product/show/auction, start/end/pin show).
 * Use after JwtAuthGuard: @UseGuards(JwtAuthGuard, SellerGuard).
 * Buyer accounts get 403; they can upgrade via POST /auth/become-seller.
 * Bidding, orders and chat are NOT seller-gated — sellers can buy too.
 */
@Injectable()
export class SellerGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const user = ctx.switchToHttp().getRequest().user as AuthUser | undefined;
    if (!user || user.accountType !== 'SELLER') {
      throw new ForbiddenException(
        'Seller account required. Sign in with a Seller account, or ' +
          'upgrade via POST /auth/become-seller.',
      );
    }
    return true;
  }
}
