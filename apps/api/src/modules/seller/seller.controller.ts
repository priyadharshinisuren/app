import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SellerGuard } from '../auth/seller.guard';
import { SellerService } from './seller.service';

@Controller('seller')
export class SellerController {
  constructor(private readonly seller: SellerService) {}

  /** Creative seller dashboard aggregates. SELLER accounts only. */
  @Get('dashboard')
  @UseGuards(JwtAuthGuard, SellerGuard)
  dashboard(@CurrentUser() user: AuthUser) {
    return this.seller.dashboard(user);
  }
}
