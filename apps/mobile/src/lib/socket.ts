import { io, type Socket } from 'socket.io-client';
import { getValidAccessToken } from './auth';
import { getApiUrl, getCurrentUserId } from './settings';

// Typed Socket.IO client for the live room. Event shapes mirror the API
// gateway (apps/api/src/modules/auctions/auctions.gateway.ts) and the
// broadcast payloads in realtime-events.service.ts. Money is paise.

export interface ActiveAuction {
  id: string;
  productId: string;
  startPricePaise: number;
  currentPricePaise: number;
  minIncrementPaise: number;
  currentWinnerId: string | null;
  status: string;
  endsAt: string; // ISO, server clock
}

export interface PinnedProduct {
  id: string;
  title: string;
  pricePaise: number;
  compareAtPaise: number | null;
  imageUrls: string[];
}

export interface RoomChatMessage {
  id: string;
  showId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
  persisted: boolean;
}

export interface ShowState {
  showId: string;
  viewerCount: number;
  serverNow: string;
  activeAuction: ActiveAuction | null;
  /** Set when no auction is live but one recently ended (late joiners). */
  lastEndedAuction: AuctionEnded | null;
  pinnedProduct: PinnedProduct | null;
  recentChat: RoomChatMessage[];
}

export interface BidPlaced {
  showId: string;
  auctionId: string;
  bidderId: string;
  amountPaise: number;
  currentPricePaise: number;
  currentWinnerId: string | null;
  startPricePaise: number;
  minIncrementPaise: number;
  endsAt: string;
  extended: boolean;
  serverNow: string;
}

/** Authoritative close signal from the server (sweep/hammer/show end). */
export interface AuctionEnded {
  showId: string;
  auctionId: string;
  winnerId: string | null;
  winnerName: string | null;
  finalPricePaise: number;
  orderId: string | null;
  endedAt: string;
  serverNow: string;
}

export interface ServerToClientEvents {
  show_state: (state: ShowState) => void;
  viewer_count: (p: { showId: string; count: number; serverNow: string }) => void;
  chat_message: (msg: RoomChatMessage) => void;
  bid_placed: (bid: BidPlaced) => void;
  auction_extended: (p: {
    showId: string;
    auctionId: string;
    endsAt: string;
    serverNow: string;
  }) => void;
  auction_ended: (p: AuctionEnded) => void;
  auction_started: (p: {
    showId: string;
    activeAuction: ActiveAuction;
    serverNow: string;
  }) => void;
  product_pinned: (p: {
    showId: string;
    product: PinnedProduct;
    serverNow: string;
  }) => void;
  bid_rejected: (p: { auctionId: string | null; message: string }) => void;
  room_error: (p: { message: string }) => void;
}

export interface ClientToServerEvents {
  join_show: (
    p: { showId: string },
    ack?: (res: {
      ok: boolean;
      message?: string;
      authenticated?: boolean;
      userId?: string | null;
    }) => void,
  ) => void;
  leave_show: (p: { showId: string }) => void;
  chat_message: (
    p: { showId: string; text: string },
    ack?: (res: { ok: boolean; message?: string }) => void,
  ) => void;
  place_bid: (
    p: {
      showId: string;
      auctionId: string;
      amountPaise: number;
      idempotencyKey: string;
    },
    ack?: (res: { ok: boolean; message?: string }) => void,
  ) => void;
}

export type ShowSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Create (but don't auto-join) a socket to the API origin. The caller joins
 * the show room on every `connect` event so reconnects re-join + resync.
 * The JWT access token rides in the handshake (`auth.token`, re-read on
 * every reconnect so a refreshed token is used). No token = viewer-only:
 * the server allows watching but rejects chat/bids.
 */
export function createShowSocket(): ShowSocket {
  return io(getApiUrl(), {
    auth: (cb) => {
      void getValidAccessToken().then((token) => cb({ token: token ?? '' }));
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10_000,
  });
}

export function joinShow(
  socket: ShowSocket,
  showId: string,
  ack?: (res: { ok: boolean; authenticated?: boolean }) => void,
) {
  socket.emit('join_show', { showId }, ack);
}

/** Unique per bid attempt so retries/double-taps can't double-bid. */
export function newIdempotencyKey(): string {
  return `${getCurrentUserId()}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
