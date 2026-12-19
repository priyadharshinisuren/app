import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class CreateProductDto {
  // sellerId comes from the JWT (see ProductsController), never the body.
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(0)
  pricePaise!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  compareAtPaise?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsString()
  category?: string;
}
