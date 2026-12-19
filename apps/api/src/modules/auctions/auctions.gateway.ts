import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import type { AuthUser } from '../auth/auth.types';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import { AuctionsService } from './auctions.service';

/**
 * Realtime live-room events.
 *
 * Clients emit:  join_show {showId}, leave_show {showId},
 *                chat_message {showId, text}, place_bid {showId, auctionId,
 *                amountPaise, idempotencyKey?}
 *                Identity comes from the JWT in the handshake
 *                (socket.io `auth: { token }` or Authorization header) —
 *                payload userId fields are ignored. Unauthenticated
 *                sockets may join and watch, but chat/bids are rejected
 *                until they sign in.
 * Server emits:  show_state (to the joining socket: viewer count, active
 *                auction, pinned product, recent chat), viewer_count,
 *                chat_message, bid_placed, auction_extended,
 *                auction_ended (closing sweep / seller hammer / show
 *                end — authoritative sold signal with winner + orderId),
 *                product_pinned, bid_rejected (bidder only), room_error
 *                (that socket only, for invalid join/chat payloads).
 * Handlers also return an ack object {ok, ...} if the client passes a
 * callback, which the smoke-test script uses.
 */

// Payload limits — chat/bids are untrusted input.
const MAX_ID_LEN = 128;
const MAX_CHAT_LEN = 500;
const CHAT_RATE_LIMIT = 10; // messages …
const CHAT_RATE_WINDOW_MS = 10_000; // … per 10s per socket
const RECENT_CHAT_LIMIT = 30;

interface SocketData {
  /** Verified JWT user, or null for an unauthenticated viewer. */
  authUser?: AuthUser | null;
  /** Memoized handshake verification (join may race handleConnection). */
  authPromise?: Promise<AuthUser | null>;
  showIds: Set<string>;
  chatTimestamps: number[];
}

type Ack = { ok: boolean; message?: string; [key: string]: unknown };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const cleanString = (v: unknown, maxLen: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length > 0 && s.length <= maxLen ? s : null;
};

