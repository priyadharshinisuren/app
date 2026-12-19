import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../auth/auth.types';
import {
  productSummary,
  sellerSummarySelect,
} from '../catalog/catalog.views';
import type { CreateProductDto } from './products.dto';

export type ProductSort = 'newest' | 'price_low' | 'price_high' | 'popular';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GET /products?category=&q=&sort=&page=&limit=
   * Public browse: search matches title/description/category/shop name.
   * Returns a page object (items + totals) for load-more UIs.
   */
  async list(opts: {
    category?: string;
    q?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(opts.page ?? 1, 1);
    const limit = Math.min(Math.max(opts.limit ?? 24, 1), 60);
    const q = opts.q?.trim();
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    const where = {
      status: 'ACTIVE' as const,
      ...(opts.category && opts.category !== 'All'
        ? { category: opts.category }
        : {}),
      ...(contains
        ? {
            OR: [
              { title: contains },
              { description: contains },
              { category: contains },
              { seller: { sellerProfile: { shopName: contains } } },
            ],
          }
        : {}),
    };
    const orderBy =
      opts.sort === 'price_low'
        ? [{ pricePaise: 'asc' as const }]
        : opts.sort === 'price_high'
          ? [{ pricePaise: 'desc' as const }]
          : opts.sort === 'popular'
            ? [
                { orderItems: { _count: 'desc' as const } },
                { createdAt: 'desc' as const },
              ]
            : [{ createdAt: 'desc' as const }];
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        // Select, never include the full seller row: it carries
        // passwordHash, which must not leave the API.
        include: { seller: { select: sellerSummarySelect } },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return {
      items: rows.map(productSummary),
      page,
      limit,
      total,
      hasMore: page * limit < total,
    };
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { seller: { select: sellerSummarySelect } },
    });
    if (!product) throw new NotFoundException('Product not found');
    return productSummary(product);
  }

  async create(user: AuthUser, dto: CreateProductDto) {
    // SellerGuard already enforces this; keep the check so the service
    // is safe if called from elsewhere. No silent Buyer->Seller upgrade:
    // that goes through POST /auth/become-seller.
    if (user.accountType !== 'SELLER') {
      throw new ForbiddenException(
        'Seller account required. Sign in with a Seller account, or ' +
          'upgrade via POST /auth/become-seller.',
      );
    }
    const created = await this.prisma.product.create({
      data: { ...dto, sellerId: user.id },
      include: { seller: { select: sellerSummarySelect } },
    });
    return productSummary(created);
  }
}
