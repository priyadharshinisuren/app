import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class CreateAuctionDto {
  @IsString()
  showId!: string;

  @IsString()
  productId!: string;

  @IsInt()
  @Min(0)
  startPricePaise!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  minIncrementPaise?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  durationSeconds?: number;
}

export class PlaceBidDto {
  // Bidder identity comes from the JWT / socket handshake, never the body.
  @IsInt()
  @Min(1)
  amountPaise!: number;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
