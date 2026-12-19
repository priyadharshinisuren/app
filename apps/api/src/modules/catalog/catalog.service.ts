import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeEventsService } from '../realtime/realtime-events.service';
import {
  FIXED_CATEGORIES,
  categorySlug,
  productSummary,
  sellerSummary,
  sellerSummarySelect,
  showCategory,
  showSummary,
} from './catalog.views';

// Public discovery: categories, mixed feed, combined search.
// No auth required to browse. Scoring is deliberately simple
// (live first, then recency/engagement) until a ranking model lands.

const showInclude = {
  seller: { select: sellerSummarySelect },
  showProducts: {
    orderBy: { pinOrder: 'asc' as const },
    include: { product: true },
  },
  auctions: { where: { status: 'LIVE' as const } },
};

const productInclude = { seller: { select: sellerSummarySelect } };

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: RealtimeEventsService,
  ) {}

  /** Fixed category list merged with live product/show counts. */
  async categories() {
    const [productCounts, shows] = await Promise.all([
      this.prisma.product.groupBy({
        by: ['category'],
        where: { status: 'ACTIVE' },
        _count: { _all: true },
      }),
      this.prisma.liveShow.findMany({
        where: { status: { in: ['LIVE', 'SCHEDULED'] } },
        include: showInclude,
      }),
    ]);
    const products = new Map(productCounts.map((c) => [c.category, c._count._all]));
    const showCounts = new Map<string, number>();
    for (const show of shows) {
      const category = showCategory(show);
      showCounts.set(category, (showCounts.get(category) ?? 0) + 1);
    }
    const labels = new Set<string>([
      ...FIXED_CATEGORIES.map((c) => c.label),
      ...products.keys(),
      ...showCounts.keys(),
    ]);
    return [...labels].map((label) => {
      const fixed = FIXED_CATEGORIES.find((c) => c.label === label);
      const productCount = products.get(label) ?? 0;
      const showCount = showCounts.get(label) ?? 0;
      return {
        id: categorySlug(label),
        label,
        name: label,
        emoji: fixed?.emoji ?? '🛍️',
        color: fixed?.color ?? '#ffe3ee',
        productCount,
        showCount,
        count: productCount + showCount,
      };
    });
  }

  /**
   * Mixed feed: live shows first, then shoppable videos/products.
   * Cursor is an opaque offset into the scored list (fine at MVP scale;
   * swap for keyset pagination when ranking becomes a model).
   */
  async feed(opts: { cursor?: string; category?: string; limit?: number }) {
    const limit = Math.min(Math.max(opts.limit ?? 10, 1), 30);
    const offset = Math.max(parseInt(opts.cursor ?? '0', 10) || 0, 0);
    const category =
      opts.category && opts.category !== 'For You' && opts.category !== 'All'
        ? opts.category
        : undefined;
    const now = Date.now();
    const recency = (d: Date) =>
      Math.max(0, 48 - (now - d.getTime()) / 3_600_000); // decays over 2 days

    const [shows, videos, products] = await Promise.all([
      this.prisma.liveShow.findMany({
        where: { status: 'LIVE' },
        include: showInclude,
        orderBy: { startedAt: 'desc' },
        take: 50,
      }),
      this.prisma.video.findMany({
        include: {
          seller: { select: sellerSummarySelect },
          product: { include: productInclude },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.product.findMany({
        where: {
          status: 'ACTIVE',
          ...(category ? { category } : {}),
        },
        include: productInclude,
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    type Item = ReturnType<typeof this.liveItem> | ReturnType<typeof this.videoItem> | ReturnType<typeof this.productItem>;
    const items: (Item & { score: number; createdAtMs: number })[] = [];

    for (const show of shows) {
      const summary = showSummary(show, this.events.getViewerCount(show.id));
      if (category && summary.category !== category) continue;
      if (!summary.pinnedProduct) continue; // feed cards are shoppable
      items.push({
        ...this.liveItem(summary),
        score: 1000 + summary.viewerCount + recency(show.startedAt ?? show.createdAt),
        createdAtMs: (show.startedAt ?? show.createdAt).getTime(),
      });
    }
    for (const video of videos) {
      if (!video.product) continue;
      if (category && video.product.category !== category) continue;
      items.push({
        ...this.videoItem(video),
        score: 500 + Math.min(video.likeCount / 100, 100) + recency(video.createdAt),
        createdAtMs: video.createdAt.getTime(),
      });
    }
    for (const product of products) {
      items.push({
        ...this.productItem(product),
        score: 100 + recency(product.createdAt) + (product.stock > 0 ? 5 : 0),
        createdAtMs: product.createdAt.getTime(),
      });
    }

    items.sort(
      (a, b) => b.score - a.score || b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id),
    );
    const page = items.slice(offset, offset + limit);
    return {
      items: page.map(({ score: _score, createdAtMs: _ms, ...item }) => item),
      nextCursor: offset + limit < items.length ? String(offset + limit) : null,
    };
  }

  private liveItem(show: ReturnType<typeof showSummary>) {
    return {
      id: `live:${show.id}`,
      type: 'live' as const,
      kind: 'live' as const,
      caption: show.title,
      likes: 0,
      viewCount: show.viewerCount,
      viewerCount: show.viewerCount,
      showId: show.id,
      videoId: null as string | null,
      seller: show.seller,
      product: show.pinnedProduct!,
      show,
      createdAt: show.startedAt ?? show.createdAt,
    };
  }

  private videoItem(video: {
    id: string;
    caption: string;
    likeCount: number;
    viewCount: number;
    playbackUrl: string;
    thumbnailUrl: string | null;
    createdAt: Date;
    seller: Parameters<typeof sellerSummary>[0];
    product: Parameters<typeof productSummary>[0] | null;
  }) {
    return {
      id: `video:${video.id}`,
      type: 'video' as const,
      kind: 'video' as const,
      caption: video.caption,
      likes: video.likeCount,
      viewCount: video.viewCount,
      viewerCount: undefined as number | undefined,
      showId: undefined as string | undefined,
      videoId: video.id as string | null,
      playbackUrl: video.playbackUrl,
      thumbnailUrl: video.thumbnailUrl,
      seller: sellerSummary(video.seller),
      product: productSummary(video.product!),
      show: null,
      createdAt: video.createdAt.toISOString(),
    };
  }

  private productItem(product: Parameters<typeof productSummary>[0] & {
    seller: Parameters<typeof sellerSummary>[0];
  }) {
    const summary = productSummary(product);
    return {
      id: `product:${product.id}`,
      type: 'product' as const,
      kind: 'product' as const,
      caption: product.title,
      likes: 0,
      viewCount: 0,
      viewerCount: undefined as number | undefined,
      showId: undefined as string | undefined,
      videoId: null as string | null,
      seller: sellerSummary(product.seller),
      product: summary,
      show: null,
      createdAt: summary.createdAt,
    };
  }

  /** Combined search: products, live/scheduled shows, sellers. */
  async search(q: string) {
    const query = q.trim();
    if (!query) return { query, products: [], shows: [], sellers: [] };
    const contains = { contains: query, mode: 'insensitive' as const };
    const [products, shows, sellers] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { title: contains },
            { description: contains },
            { category: contains },
            { seller: { sellerProfile: { shopName: contains } } },
          ],
        },
        include: productInclude,
        orderBy: { createdAt: 'desc' },
        take: 24,
      }),
      this.prisma.liveShow.findMany({
        where: {
          status: { in: ['LIVE', 'SCHEDULED'] },
          OR: [
            { title: contains },
            { seller: { sellerProfile: { shopName: contains } } },
            { seller: { name: contains } },
            { showProducts: { some: { product: { title: contains } } } },
            { showProducts: { some: { product: { category: contains } } } },
          ],
        },
        include: showInclude,
        orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
        take: 24,
      }),
      this.prisma.user.findMany({
        where: {
          accountType: 'SELLER',
          OR: [
            { name: contains },
            { sellerProfile: { shopName: contains } },
          ],
        },
        select: {
          ...sellerSummarySelect,
          _count: { select: { followers: true, products: true, liveShows: true } },
        },
        take: 24,
      }),
    ]);
    return {
      query,
      products: products.map(productSummary),
      shows: shows.map((s) => showSummary(s, this.events.getViewerCount(s.id))),
      sellers: sellers.map((s) => ({
        ...sellerSummary(s),
        productCount: s._count.products,
        showCount: s._count.liveShows,
      })),
    };
  }
}
