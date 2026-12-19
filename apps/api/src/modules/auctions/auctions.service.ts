import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Auction } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import { SHIPPING_PAISE } from '../orders/orders.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import type { CreateAuctionDto } from './auctions.dto';

/** Internal bid input: userId is always the authenticated user. */
export interface PlaceBidInput {
  userId: string;
  amountPaise: number;
  idempotencyKey?: string;
}

const ANTI_SNIPING_WINDOW_MS = 10_000;
const ANTI_SNIPING_EXTENSION_MS = 10_000;

export interface BidResult {
  auction: Auction;
  extended: boolean;
  duplicate: boolean;
}

export interface CloseResult {
  auction: Auction;
  /** True only for the call that actually flipped LIVE -> ENDED. */
  closedNow: boolean;
  /** True when it was already ENDED (idempotent re-close / lost race). */
  alreadyClosed: boolean;
  /** False when a non-forced close was attempted before endsAt. */
  due: boolean;
  winnerId: string | null;
  winnerName: string | null;
  finalPricePaise: number;
  orderId: string | null;
}

/**
 * Server-authoritative bidding. The client never decides who is winning:
 * every bid is validated inside a DB transaction that row-locks the auction,
 * so concurrent bids serialize and exactly one of them becomes the new
 * current price. See ARCHITECTURE.md section 5.
 */
@Injectable()
export class AuctionsService {
  private readonly logger = new Logger(AuctionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: RealtimeEventsService,
  ) {}

  async create(user: AuthUser, dto: CreateAuctionDto) {
    if (user.accountType !== 'SELLER') {
      throw new ForbiddenException(
        'Seller account required. Sign in with a Seller account, or ' +
          'upgrade via POST /auth/become-seller.',
      );
    }
    // Only the show's seller can start auctions in it, and only for
    // their own products.
    const [show, product] = await Promise.all([
      this.prisma.liveShow.findUnique({
        where: { id: dto.showId },
        select: { sellerId: true },
      }),
      this.prisma.product.findUnique({
        where: { id: dto.productId },
        select: { sellerId: true },
      }),
    ]);
    if (!show) throw new NotFoundException('Show not found');
    if (!product) throw new NotFoundException('Product not found');
    if (show.sellerId !== user.id || product.sellerId !== user.id) {
      throw new ForbiddenException(
        'Only the show seller can create auctions for their own products',
      );
    }
    const durationMs = (dto.durationSeconds ?? 60) * 1000;
    return this.prisma.auction.create({
      data: {
        showId: dto.showId,
        productId: dto.productId,
        startPricePaise: dto.startPricePaise,
        currentPricePaise: dto.startPricePaise,
        minIncrementPaise: dto.minIncrementPaise ?? 10000,
        status: 'LIVE',
        endsAt: new Date(Date.now() + durationMs),
      },
    });
  }

  /** Which show an auction belongs to (gateway room check), or null. */
  async findShowId(id: string): Promise<string | null> {
    const auction = await this.prisma.auction.findUnique({
      where: { id },
      select: { showId: true },
    });
    return auction?.showId ?? null;
  }

  async get(id: string) {
    const auction = await this.prisma.auction.findUnique({
      where: { id },
      include: { product: true, bids: { orderBy: { createdAt: 'desc' }, take: 20 } },
    });
    if (!auction) throw new NotFoundException('Auction not found');
    return auction;
  }

