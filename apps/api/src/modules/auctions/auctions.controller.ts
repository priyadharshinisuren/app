import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SellerGuard } from '../auth/seller.guard';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { CreateAuctionDto, PlaceBidDto } from './auctions.dto';
import { AuctionsService } from './auctions.service';

@Controller('auctions')
export class AuctionsController {
  constructor(
    private readonly auctions: AuctionsService,
    private readonly events: RealtimeEventsService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard, SellerGuard)
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateAuctionDto) {
    const auction = await this.auctions.create(user, dto);
    this.events.auctionStarted(auction);
    return auction;
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.auctions.get(id);
  }

  /**
   * Seller hammer: end this auction now (winner order + auction_ended
   * broadcast, same path as the closing sweep). Idempotent — closing an
   * already-ended auction returns the existing outcome.
   */
  @Post(':id/close')
  @UseGuards(JwtAuthGuard, SellerGuard)
  close(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.auctions.closeForSeller(user, id);
  }

  @Post(':id/bid')
  @UseGuards(JwtAuthGuard)
  async bid(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PlaceBidDto,
  ) {
    const result = await this.auctions.placeBid(id, { ...dto, userId: user.id });
    // Broadcast to the live room exactly like a socket-placed bid, so REST
    // bidders are visible to everyone watching in real time.
    if (!result.duplicate) {
      this.events.bidPlaced({
        auction: result.auction,
        bidderId: user.id,
        amountPaise: dto.amountPaise,
        extended: result.extended,
      });
    }
    return result;
  }
}
