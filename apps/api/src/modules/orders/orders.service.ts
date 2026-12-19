import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import type { CreateOrderDto } from './orders.dto';

/** Flat shipping (₹49) — shared by checkout and auction-win orders. */
export const SHIPPING_PAISE = 4900; // ₹49 flat for MVP; TODO: real shipping rules

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates one order per seller in the cart, priced from the database
   * (never trust client-sent prices), each with a PENDING payment record.
   * TODO: create the Razorpay/Stripe payment here and confirm via webhook;
   * decrement stock atomically; support idempotency keys on checkout.
   */
  async create(user: AuthUser, dto: CreateOrderDto) {
    const products = await this.prisma.product.findMany({
      where: { id: { in: dto.items.map((i) => i.productId) } },
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    const bySeller = new Map<string, typeof dto.items>();
    for (const item of dto.items) {
      const product = byId.get(item.productId);
      if (!product) throw new BadRequestException(`Unknown product ${item.productId}`);
      if (product.stock < item.quantity) {
        throw new BadRequestException(`Not enough stock for ${product.title}`);
      }
      const group = bySeller.get(product.sellerId) ?? [];
      group.push(item);
      bySeller.set(product.sellerId, group);
    }

    const orders = [];
    for (const [sellerId, items] of bySeller) {
      const subtotal = items.reduce(
        (sum, i) => sum + byId.get(i.productId)!.pricePaise * i.quantity,
        0,
      );
      const total = subtotal + SHIPPING_PAISE;
      orders.push(
        await this.prisma.order.create({
          data: {
            buyerId: user.id,
            sellerId,
            addressId: dto.addressId,
            subtotalPaise: subtotal,
            shippingPaise: SHIPPING_PAISE,
            totalPaise: total,
            items: {
              create: items.map((i) => ({
                productId: i.productId,
                pricePaise: byId.get(i.productId)!.pricePaise,
                quantity: i.quantity,
                source: 'SHOP' as const,
              })),
            },
            payments: {
              create: { provider: 'none', status: 'PENDING', amountPaise: total },
            },
          },
          include: { items: true, payments: true },
        }),
      );
    }
    return orders;
  }

  /**
   * Orders for the signed-in user: purchases AND sales in one list
   * (auction wins show up for the winner as buyer and the seller as
   * seller). Counterparty summaries are selects — never passwordHash.
   */
  listForUser(userId: string) {
    return this.prisma.order.findMany({
      where: { OR: [{ buyerId: userId }, { sellerId: userId }] },
      include: {
        items: { include: { product: true } },
        payments: { select: { id: true, provider: true, status: true, amountPaise: true } },
        buyer: { select: { id: true, name: true, email: true } },
        seller: {
          select: {
            id: true,
            name: true,
            email: true,
            sellerProfile: { select: { shopName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getForUser(user: AuthUser, id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: { include: { product: true } }, payments: true },
    });
    // 404 (not 403) for other people's orders: don't confirm they exist.
    if (!order || (order.buyerId !== user.id && order.sellerId !== user.id)) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }
}
