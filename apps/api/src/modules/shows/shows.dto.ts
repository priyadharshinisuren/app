import { IsOptional, IsString } from 'class-validator';

export class CreateShowDto {
  // sellerId comes from the JWT (see ShowsController), never the body.
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  scheduledAt?: string; // ISO date
}

export class PinProductDto {
  @IsString()
  productId!: string;
}
