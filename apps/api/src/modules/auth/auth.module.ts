import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtStrategy } from './jwt.strategy';
import { SellerGuard } from './seller.guard';

// Secrets/expiry are passed per sign/verify call (see jwt.config.ts) so
// access and refresh tokens can use different secrets and TTLs.
@Module({
  imports: [PassportModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, JwtAuthGuard, SellerGuard],
  exports: [AuthService, JwtAuthGuard, SellerGuard],
})
export class AuthModule {}
