import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';

// Seller dashboard aggregates (GET /seller/dashboard, SELLER only).
// Money is integer paise everywhere. "Revenue" counts orders that were
// actually paid for (PAID/SHIPPED/DELIVERED) — pending/cancelled/refunded
// orders are listed in recent orders but don't inflate revenue.
// Payout balance is intentionally NOT computed here: payouts belong to
// the payment provider (Razorpay/Stripe) once payments land — the mobile
// card shows a mocked estimate with a TODO.

const REVENUE_STATUSES = ['PAID', 'SHIPPED', 'DELIVERED'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RevenuePoint {
  date: string; // yyyy-mm-dd (server local)
  label: string; // e.g. "Sat"
  totalPaise: number;
  orders: number;
}

@Injectable()
export class SellerService {
  constructor(private readonly prisma: PrismaService) {}

  private startOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  async dashboard(user: AuthUser) {
    const sellerId = user.id;
    const now = new Date();
    const todayStart = this.startOfDay(now);
    const since7d = new Date(todayStart.getTime() - 6 * DAY_MS);
    const since30d = new Date(todayStart.getTime() - 29 * DAY_MS);
    const prev7dStart = new Date(since7d.getTime() - 7 * DAY_MS);

    const revenueWhere = {
      sellerId,
      status: { in: [...REVENUE_STATUSES] },
    };

    const [
      profile,
      followers,
      productCount,
      showCount,
      liveShowCount,
      latestShow,
      nextShow,
      revenueToday,
      revenue7d,
      revenue30d,
      revenuePrev7d,
      orderCount,
      recentOrders,
      orderItems,
      auctionCount,
      totalBids,
      endedAuctions,
      auctionItemsSold,
      dailyOrders,
    ] = await Promise.all([
      this.prisma.sellerProfile.findUnique({ where: { userId: sellerId } }),
      this.prisma.follow.count({ where: { followedId: sellerId } }),
      this.prisma.product.count({ where: { sellerId, status: 'ACTIVE' } }),
      this.prisma.liveShow.count({ where: { sellerId } }),
      this.prisma.liveShow.count({
        where: { sellerId, status: 'LIVE' },
      }),
      this.prisma.liveShow.findFirst({
        where: { sellerId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, title: true, status: true,
          scheduledAt: true, startedAt: true, createdAt: true,
        },
      }),
      this.prisma.liveShow.findFirst({
        where: {
          sellerId,
          status: 'SCHEDULED',
          scheduledAt: { gt: now },
        },
        orderBy: { scheduledAt: 'asc' },
        select: { id: true, title: true, scheduledAt: true },
      }),
      this.prisma.order.aggregate({
        where: { ...revenueWhere, createdAt: { gte: todayStart } },
        _sum: { totalPaise: true },
        _count: true,
      }),
      this.prisma.order.aggregate({
        where: { ...revenueWhere, createdAt: { gte: since7d } },
        _sum: { totalPaise: true },
        _count: true,
      }),
      this.prisma.order.aggregate({
        where: { ...revenueWhere, createdAt: { gte: since30d } },
        _sum: { totalPaise: true },
        _count: true,
      }),
      this.prisma.order.aggregate({
        where: {
          ...revenueWhere,
          createdAt: { gte: prev7dStart, lt: since7d },
        },
        _sum: { totalPaise: true },
      }),
      this.prisma.order.count({ where: { sellerId } }),
      this.prisma.order.findMany({
        where: { sellerId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true, status: true, totalPaise: true, createdAt: true,
          buyer: { select: { id: true, name: true, email: true } },
          items: {
            select: {
              quantity: true, pricePaise: true, source: true,
              product: { select: { id: true, title: true } },
            },
          },
        },
      }),
      // For top-products aggregation (revenue = price * quantity).
      this.prisma.orderItem.findMany({
        where: {
          order: { sellerId, status: { in: [...REVENUE_STATUSES] } },
        },
        select: {
          quantity: true, pricePaise: true,
          product: { select: { id: true, title: true, category: true } },
        },
        take: 5000,
      }),
      this.prisma.auction.count({ where: { show: { sellerId } } }),
      this.prisma.bid.count({
        where: { auction: { show: { sellerId } } },
      }),
      this.prisma.auction.findMany({
        where: {
          show: { sellerId },
          status: 'ENDED',
          currentWinnerId: { not: null },
        },
        select: { currentPricePaise: true },
      }),
      this.prisma.orderItem.aggregate({
        where: {
          source: 'AUCTION',
          order: { sellerId, status: { in: [...REVENUE_STATUSES] } },
        },
        _sum: { quantity: true },
      }),
      this.prisma.order.findMany({
        where: { ...revenueWhere, createdAt: { gte: since30d } },
        select: { createdAt: true, totalPaise: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    // Daily revenue series for the 7D/30D bar chart (zero-filled).
    const series = (days: number): RevenuePoint[] => {
      const points: RevenuePoint[] = [];
      for (let i = days - 1; i >= 0; i--) {
        const day = new Date(todayStart.getTime() - i * DAY_MS);
        points.push({
          date: day.toISOString().slice(0, 10),
          label: day.toLocaleDateString('en-IN', { weekday: 'short' }),
          totalPaise: 0,
          orders: 0,
        });
      }
      const byDate = new Map(points.map((p) => [p.date, p]));
      for (const order of dailyOrders) {
        const key = this.startOfDay(order.createdAt)
          .toISOString()
          .slice(0, 10);
        const point = byDate.get(key);
        if (point) {
          point.totalPaise += order.totalPaise;
          point.orders += 1;
        }
      }
      return points;
    };

    // Top products by revenue (then units).
    const byProduct = new Map<
      string,
      {
        productId: string; title: string; category: string;
        units: number; revenuePaise: number;
      }
    >();
    for (const item of orderItems) {
      const row =
        byProduct.get(item.product.id) ??
        {
          productId: item.product.id,
          title: item.product.title,
          category: item.product.category,
          units: 0,
          revenuePaise: 0,
        };
      row.units += item.quantity;
      row.revenuePaise += item.pricePaise * item.quantity;
      byProduct.set(item.product.id, row);
    }
    const topProducts = [...byProduct.values()]
      .sort((a, b) => b.revenuePaise - a.revenuePaise || b.units - a.units)
      .slice(0, 5);

    const rev7 = revenue7d._sum.totalPaise ?? 0;
    const revPrev7 = revenuePrev7d._sum.totalPaise ?? 0;
    const avgWinningPricePaise = endedAuctions.length
      ? Math.round(
          endedAuctions.reduce((sum, a) => sum + a.currentPricePaise, 0) /
            endedAuctions.length,
        )
      : 0;

    return {
      shop: {
        shopName: profile?.shopName ?? user.shopName ?? user.name ?? 'My shop',
        rating: profile?.rating ?? 0,
        followers,
        accountType: user.accountType,
      },
      revenue: {
        todayPaise: revenueToday._sum.totalPaise ?? 0,
        last7dPaise: rev7,
        last30dPaise: revenue30d._sum.totalPaise ?? 0,
        ordersToday: revenueToday._count,
        orders7d: revenue7d._count,
        orders30d: revenue30d._count,
        // % change, last 7d vs the 7d before (null when no baseline).
        delta7dPct:
          revPrev7 > 0
            ? Math.round(((rev7 - revPrev7) / revPrev7) * 100)
            : null,
        series7d: series(7),
        series30d: series(30),
      },
      orders: {
        total: orderCount,
        recent: recentOrders.map((o) => ({
          id: o.id,
          status: o.status,
          totalPaise: o.totalPaise,
          createdAt: o.createdAt.toISOString(),
          buyer: { name: o.buyer.name, email: o.buyer.email },
          items: o.items.map((i) => ({
            title: i.product.title,
            quantity: i.quantity,
            pricePaise: i.pricePaise,
            source: i.source,
          })),
        })),
      },
      products: { active: productCount, top: topProducts },
      shows: {
        total: showCount,
        live: liveShowCount,
        latest: latestShow
          ? {
              ...latestShow,
              scheduledAt: latestShow.scheduledAt?.toISOString() ?? null,
              startedAt: latestShow.startedAt?.toISOString() ?? null,
              createdAt: latestShow.createdAt.toISOString(),
            }
          : null,
        next: nextShow
          ? {
              ...nextShow,
              scheduledAt: nextShow.scheduledAt?.toISOString() ?? null,
            }
          : null,
      },
      auctions: {
        total: auctionCount,
        totalBids,
        avgWinningPricePaise,
        endedWithWinner: endedAuctions.length,
        itemsSoldViaAuction: auctionItemsSold._sum.quantity ?? 0,
      },
      generatedAt: now.toISOString(),
    };
  }
}

export type SellerDashboard = Awaited<
  ReturnType<SellerService['dashboard']>
>;
