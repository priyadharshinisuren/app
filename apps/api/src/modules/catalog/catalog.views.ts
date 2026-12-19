// Public discovery DTOs + row -> DTO mappers shared by the catalog,
// shows and products modules. Rules: never expose passwordHash (queries
// select seller fields explicitly), money stays integer paise, and every
// card carries a deterministic gradient/emoji placeholder until real
// image/video uploads exist.

export const FIXED_CATEGORIES = [
  { label: 'Trading Cards', emoji: '🃏', color: '#fef3c7' },
  { label: 'Sneakers', emoji: '👟', color: '#ffe4e6' },
  { label: 'Electronics', emoji: '🎧', color: '#fef9c3' },
  { label: 'Fashion', emoji: '👗', color: '#e0e7ff' },
  { label: 'Beauty', emoji: '💄', color: '#fce7f3' },
] as const;

const CATEGORY_ART: Record<string, { emoji: string; colors: [string, string] }> = {
  'Trading Cards': { emoji: '🃏', colors: ['#f59e0b', '#dc2626'] },
  Sneakers: { emoji: '👟', colors: ['#7c3aed', '#db2777'] },
  Electronics: { emoji: '🎧', colors: ['#111827', '#f4005f'] },
  Fashion: { emoji: '👗', colors: ['#2563eb', '#db2777'] },
  Beauty: { emoji: '💄', colors: ['#db2777', '#f59e0b'] },
  General: { emoji: '🛍️', colors: ['#f4005f', '#ff2e63'] },
};

export const categorySlug = (label: string) =>
  label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const categoryArt = (category: string) =>
  CATEGORY_ART[category] ?? CATEGORY_ART.General;

/** Stable placeholder color for a product/feed card (seeded by id). */
export function placeholderColor(seed: string, category: string): string {
  const palette = ['#7c3aed', '#db2777', '#d97706', '#059669', '#2563eb', '#111827'];
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length] ?? categoryArt(category).colors[0];
}

export interface SellerSummary {
  id: string;
  name: string | null;
  shopName: string;
  handle: string;
  avatarUrl: string | null;
  avatarInitials: string;
  rating: number;
  followers: number;
}

type SellerRow = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  sellerProfile: { shopName: string; rating: number } | null;
  _count?: { followers: number };
};

export function sellerSummary(seller: SellerRow): SellerSummary {
  const shopName = seller.sellerProfile?.shopName ?? seller.name ?? 'shopon.seller';
  const initials = shopName
    .replace(/[^a-zA-Z ]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'S';
  return {
    id: seller.id,
    name: seller.name,
    shopName,
    handle: shopName,
    avatarUrl: seller.avatarUrl,
    avatarInitials: initials,
    rating: seller.sellerProfile?.rating ?? 0,
    followers: seller._count?.followers ?? 0,
  };
}

/** Prisma select for a seller summary — explicit fields, no passwordHash. */
export const sellerSummarySelect = {
  id: true,
  name: true,
  avatarUrl: true,
  isSeller: true,
  accountType: true,
  sellerProfile: { select: { shopName: true, rating: true } },
  _count: { select: { followers: true } },
} as const;

type ProductRow = {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  imageUrls: string[];
  pricePaise: number;
  compareAtPaise: number | null;
  stock: number;
  category: string;
  status: string;
  createdAt: Date;
  seller?: SellerRow;
};

export function productSummary(product: ProductRow) {
  const art = categoryArt(product.category);
  return {
    id: product.id,
    sellerId: product.sellerId,
    title: product.title,
    description: product.description,
    imageUrls: product.imageUrls,
    imageUrl: product.imageUrls[0] ?? null,
    // Placeholder art until uploads exist; imageColor kept for older clients.
    emoji: art.emoji,
    imageColor: placeholderColor(product.id, product.category),
    gradientSeed: product.id,
    pricePaise: product.pricePaise,
    compareAtPaise: product.compareAtPaise,
    stock: product.stock,
    category: product.category,
    status: product.status,
    createdAt: product.createdAt.toISOString(),
    seller: product.seller ? sellerSummary(product.seller) : undefined,
  };
}

type AuctionRow = {
  id: string;
  productId: string;
  startPricePaise: number;
  currentPricePaise: number;
  minIncrementPaise: number;
  currentWinnerId: string | null;
  status: string;
  endsAt: Date;
};

export const auctionSummary = (auction: AuctionRow) => ({
  id: auction.id,
  productId: auction.productId,
  startPricePaise: auction.startPricePaise,
  currentPricePaise: auction.currentPricePaise,
  minIncrementPaise: auction.minIncrementPaise,
  currentWinnerId: auction.currentWinnerId,
  status: auction.status,
  endsAt: auction.endsAt.toISOString(),
});

type ShowRow = {
  id: string;
  sellerId: string;
  title: string;
  status: string;
  scheduledAt: Date | null;
  startedAt: Date | null;
  createdAt: Date;
  seller: SellerRow;
  showProducts: { isPinned: boolean; product: ProductRow }[];
  auctions: AuctionRow[];
};

/** Category is derived from the pinned (or first) product in the show. */
export function showCategory(show: ShowRow): string {
  const pinned = show.showProducts.find((sp) => sp.isPinned) ?? show.showProducts[0];
  return pinned?.product.category ?? 'General';
}

export function showSummary(show: ShowRow, viewerCount: number) {
  const category = showCategory(show);
  const art = categoryArt(category);
  const pinned = show.showProducts.find((sp) => sp.isPinned) ?? show.showProducts[0];
  const activeAuction = [...show.auctions]
    .filter((a) => a.status === 'LIVE')
    .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0];
  return {
    id: show.id,
    sellerId: show.sellerId,
    title: show.title,
    status: show.status,
    category,
    scheduledAt: show.scheduledAt?.toISOString() ?? null,
    startedAt: show.startedAt?.toISOString() ?? null,
    createdAt: show.createdAt.toISOString(),
    viewerCount,
    thumbnail: {
      imageUrl: pinned?.product.imageUrls[0] ?? null,
      emoji: art.emoji,
      colors: art.colors,
      gradientSeed: show.id,
    },
    seller: sellerSummary(show.seller),
    pinnedProduct: pinned ? productSummary(pinned.product) : null,
    activeAuction: activeAuction ? auctionSummary(activeAuction) : null,
  };
}

export type ShowSummary = ReturnType<typeof showSummary>;
export type ProductSummary = ReturnType<typeof productSummary>;
