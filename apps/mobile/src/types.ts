export interface Seller {
  id: string;
  shopName: string;
  rating: number;
  followers: number;
  // Discovery DTO extras (GET /search, show/product cards).
  name?: string | null;
  handle?: string;
  avatarUrl?: string | null;
  avatarInitials?: string;
}

export interface Product {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  /** Price in paise (minor units). Never use floats for money. */
  pricePaise: number;
  compareAtPaise?: number | null;
  stock: number;
  category: string;
  imageColor: string; // placeholder until real image upload exists
  imageUrls?: string[];
  imageUrl?: string | null;
  emoji?: string;
  status?: string;
  createdAt?: string;
  seller?: Seller;
}

export type FeedItemType = 'live' | 'video' | 'product';

export interface FeedItem {
  id: string;
  kind: FeedItemType;
  /** Mirrors `kind`; the API sends both (type is the canonical name). */
  type?: FeedItemType;
  seller: Seller;
  product: Product;
  caption: string;
  likes: number;
  viewCount?: number;
  viewerCount?: number; // live only
  showId?: string; // live only
  videoId?: string | null;
  show?: LiveShowSummary | null;
  createdAt?: string;
}

export interface FeedPage {
  items: FeedItem[];
  nextCursor: string | null;
}

export interface ProductPage {
  items: Product[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export type ProductSort = 'newest' | 'price_low' | 'price_high' | 'popular';

export interface SearchResults {
  query: string;
  products: Product[];
  shows: LiveShowSummary[];
  sellers: (Seller & { productCount?: number; showCount?: number })[];
}

export interface CartLine {
  product: Product;
  quantity: number;
}

export const formatINR = (paise: number): string =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export interface HomeCategory {
  id: string;
  label: string;
  emoji: string;
  /** Tile background (placeholder until category artwork exists). */
  color: string;
  productCount?: number;
  showCount?: number;
  count?: number;
}

/** Discovery card for a live/scheduled show (GET /shows/live, /feed, /search). */
export interface LiveShowSummary {
  id: string;
  sellerId: string;
  title: string;
  status: string; // LIVE | SCHEDULED | ENDED
  category: string;
  scheduledAt: string | null;
  startedAt: string | null;
  createdAt: string;
  viewerCount: number;
  thumbnail: {
    imageUrl: string | null;
    emoji: string;
    colors: [string, string];
    gradientSeed: string;
  };
  seller: Seller;
  pinnedProduct: Product | null;
  activeAuction: {
    id: string;
    productId: string;
    startPricePaise: number;
    currentPricePaise: number;
    minIncrementPaise: number;
    currentWinnerId: string | null;
    status: string;
    endsAt: string;
  } | null;
}

export interface LiveShowCard {
  id: string;
  sellerHandle: string;
  category: string;
  title: string;
  subtitle: string;
  viewerCount: number;
  /** Thumbnail placeholder colors [from, to] — original gradient artwork,
   *  not copied screenshot art. */
  thumbColors: [string, string];
  thumbEmoji: string;
  startingBidPaise: number;
}

// --- Seller dashboard (GET /seller/dashboard; mock mirrors this shape) ---

export interface RevenuePoint {
  date: string; // yyyy-mm-dd
  label: string; // e.g. "Sat"
  totalPaise: number;
  orders: number;
}

export interface SellerDashboard {
  shop: {
    shopName: string;
    rating: number;
    followers: number;
    accountType: 'BUYER' | 'SELLER';
  };
  revenue: {
    todayPaise: number;
    last7dPaise: number;
    last30dPaise: number;
    ordersToday: number;
    orders7d: number;
    orders30d: number;
    delta7dPct: number | null;
    series7d: RevenuePoint[];
    series30d: RevenuePoint[];
  };
  orders: {
    total: number;
    recent: {
      id: string;
      status: string;
      totalPaise: number;
      createdAt: string;
      buyer: { name: string | null; email: string | null };
      items: {
        title: string;
        quantity: number;
        pricePaise: number;
        source: string;
      }[];
    }[];
  };
  products: {
    active: number;
    top: {
      productId: string;
      title: string;
      category: string;
      units: number;
      revenuePaise: number;
    }[];
  };
  shows: {
    total: number;
    live: number;
    latest: {
      id: string;
      title: string;
      status: string;
      scheduledAt: string | null;
      startedAt: string | null;
      createdAt: string;
    } | null;
    next: { id: string; title: string; scheduledAt: string | null } | null;
  };
  auctions: {
    total: number;
    totalBids: number;
    avgWinningPricePaise: number;
    endedWithWinner: number;
    itemsSoldViaAuction: number;
  };
  generatedAt: string;
}

// --- Orders & notifications (GET /orders, GET /notifications) ---

export interface OrderItem {
  id?: string;
  productId: string;
  pricePaise: number;
  quantity: number;
  source: string; // AUCTION | BUY_NOW | VIDEO | SHOP
  product?: Product;
}

export interface Order {
  id: string;
  buyerId: string;
  sellerId: string;
  /** Set for auction-win orders. */
  auctionId?: string | null;
  status: string; // PENDING_PAYMENT | PAID | SHIPPED | DELIVERED | …
  subtotalPaise: number;
  shippingPaise: number;
  totalPaise: number;
  createdAt: string;
  items: OrderItem[];
  buyer?: { id: string; name: string | null; email: string | null };
  seller?: {
    id: string;
    name: string | null;
    email: string | null;
    sellerProfile?: { shopName: string } | null;
  };
}

export interface AppNotification {
  id: string;
  type: string; // auction_won | item_sold | …
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsPage {
  items: AppNotification[];
  unreadCount: number;
}