@WebSocketGateway({
  // Dev-friendly: a phone on the LAN connects cross-origin. Restrict
  // origins before production. Handshake JWT auth is in authenticate().
  cors: { origin: '*', methods: ['GET', 'POST'] },
  transports: ['websocket', 'polling'],
  pingInterval: 25_000,
  pingTimeout: 20_000,
})
export class AuctionsGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(AuctionsGateway.name);
  // showId -> socket ids currently in the room. Tracked ourselves (not via
  // fetchSockets) so disconnect cleanup is exact and cheap.
  private readonly viewers = new Map<string, Set<string>>();

  constructor(
    private readonly auctions: AuctionsService,
    private readonly prisma: PrismaService,
    private readonly events: RealtimeEventsService,
    private readonly auth: AuthService,
  ) {}

  handleConnection(client: Socket) {
    // Kick off JWT verification immediately; handlers await the same
    // promise via requireAuth()/data.authPromise.
    void this.authenticate(client);
  }

  /** Verify the handshake JWT once per socket (null = viewer only). */
  private authenticate(client: Socket): Promise<AuthUser | null> {
    const data = this.data(client);
    if (!data.authPromise) {
      const handshakeAuth = client.handshake.auth as
        | { token?: unknown }
        | undefined;
      const header = client.handshake.headers.authorization;
      const token =
        typeof handshakeAuth?.token === 'string' && handshakeAuth.token
          ? handshakeAuth.token
          : header?.startsWith('Bearer ')
            ? header.slice('Bearer '.length)
            : undefined;
      data.authPromise = this.auth
        .verifyAccessToken(token)
        .then((user) => {
          data.authUser = user;
          return user;
        })
        .catch(() => {
          data.authUser = null;
          return null;
        });
    }
    return data.authPromise;
  }

  afterInit(server: Server) {
    // Lets REST controllers broadcast into rooms via RealtimeEventsService.
    this.events.registerServer(server);
  }

  private data(client: Socket): SocketData {
    const d = client.data as Partial<SocketData>;
    if (!d.showIds) d.showIds = new Set();
    if (!d.chatTimestamps) d.chatTimestamps = [];
    return d as SocketData;
  }

  private viewerCount(showId: string): number {
    return this.viewers.get(showId)?.size ?? 0;
  }

  private broadcastViewerCount(showId: string) {
    this.events.viewerCount(showId, this.viewerCount(showId));
  }

  private removeFromShow(client: Socket, showId: string) {
    const set = this.viewers.get(showId);
    if (set) {
      set.delete(client.id);
      if (set.size === 0) this.viewers.delete(showId);
    }
    this.data(client).showIds.delete(showId);
  }

  handleDisconnect(client: Socket) {
    // Socket.IO has already emptied client.rooms by now, so use our own
    // tracking to tell each affected room the new viewer count.
    for (const showId of [...this.data(client).showIds]) {
      this.removeFromShow(client, showId);
      this.broadcastViewerCount(showId);
    }
  }

  @SubscribeMessage('join_show')
  async joinShow(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack> {
    if (!isRecord(payload)) return this.roomError(client, 'Invalid join_show payload');
    const showId = cleanString(payload.showId, MAX_ID_LEN);
    if (!showId) {
      return this.roomError(client, 'join_show needs showId');
    }

    const show = await this.prisma.liveShow.findUnique({ where: { id: showId } });
    if (!show) return this.roomError(client, 'Show not found');

    // Viewing is public; identity (if any) is the verified JWT user.
    const authUser = await this.authenticate(client);
    const data = this.data(client);
    await client.join(this.events.room(showId));
    if (!this.viewers.has(showId)) this.viewers.set(showId, new Set());
    this.viewers.get(showId)!.add(client.id);
    data.showIds.add(showId);

    this.broadcastViewerCount(showId);
    const state = await this.showState(showId);
    client.emit('show_state', state);
    return {
      ok: true,
      authenticated: authUser !== null,
      userId: authUser?.id ?? null,
      ...state,
    };
  }

  @SubscribeMessage('leave_show')
  async leaveShow(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack> {
    if (!isRecord(payload)) return { ok: false, message: 'Invalid leave_show payload' };
    const showId = cleanString(payload.showId, MAX_ID_LEN);
    if (!showId) return { ok: false, message: 'leave_show needs showId' };
    await client.leave(this.events.room(showId));
    this.removeFromShow(client, showId);
    this.broadcastViewerCount(showId);
    return { ok: true };
  }

  @SubscribeMessage('chat_message')
  async chat(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack> {
    if (!isRecord(payload)) return this.roomError(client, 'Invalid chat_message payload');
    const showId = cleanString(payload.showId, MAX_ID_LEN);
    const text = cleanString(payload.text, MAX_CHAT_LEN);
    const data = this.data(client);
    if (!showId || !text) {
      return this.roomError(client, `Chat needs showId and 1-${MAX_CHAT_LEN} chars of text`);
    }
    if (!data.showIds.has(showId)) {
      return this.roomError(client, 'Join the show before chatting');
    }
    const authUser = await this.authenticate(client);
    if (!authUser) {
      return this.roomError(client, 'Sign in to chat');
    }
    // Simple per-socket rate limit.
    const now = Date.now();
    data.chatTimestamps = data.chatTimestamps.filter(
      (t) => now - t < CHAT_RATE_WINDOW_MS,
    );
    if (data.chatTimestamps.length >= CHAT_RATE_LIMIT) {
      return this.roomError(client, 'Slow down - too many messages');
    }
    data.chatTimestamps.push(now);

    const userName = authUser.name ?? 'viewer';

    let id = `tmp_${client.id}_${now}`;
    let createdAt = new Date(now);
    let persisted = false;
    try {
      const saved = await this.prisma.chatMessage.create({
        data: { showId, userId: authUser.id, body: text },
      });
      id = saved.id;
      createdAt = saved.createdAt;
      persisted = true;
    } catch (err) {
      this.logger.warn(
        `Chat not persisted for show ${showId} (user ${authUser.id}): ${
          err instanceof Error ? err.message : err
        }`,
      );
    }

    this.events.chatMessage({
      id,
      showId,
      userId: authUser.id,
      userName,
      text,
      createdAt: createdAt.toISOString(),
      persisted,
    });
    return { ok: true, id, persisted };
  }

  @SubscribeMessage('place_bid')
  async placeBid(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack> {
    const reject = (auctionId: string | null, message: string): Ack => {
      client.emit('bid_rejected', { auctionId, message });
      return { ok: false, message };
    };
    if (!isRecord(payload)) return reject(null, 'Invalid place_bid payload');
    const showId = cleanString(payload.showId, MAX_ID_LEN);
    const auctionId = cleanString(payload.auctionId, MAX_ID_LEN);
    const amountPaise = payload.amountPaise;
    const idempotencyKey =
      cleanString(payload.idempotencyKey, MAX_ID_LEN) ?? undefined;
    const data = this.data(client);

    if (!showId || !auctionId) return reject(auctionId, 'place_bid needs showId and auctionId');
    if (
      typeof amountPaise !== 'number' ||
      !Number.isInteger(amountPaise) ||
      amountPaise < 1
    ) {
      return reject(auctionId, 'Bid amount must be a positive integer (paise)');
    }
    if (!data.showIds.has(showId)) {
      return reject(auctionId, 'Join the show before bidding');
    }
    const authUser = await this.authenticate(client);
    if (!authUser) {
      return reject(auctionId, 'Sign in to bid');
    }
    // The auction must belong to the room the bid is broadcast to.
    const auctionShowId = await this.auctions.findShowId(auctionId);
    if (!auctionShowId) return reject(auctionId, 'Auction not found');
    if (auctionShowId !== showId) {
      return reject(auctionId, 'Auction does not belong to this show');
    }

    try {
      const { auction, extended, duplicate } = await this.auctions.placeBid(
        auctionId,
        { userId: authUser.id, amountPaise, idempotencyKey },
      );
      if (!duplicate) {
        this.events.bidPlaced({
          auction,
          bidderId: authUser.id,
          amountPaise,
          extended,
        });
      }
      return {
        ok: true,
        duplicate,
        extended,
        currentPricePaise: auction.currentPricePaise,
        currentWinnerId: auction.currentWinnerId,
        endsAt: auction.endsAt.toISOString(),
      };
    } catch (err) {
      return reject(
        auctionId,
        err instanceof Error ? err.message : 'Bid rejected',
      );
    }
  }

  private roomError(client: Socket, message: string): Ack {
    client.emit('room_error', { message });
    return { ok: false, message };
  }

  /** Snapshot a joining/reconnecting client needs to render the room. */
  private async showState(showId: string) {
    const [auction, lastEnded, pinned, recentChat] = await Promise.all([
      this.prisma.auction.findFirst({
        where: { showId, status: 'LIVE' },
        orderBy: { createdAt: 'desc' },
      }),
      // Late joiners still see who won the last lot (and the winner
      // still gets their View order action) without the live event.
      this.prisma.auction.findFirst({
        where: { showId, status: 'ENDED' },
        orderBy: { endedAt: 'desc' },
        include: {
          currentWinner: { select: { name: true, email: true } },
          order: { select: { id: true } },
        },
      }),
      this.prisma.showProduct.findFirst({
        where: { showId, isPinned: true },
        include: { product: true },
      }),
      this.prisma.chatMessage.findMany({
        where: { showId },
        orderBy: { createdAt: 'desc' },
        take: RECENT_CHAT_LIMIT,
        include: { user: { select: { name: true } } },
      }),
    ]);
    return {
      showId,
      viewerCount: this.viewerCount(showId),
      serverNow: new Date().toISOString(),
      activeAuction: auction
        ? {
            id: auction.id,
            productId: auction.productId,
            startPricePaise: auction.startPricePaise,
            currentPricePaise: auction.currentPricePaise,
            minIncrementPaise: auction.minIncrementPaise,
            currentWinnerId: auction.currentWinnerId,
            status: auction.status,
            endsAt: auction.endsAt.toISOString(),
          }
        : null,
      lastEndedAuction:
        !auction && lastEnded
          ? {
              showId,
              auctionId: lastEnded.id,
              winnerId: lastEnded.currentWinnerId,
              winnerName:
                lastEnded.currentWinner?.name ??
                lastEnded.currentWinner?.email ??
                null,
              finalPricePaise: lastEnded.currentPricePaise,
              orderId: lastEnded.order?.id ?? null,
              endedAt: (lastEnded.endedAt ?? lastEnded.endsAt).toISOString(),
              serverNow: new Date().toISOString(),
            }
          : null,
      pinnedProduct: pinned
        ? {
            id: pinned.product.id,
            title: pinned.product.title,
            pricePaise: pinned.product.pricePaise,
            compareAtPaise: pinned.product.compareAtPaise,
            imageUrls: pinned.product.imageUrls,
          }
        : null,
      recentChat: recentChat.reverse().map((m) => ({
        id: m.id,
        showId,
        userId: m.userId,
        userName: m.user.name ?? 'viewer',
        text: m.body,
        createdAt: m.createdAt.toISOString(),
        persisted: true,
      })),
    };
  }
}
