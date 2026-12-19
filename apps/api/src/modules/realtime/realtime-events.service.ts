import { Injectable, Logger } from '@nestjs/common';
import type { Auction } from '@prisma/client';
import type { Server } from 'socket.io';

/**
 * Single place that broadcasts realtime room events to Socket.IO clients.
 *
 * The gateway registers its Socket.IO server here on init; REST controllers
 * (auction bids, product pinning) inject this service to broadcast the same
 * events the gateway path emits — so a bid placed over REST shows up live in
 * the room exactly like a bid placed over the socket. Keeping the server
 * reference in this leaf service avoids circular deps between the gateway,
 * auctions, and shows modules.
 *
 * Room naming: `show:{showId}` (same as the gateway's join_show).
 */

export interface BidPlacedPayload {
  showId: string;
  auctionId: string;
  bidderId: string;
  amountPaise: number;
  currentPricePaise: number;
  currentWinnerId: string | null;
  startPricePaise: number;
  minIncrementPaise: number;
  endsAt: string; // ISO
  extended: boolean;
  serverNow: string; // ISO — lets clients correct clock skew for countdown
}

export interface ChatMessagePayload {
  id: string;
  showId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string; // ISO
  persisted: boolean;
}

export interface AuctionEndedPayload {
  showId: string;
  auctionId: string;
  /** Null when the auction closed with no bids. */
  winnerId: string | null;
  winnerName: string | null;
  /** Winning bid in paise (start price when there were no bids). */
  finalPricePaise: number;
  /** Winner order id, null when there was no winner. */
  orderId: string | null;
  endedAt: string; // ISO
  serverNow: string;
}

export interface ProductPinnedPayload {
  showId: string;
  product: {
    id: string;
    title: string;
    pricePaise: number;
    compareAtPaise: number | null;
    imageUrls: string[];
  };
  serverNow: string;
}

@Injectable()
export class RealtimeEventsService {
  private readonly logger = new Logger(RealtimeEventsService.name);
  private server: Server | null = null;
  // Latest room sizes reported by the gateway, so REST discovery
  // (GET /shows/live, /feed) can show real viewer counts.
  private readonly viewerCounts = new Map<string, number>();

  getViewerCount(showId: string): number {
    return this.viewerCounts.get(showId) ?? 0;
  }

  /** Called by the gateway once Socket.IO is up. */
  registerServer(server: Server) {
    this.server = server;
  }

  room(showId: string) {
    return `show:${showId}`;
  }

  private emit(showId: string, event: string, payload: unknown) {
    if (!this.server) {
      // Gateway not initialised yet (or websockets disabled): broadcasting
      // is best-effort and must never fail the REST request that caused it.
      this.logger.warn(`Dropping ${event} for show ${showId}: no socket server`);
      return;
    }
    this.server.to(this.room(showId)).emit(event, payload);
  }

  viewerCount(showId: string, count: number) {
    if (count > 0) this.viewerCounts.set(showId, count);
    else this.viewerCounts.delete(showId);
    this.emit(showId, 'viewer_count', { showId, count, serverNow: new Date().toISOString() });
  }

  chatMessage(payload: ChatMessagePayload) {
    this.emit(payload.showId, 'chat_message', payload);
  }

  bidPlaced(args: {
    auction: Auction;
    bidderId: string;
    amountPaise: number;
    extended: boolean;
  }) {
    const { auction } = args;
    const payload: BidPlacedPayload = {
      showId: auction.showId,
      auctionId: auction.id,
      bidderId: args.bidderId,
      amountPaise: args.amountPaise,
      currentPricePaise: auction.currentPricePaise,
      currentWinnerId: auction.currentWinnerId,
      startPricePaise: auction.startPricePaise,
      minIncrementPaise: auction.minIncrementPaise,
      endsAt: auction.endsAt.toISOString(),
      extended: args.extended,
      serverNow: new Date().toISOString(),
    };
    this.emit(auction.showId, 'bid_placed', payload);
    if (args.extended) {
      this.emit(auction.showId, 'auction_extended', {
        showId: auction.showId,
        auctionId: auction.id,
        endsAt: auction.endsAt.toISOString(),
        serverNow: payload.serverNow,
      });
    }
  }

  /** A new auction went live in the room (clients swap their bid target). */
  auctionStarted(auction: Auction) {
    this.emit(auction.showId, 'auction_started', {
      showId: auction.showId,
      activeAuction: {
        id: auction.id,
        productId: auction.productId,
        startPricePaise: auction.startPricePaise,
        currentPricePaise: auction.currentPricePaise,
        minIncrementPaise: auction.minIncrementPaise,
        currentWinnerId: auction.currentWinnerId,
        status: auction.status,
        endsAt: auction.endsAt.toISOString(),
      },
      serverNow: new Date().toISOString(),
    });
  }

  /**
   * Auction closed server-side (sweep, seller hammer, or show end).
   * This is the only authoritative "sold" signal — clients show
   * "Closing…" at zero and wait for this before declaring a winner.
   */
  auctionEnded(payload: Omit<AuctionEndedPayload, 'serverNow'>) {
    this.emit(payload.showId, 'auction_ended', {
      ...payload,
      serverNow: new Date().toISOString(),
    } satisfies AuctionEndedPayload);
  }

  productPinned(payload: Omit<ProductPinnedPayload, 'serverNow'>) {
    this.emit(payload.showId, 'product_pinned', {
      ...payload,
      serverNow: new Date().toISOString(),
    } satisfies ProductPinnedPayload);
  }
}
