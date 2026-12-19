import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  BecomeSellerDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  RegisterDto,
  RequestOtpDto,
  VerifyOtpDto,
} from './auth.dto';
import { AuthService } from './auth.service';
import type { AuthUser } from './auth.types';
import { CurrentUser } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  /** Rotates the refresh token: the presented one is revoked. */
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto);
  }

  /** Revokes the presented refresh token (idempotent). */
  @Post('logout')
  logout(@Body() dto: LogoutDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  /**
   * Upgrade a Buyer account to Seller (creates the seller profile).
   * Idempotent for existing sellers. Returns fresh tokens because
   * accountType is a JWT claim.
   */
  @Post('become-seller')
  @UseGuards(JwtAuthGuard)
  becomeSeller(@CurrentUser() user: AuthUser, @Body() dto: BecomeSellerDto) {
    return this.auth.becomeSeller(user.id, dto.shopName);
  }

  @Post('otp/request')
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.auth.requestOtp(dto);
  }

  @Post('otp/verify')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyOtp(dto);
  }
}