  async placeBid(auctionId: string, dto: PlaceBidInput): Promise<BidResult> {
    // Idempotent retry: a repeated key returns the current state unchanged.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.bid.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        const auction = await this.prisma.auction.findUniqueOrThrow({
          where: { id: auctionId },
        });
        return { auction, extended: false, duplicate: true };
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // Row lock: concurrent bids on this auction queue up here.
      // Aliases map snake_case columns back to Prisma field names.
      const rows = await tx.$queryRaw<Auction[]>`
        SELECT "id", "show_id" AS "showId", "product_id" AS "productId",
               "start_price_paise" AS "startPricePaise",
               "current_price_paise" AS "currentPricePaise",
               "min_increment_paise" AS "minIncrementPaise",
               "current_winner_id" AS "currentWinnerId",
               "status", "starts_at" AS "startsAt", "ends_at" AS "endsAt",
               "ended_at" AS "endedAt",
               "created_at" AS "createdAt", "updated_at" AS "updatedAt"
        FROM "auctions" WHERE "id" = ${auctionId} FOR UPDATE
      `;
      const auction = rows[0];
      if (!auction) throw new NotFoundException('Auction not found');

      const now = new Date();
      if (auction.status !== 'LIVE' || auction.endsAt <= now) {
        throw new BadRequestException('Auction is not live');
      }
      if (auction.currentWinnerId === dto.userId) {
        throw new BadRequestException('You are already the highest bidder');
      }
      const minNext = auction.currentPricePaise + auction.minIncrementPaise;
      // First bid may match the start price; later bids must clear the increment.
      const isFirstBid = auction.currentWinnerId === null;
      const required = isFirstBid ? auction.startPricePaise : minNext;
      if (dto.amountPaise < required) {
        throw new BadRequestException(
          `Bid must be at least ${required} paise`,
        );
      }
      // TODO: verify the bidder has a saved payment method before accepting.

      // Anti-sniping: a bid near the end extends the clock so others can respond.
      const msLeft = auction.endsAt.getTime() - now.getTime();
      const extended = msLeft <= ANTI_SNIPING_WINDOW_MS;
      const endsAt = extended
        ? new Date(auction.endsAt.getTime() + ANTI_SNIPING_EXTENSION_MS)
        : auction.endsAt;

      await tx.bid.create({
        data: {
          auctionId,
          userId: dto.userId,
          amountPaise: dto.amountPaise,
          idempotencyKey: dto.idempotencyKey,
        },
      });

      const updated = await tx.auction.update({
        where: { id: auctionId },
        data: {
          currentPricePaise: dto.amountPaise,
          currentWinnerId: dto.userId,
          endsAt,
        },
      });

      return { auction: updated, extended, duplicate: false };
    });
  }

  /**
   * Close an auction server-side: flip LIVE -> ENDED, create the winner
   * order (PENDING_PAYMENT + pending Payment placeholder until Razorpay),
   * decrement stock, notify winner + seller, and broadcast
   * `auction_ended` to the show room.
   *
   * Race-safe + idempotent: the auction row is locked (FOR UPDATE) inside
   * a transaction and the status flip is a conditional update, so the
   * sweep, a seller hammer, and show-end can race — only one call closes
   * it and broadcasts; the others see ENDED and return the existing
   * winner order. Order.auctionId is unique as a second line of defence.
   *
   * `force` closes before endsAt (seller hammer / show end). Without it,
   * closing before endsAt is a no-op — so anti-sniping extensions that
   * pushed endsAt out are always respected by the sweep.
   */
  async closeAuction(
    auctionId: string,
    opts: { force?: boolean } = {},
  ): Promise<CloseResult> {
    const result = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Auction[]>`
        SELECT "id", "show_id" AS "showId", "product_id" AS "productId",
               "start_price_paise" AS "startPricePaise",
               "current_price_paise" AS "currentPricePaise",
               "min_increment_paise" AS "minIncrementPaise",
               "current_winner_id" AS "currentWinnerId",
               "status", "starts_at" AS "startsAt", "ends_at" AS "endsAt",
               "ended_at" AS "endedAt",
               "created_at" AS "createdAt", "updated_at" AS "updatedAt"
        FROM "auctions" WHERE "id" = ${auctionId} FOR UPDATE
      `;
      const auction = rows[0];
      if (!auction) throw new NotFoundException('Auction not found');

      const base: CloseResult = {
        auction,
        closedNow: false,
        alreadyClosed: auction.status === 'ENDED',
        due: auction.endsAt <= new Date(),
        winnerId: auction.currentWinnerId,
        winnerName: null,
        finalPricePaise: auction.currentPricePaise,
        orderId: null,
      };

      if (auction.status !== 'LIVE') {
        // Already closed (or cancelled/pending): return existing outcome.
        const [order, winner] = await Promise.all([
          tx.order.findUnique({
            where: { auctionId },
            select: { id: true },
          }),
          auction.currentWinnerId
            ? tx.user.findUnique({
                where: { id: auction.currentWinnerId },
                select: { name: true, email: true },
              })
            : Promise.resolve(null),
        ]);
        return {
          ...base,
          orderId: order?.id ?? null,
          winnerName: winner?.name ?? winner?.email ?? null,
        } satisfies CloseResult;
      }

      if (!opts.force && !base.due) {
        // Not due yet (e.g. anti-sniping pushed endsAt out after the
        // sweep picked this id up). Leave it LIVE.
        return base;
      }

      const now = new Date();
      // Conditional flip: even without the row lock, only one closer wins.
      const flipped = await tx.auction.updateMany({
        where: { id: auctionId, status: 'LIVE' },
        data: { status: 'ENDED', endedAt: now },
      });
      if (flipped.count === 0) {
        const fresh = await tx.auction.findUniqueOrThrow({
          where: { id: auctionId },
        });
        const order = await tx.order.findUnique({
          where: { auctionId },
          select: { id: true },
        });
        return {
          ...base,
          auction: fresh,
          alreadyClosed: fresh.status === 'ENDED',
          orderId: order?.id ?? null,
        } satisfies CloseResult;
      }

      const ended: Auction = { ...auction, status: 'ENDED', endedAt: now };
      const winnerId = auction.currentWinnerId;
      if (!winnerId) {
        // No bids: ENDED, no order, broadcast winner=null.
        return { ...base, auction: ended, closedNow: true } satisfies CloseResult;
      }

      const [show, product, winner] = await Promise.all([
        tx.liveShow.findUniqueOrThrow({
          where: { id: auction.showId },
          select: { sellerId: true, title: true },
        }),
        tx.product.findUniqueOrThrow({
          where: { id: auction.productId },
          select: { title: true, stock: true },
        }),
        tx.user.findUnique({
          where: { id: winnerId },
          select: { name: true, email: true },
        }),
      ]);
      const winnerName = winner?.name ?? winner?.email ?? 'Winner';
      const finalPricePaise = auction.currentPricePaise;
      const totalPaise = finalPricePaise + SHIPPING_PAISE;

      const order = await tx.order.create({
        data: {
          buyerId: winnerId,
          sellerId: show.sellerId,
          auctionId,
          status: 'PENDING_PAYMENT',
          subtotalPaise: finalPricePaise,
          shippingPaise: SHIPPING_PAISE,
          totalPaise,
          items: {
            create: {
              productId: auction.productId,
              pricePaise: finalPricePaise,
              quantity: 1,
              source: 'AUCTION',
            },
          },
          payments: {
            // Placeholder until Razorpay: the winner pays from the
            // order screen; webhook will flip this to SUCCEEDED.
            create: { provider: 'none', status: 'PENDING', amountPaise: totalPaise },
          },
        },
        select: { id: true },
      });

      // Decrement stock, guarded so it never goes negative. If the item
      // was already out of stock the order still stands (seller must
      // fulfil or refund) — logged so it isn't silent.
      const stocked = await tx.product.updateMany({
        where: { id: auction.productId, stock: { gt: 0 } },
        data: { stock: { decrement: 1 } },
      });
      if (stocked.count === 0) {
        this.logger.warn(
          `Auction ${auctionId} won but product ${auction.productId} ` +
            'was out of stock; winner order created anyway.',
        );
      }

      const inr = (paise: number) =>
        `₹${(paise / 100).toLocaleString('en-IN')}`;
      await tx.notification.createMany({
        data: [
          {
            userId: winnerId,
            type: 'auction_won',
            title: 'You won! 🎉',
            body:
              `You won "${product.title}" for ${inr(finalPricePaise)} ` +
              `(+ ${inr(SHIPPING_PAISE)} shipping). Complete payment ` +
              'from your orders to get it shipped.',
          },
          {
            userId: show.sellerId,
            type: 'item_sold',
            title: 'Your item sold! 🔨',
            body:
              `"${product.title}" sold to ${winnerName} for ` +
              `${inr(finalPricePaise)} in "${show.title}". ` +
              'Payment is pending from the buyer.',
          },
        ],
      });

      return {
        ...base,
        auction: ended,
        closedNow: true,
        winnerName,
        orderId: order.id,
      } satisfies CloseResult;
    });

    // Broadcast only after the transaction commits, and only from the
    // call that actually closed it (no duplicate auction_ended events).
    if (result.closedNow) {
      this.events.auctionEnded({
        showId: result.auction.showId,
        auctionId: result.auction.id,
        winnerId: result.winnerId,
        winnerName: result.winnerName,
        finalPricePaise: result.finalPricePaise,
        orderId: result.orderId,
        endedAt: (result.auction.endedAt ?? new Date()).toISOString(),
      });
      this.logger.log(
        `Auction ${auctionId} closed: winner=${result.winnerId ?? 'none'} ` +
          `price=${result.finalPricePaise} order=${result.orderId ?? 'none'}`,
      );
    }
    return result;
  }

  /** Seller hammer: POST /auctions/:id/close (owner + SELLER only). */
  async closeForSeller(user: AuthUser, auctionId: string) {
    if (user.accountType !== 'SELLER') {
      throw new ForbiddenException(
        'Seller account required. Sign in with a Seller account, or ' +
          'upgrade via POST /auth/become-seller.',
      );
    }
    const auction = await this.prisma.auction.findUnique({
      where: { id: auctionId },
      select: { show: { select: { sellerId: true } } },
    });
    if (!auction) throw new NotFoundException('Auction not found');
    if (auction.show.sellerId !== user.id) {
      throw new ForbiddenException('Only the show seller can close this auction');
    }
    return this.closeAuction(auctionId, { force: true });
  }

  /** Close every LIVE auction in a show (seller ended the show). */
  async closeShowAuctions(showId: string): Promise<CloseResult[]> {
    const live = await this.prisma.auction.findMany({
      where: { showId, status: 'LIVE' },
      select: { id: true },
    });
    const results: CloseResult[] = [];
    for (const { id } of live) {
      results.push(await this.closeAuction(id, { force: true }));
    }
    return results;
  }

  /**
   * Closing sweep (called on an interval by AuctionClosingService):
   * close LIVE auctions whose endsAt has passed. Each close re-checks
   * endsAt under the row lock, so anti-sniping extensions are respected
   * and a bid racing the sweep either lands first (extending the clock)
   * or is rejected as not-live.
   */
  async closeDueAuctions(limit = 50): Promise<number> {
    const due = await this.prisma.auction.findMany({
      where: { status: 'LIVE', endsAt: { lte: new Date() } },
      select: { id: true },
      orderBy: { endsAt: 'asc' },
      take: limit,
    });
    let closed = 0;
    for (const { id } of due) {
      try {
        const result = await this.closeAuction(id);
        if (result.closedNow) closed += 1;
      } catch (err) {
        // One bad auction must not block the rest of the sweep.
        this.logger.error(
          `Failed to close auction ${id}: ${(err as Error).message}`,
        );
      }
    }
    return closed;
  }
}
