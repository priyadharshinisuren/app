import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { AccountType } from './auth.types';

// Runtime values for @IsEnum (the type alone can't validate).
export const ACCOUNT_TYPES: AccountType[] = ['BUYER', 'SELLER'];

export class RegisterDto {
  @IsString()
  @Length(1, 80)
  name!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  /** Buyer (default) or Seller login. SELLER also creates a seller profile. */
  @IsOptional()
  @IsEnum(ACCOUNT_TYPES)
  accountType?: AccountType;

  /** Seller shop name (SELLER only; derived from name when omitted). */
  @IsOptional()
  @IsString()
  @Length(1, 60)
  shopName?: string;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  /**
   * Which login the client used (Buyer/Seller selector). When provided
   * and it doesn't match the account's type, login returns 403 telling
   * the user to switch. Omit for a plain login.
   */
  @IsOptional()
  @IsEnum(ACCOUNT_TYPES)
  accountType?: AccountType;
}

export class BecomeSellerDto {
  /** Shop name for the new seller profile (derived from name if omitted). */
  @IsOptional()
  @IsString()
  @Length(1, 60)
  shopName?: string;
}

export class RefreshDto {
  @IsString()
  @MinLength(1)
  refreshToken!: string;
}

export class LogoutDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

// OTP sign-in (provider still stubbed — see AuthService). On verify it
// issues the same JWT pair as email/password login.
export class RequestOtpDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

export class VerifyOtpDto extends RequestOtpDto {
  @IsString()
  @Length(4, 8)
  code!: string;

  /** Buyer/Seller selector, same semantics as register/login. */
  @IsOptional()
  @IsEnum(ACCOUNT_TYPES)
  accountType?: AccountType;

  @IsOptional()
  @IsString()
  @Length(1, 60)
  shopName?: string;
}
