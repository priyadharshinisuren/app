import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { AuctionsService } from './auctions.service';

/**
 * Background closing sweep: every few seconds, close LIVE auctions whose
 * endsAt has passed (winner order + notifications + auction_ended
 * broadcast happen in AuctionsService.closeAuction).
 *
 * The sweep is deliberately dumb and idempotent — closing is row-locked
 * and conditional in the service, so running it on multiple API instances
 * is safe (only one closer wins per auction). At larger scale this moves
 * to a Redis-backed queue with per-auction delayed jobs; the close logic
 * itself wouldn't change.
 */
@Injectable()
export class AuctionClosingService {
  private readonly logger = new Logger(AuctionClosingService.name);
  private sweeping = false;

  constructor(private readonly auctions: AuctionsService) {}

  @Interval(3_000)
  async sweep() {
    // Skip if the previous sweep is still running (slow DB); the next
    // tick picks up anything left due.
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const closed = await this.auctions.closeDueAuctions();
      if (closed > 0) {
        this.logger.log(`Closing sweep closed ${closed} auction(s).`);
      }
    } catch (err) {
      this.logger.error(`Closing sweep failed: ${(err as Error).message}`);
    } finally {
      this.sweeping = false;
    }
  }
}
