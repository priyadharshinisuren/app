import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuctionsService } from '../auctions/auctions.service';
import type { AuthUser } from '../auth/auth.types';
import {
  sellerSummarySelect,
  showSummary,
} from '../catalog/catalog.views';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import type { CreateShowDto } from './shows.dto';

@Injectable()
export class ShowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: RealtimeEventsService,
    private readonly auctions: AuctionsService,
  ) {}

  async create(user: AuthUser, dto: CreateShowDto) {
    // SellerGuard enforces this too; no silent Buyer->Seller upgrade
    // (that goes through POST /auth/become-seller).
    if (user.accountType !== 'SELLER') {
      throw new ForbiddenException(
        'Seller account required. Sign in with a Seller account, or ' +
          'upgrade via POST /auth/become-seller.',
      );
    }
    return this.prisma.liveShow.create({
      data: {
        sellerId: user.id,
        title: dto.title,
        scheduledAt: dto.scheduledAt ? new Date(dto.scheduledAt) : null,
      },
    });
  }

  /** Load a show and require the caller to be its seller (403 otherwise). */
  private async requireOwnedShow(user: AuthUser, id: string) {
    const show = await this.prisma.liveShow.findUnique({ where: { id } });
    if (!show) throw new NotFoundException('Show not found');
    if (show.sellerId !== user.id) {
      throw new ForbiddenException('Only the show seller can do that');
    }
    return show;
  }

  /**
   * Discovery cards for Home. `listLive` returns LIVE + SCHEDULED shows
   * (live first) so Home can show what's on now and what's coming up;
   * `list` filters by an explicit status (e.g. ?status=scheduled).
   * Category comes from the pinned product; q matches title, shop name,
   * seller name, and pinned/queued product titles + categories.
   */
  private async listCards(opts: {
    statuses: ('LIVE' | 'SCHEDULED' | 'ENDED')[];
    category?: string;
    q?: string;
  }) {
    const q = opts.q?.trim();
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    const shows = await this.prisma.liveShow.findMany({
      where: {
        status: { in: opts.statuses },
        ...(opts.category && opts.category !== 'For You' && opts.category !== 'All'
          ? {
              showProducts: {
                some: { product: { category: opts.category } },
              },
            }
          : {}),
        ...(contains
          ? {
              OR: [
                { title: contains },
                { seller: { sellerProfile: { shopName: contains } } },
                { seller: { name: contains } },
                { showProducts: { some: { product: { title: contains } } } },
                { showProducts: { some: { product: { category: contains } } } },
              ],
            }
          : {}),
      },
      include: {
        // Select, not include: full seller rows carry passwordHash.
        seller: { select: sellerSummarySelect },
        showProducts: {
          orderBy: { pinOrder: 'asc' },
          include: { product: true },
        },
        auctions: { where: { status: 'LIVE' } },
      },
      take: 60,
    });
    return shows
      .map((s) => showSummary(s, this.events.getViewerCount(s.id)))
      .sort((a, b) => {
        // Live first (most viewers first), then soonest scheduled.
        if (a.status !== b.status) return a.status === 'LIVE' ? -1 : 1;
        if (a.status === 'LIVE') return b.viewerCount - a.viewerCount;
        return (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? '');
      });
  }

  listLive(category?: string, q?: string) {
    return this.listCards({ statuses: ['LIVE', 'SCHEDULED'], category, q });
  }

  list(status?: string, category?: string, q?: string) {
    const normalized = status?.toUpperCase();
    const statuses: ('LIVE' | 'SCHEDULED' | 'ENDED')[] =
      normalized === 'LIVE' || normalized === 'SCHEDULED' || normalized === 'ENDED'
        ? [normalized]
        : ['LIVE', 'SCHEDULED'];
    return this.listCards({ statuses: [...statuses], category, q });
  }

  async get(id: string) {
    const show = await this.prisma.liveShow.findUnique({
      where: { id },
      include: {
        // Select, not include: full seller rows carry passwordHash, and
        // the full seller profile carries payoutRef.
        seller: { select: sellerSummarySelect },
        showProducts: { include: { product: true }, orderBy: { pinOrder: 'asc' } },
        auctions: { where: { status: 'LIVE' } },
      },
    });
    if (!show) throw new NotFoundException('Show not found');
    // Convenience fields so the mobile live room can render without digging
    // through relations: what's pinned, and the auction to bid on.
    const pinned = show.showProducts.find((sp) => sp.isPinned);
    const active = [...show.auctions].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    )[0];
    return {
      ...show,
      pinnedProduct: pinned ? pinned.product : null,
      activeAuction: active ? this.auctionView(active) : null,
      serverNow: new Date().toISOString(),
    };
  }

  /**
   * GET /shows/:id/auction — just what a joining/reconnecting client needs:
   * the active auction (or null), the pinned product, and server time for
   * countdown clock-skew correction.
   */
  async getActiveAuction(id: string) {
    const show = await this.prisma.liveShow.findUnique({ where: { id } });
    if (!show) throw new NotFoundException('Show not found');
    const [auction, lastEnded, pinned] = await Promise.all([
      this.prisma.auction.findFirst({
        where: { showId: id, status: 'LIVE' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.auction.findFirst({
        where: { showId: id, status: 'ENDED' },
        orderBy: { endedAt: 'desc' },
        include: {
          currentWinner: { select: { name: true, email: true } },
          order: { select: { id: true } },
        },
      }),
      this.prisma.showProduct.findFirst({
        where: { showId: id, isPinned: true },
        include: { product: true },
      }),
    ]);
    return {
      showId: id,
      showStatus: show.status,
      serverNow: new Date().toISOString(),
      activeAuction: auction ? this.auctionView(auction) : null,
      lastEndedAuction:
        !auction && lastEnded
          ? {
              showId: id,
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
    };
  }

  private auctionView(auction: {
    id: string;
    productId: string;
    startPricePaise: number;
    currentPricePaise: number;
    minIncrementPaise: number;
    currentWinnerId: string | null;
    status: string;
    endsAt: Date;
  }) {
    return {
      id: auction.id,
      productId: auction.productId,
      startPricePaise: auction.startPricePaise,
      currentPricePaise: auction.currentPricePaise,
      minIncrementPaise: auction.minIncrementPaise,
      currentWinnerId: auction.currentWinnerId,
      status: auction.status,
      endsAt: auction.endsAt.toISOString(),
    };
  }

  async start(user: AuthUser, id: string) {
    const show = await this.requireOwnedShow(user, id);
    // LiveKit rooms are created implicitly when the first participant joins
    // with a token; we just pin the room name (show_<id>) on the show. The
    // seller then fetches a host token from POST /shows/:id/livekit-token.
    return this.prisma.liveShow.update({
      where: { id },
      data: {
        status: 'LIVE',
        startedAt: new Date(),
        roomId: show.roomId ?? `show_${show.id}`,
      },
    });
  }

  async end(user: AuthUser, id: string) {
    await this.requireOwnedShow(user, id);
    // Hammer falls on every live auction first: winners get their
    // orders/notifications and the room gets auction_ended, then the
    // show itself ends.
    const closed = await this.auctions.closeShowAuctions(id);
    const show = await this.prisma.liveShow.update({
      where: { id },
      data: { status: 'ENDED', endedAt: new Date() },
    });
    return { ...show, closedAuctions: closed.length };
  }

  async pinProduct(user: AuthUser, showId: string, productId: string) {
    await this.requireOwnedShow(user, showId);
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { sellerId: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    if (product.sellerId !== user.id) {
      throw new ForbiddenException('You can only pin your own products');
    }
    await this.prisma.showProduct.updateMany({
      where: { showId },
      data: { isPinned: false },
    });
    const pinned = await this.prisma.showProduct.upsert({
      where: { showId_productId: { showId, productId } },
      update: { isPinned: true },
      create: { showId, productId, isPinned: true },
      include: { product: true },
    });
    // Everyone in the room sees the new pinned product immediately.
    this.events.productPinned({
      showId,
      product: {
        id: pinned.product.id,
        title: pinned.product.title,
        pricePaise: pinned.product.pricePaise,
        compareAtPaise: pinned.product.compareAtPaise,
        imageUrls: pinned.product.imageUrls,
      },
    });
    return pinned;
  }
}
