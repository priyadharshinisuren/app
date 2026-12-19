import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuctionClosingService } from './auction-closing.service';
import { AuctionsController } from './auctions.controller';
import { AuctionsGateway } from './auctions.gateway';
import { AuctionsService } from './auctions.service';

@Module({
  imports: [AuthModule],
  controllers: [AuctionsController],
  providers: [AuctionsService, AuctionsGateway, AuctionClosingService],
  exports: [AuctionsService],
})
export class AuctionsModule {}
