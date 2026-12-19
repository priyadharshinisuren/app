import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SellerGuard } from '../auth/seller.guard';
import { CreateShowDto, PinProductDto } from './shows.dto';
import { ShowsService } from './shows.service';

@Controller('shows')
export class ShowsController {
  constructor(private readonly shows: ShowsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, SellerGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateShowDto) {
    return this.shows.create(user, dto);
  }

  /** Live + scheduled discovery cards for Home (?category=&q=). */
  @Get('live')
  listLive(@Query('category') category?: string, @Query('q') q?: string) {
    return this.shows.listLive(category, q);
  }

  /** Shows by status, e.g. GET /shows?status=scheduled. */
  @Get()
  list(
    @Query('status') status?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
  ) {
    return this.shows.list(status, category, q);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.shows.get(id);
  }

  @Get(':id/auction')
  getActiveAuction(@Param('id') id: string) {
    return this.shows.getActiveAuction(id);
  }

  @Post(':id/start')
  @UseGuards(JwtAuthGuard, SellerGuard)
  start(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.shows.start(user, id);
  }

  @Post(':id/end')
  @UseGuards(JwtAuthGuard, SellerGuard)
  end(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.shows.end(user, id);
  }

  @Post(':id/pin')
  @UseGuards(JwtAuthGuard, SellerGuard)
  pin(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PinProductDto,
  ) {
    return this.shows.pinProduct(user, id, dto.productId);
  }
}
