import {
  feedItems,
  homeCategories,
  liveShows,
  mockNotifications,
  mockOrders,
  mockSellerDashboard,
  products,
  sellers,
} from '../data/mock';
import type {
  FeedPage,
  HomeCategory,
  AppNotification,
  LiveShowSummary,
  NotificationsPage,
  Order,
  Product,
  ProductPage,
  ProductSort,
  SearchResults,
  SellerDashboard,
} from '../types';
import { getAccessToken, refreshAccessToken } from './auth';
import { DEFAULT_API_URL, USE_MOCKS, getApiUrl } from './settings';

// API client. Defaults to the mock data layer so the app runs standalone;
// set EXPO_PUBLIC_USE_MOCKS=false and EXPO_PUBLIC_API_URL to hit the real
// API. Real-mode requests carry the JWT access token (auth.ts) and
// refresh it once on 401 before retrying.

/** Env/default endpoint. The live value may be overridden on the Sign-in
 *  screen (persisted) — always call getApiUrl() for requests. */
export const API_URL = DEFAULT_API_URL;
export { USE_MOCKS, getApiUrl };

export interface LiveKitTokenResponse {
  url: string;
  token: string;
  roomName: string;
  role: 'host' | 'viewer';
  identity: string;
}

export interface ShowAuctionResponse {
  showId: string;
  showStatus: string;
  serverNow: string;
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
  pinnedProduct: {
    id: string;
    title: string;
    pricePaise: number;
    compareAtPaise: number | null;
    imageUrls: string[];
  } | null;
  lastEndedAuction: {
    showId: string;
    auctionId: string;
    winnerId: string | null;
    winnerName: string | null;
    finalPricePaise: number;
    orderId: string | null;
    endedAt: string;
    serverNow: string;
  } | null;
}

export interface ShowResponse {
  id: string;
  sellerId: string;
  title: string;
  status: string;
  roomId: string | null;
}

async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  retried = false,
): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${getApiUrl()}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Access token expired: rotate the refresh token once, then retry.
  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    const fresh = await refreshAccessToken();
    if (fresh) return request<T>(method, path, body, true);
  }
  if (!res.ok) {
    // Nest error bodies look like { statusCode, message }.
    let detail = '';
    try {
      const data = (await res.json()) as { message?: string | string[] };
      detail = Array.isArray(data.message)
        ? data.message.join(', ')
        : (data.message ?? '');
    } catch {
      // non-JSON error body; status alone is enough
    }
    throw new Error(
      `${method} ${path} failed: ${res.status}${detail ? ` — ${detail}` : ''}`,
    );
  }
  return res.json() as Promise<T>;
}

const get = <T,>(path: string) => request<T>('GET', path);
const post = <T,>(path: string, body?: unknown) =>
  request<T>('POST', path, body);

// --- Mock discovery helpers (same shapes as the API DTOs) ---

const mockSeller = (sellerId: string) =>
  sellers.find((s) => s.id === sellerId) ?? sellers[0];

const mockProduct = (p: Product): Product => ({ ...p, seller: mockSeller(p.sellerId) });

const mockShowSummary = (
  show: (typeof liveShows)[number],
): LiveShowSummary => {
  const seller =
    sellers.find((s) => s.shopName === show.sellerHandle) ?? sellers[0];
  const pinned =
    products.find((p) => p.category === show.category) ?? products[0];
  return {
    id: show.id,
    sellerId: seller.id,
    title: show.title,
    status: 'LIVE',
    category: show.category,
    scheduledAt: null,
    startedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    viewerCount: show.viewerCount,
    thumbnail: {
      imageUrl: null,
      emoji: show.thumbEmoji,
      colors: show.thumbColors,
      gradientSeed: show.id,
    },
    seller,
    pinnedProduct: mockProduct(pinned),
    activeAuction: {
      id: `mock-auction-${show.id}`,
      productId: pinned.id,
      startPricePaise: show.startingBidPaise,
      currentPricePaise: show.startingBidPaise,
      minIncrementPaise: 10000,
      currentWinnerId: null,
      status: 'LIVE',
      endsAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    },
  };
};

const matchesQuery = (q: string, ...fields: (string | undefined)[]) =>
  fields.some((f) => f?.toLowerCase().includes(q.toLowerCase()));

export const api = {
  // --- Discovery: Home / Explore (public, no auth needed) ---

  async getCategories(): Promise<HomeCategory[]> {
    if (USE_MOCKS) {
      return homeCategories
        .filter((c) => c.id !== 'for-you')
        .map((c) => ({
          ...c,
          productCount: products.filter((p) => p.category === c.label).length,
          showCount: liveShows.filter((s) => s.category === c.label).length,
          count:
            products.filter((p) => p.category === c.label).length +
            liveShows.filter((s) => s.category === c.label).length,
        }));
    }
    return get<HomeCategory[]>('/categories');
  },

  /** Live + scheduled show cards; pass status for one bucket only. */
  async getLiveShows(opts: {
    category?: string;
    q?: string;
    status?: string;
  } = {}): Promise<LiveShowSummary[]> {
    if (USE_MOCKS) {
      if (opts.status && opts.status.toLowerCase() !== 'live') return [];
      return liveShows
        .filter(
          (s) =>
            (!opts.category ||
              opts.category === 'For You' ||
              s.category === opts.category) &&
            (!opts.q || matchesQuery(opts.q, s.title, s.sellerHandle, s.category)),
        )
        .map(mockShowSummary);
    }
    const params = new URLSearchParams();
    if (opts.category && opts.category !== 'For You') {
      params.set('category', opts.category);
    }
    if (opts.q) params.set('q', opts.q);
    const path = opts.status
      ? `/shows?status=${encodeURIComponent(opts.status)}&${params.toString()}`
      : `/shows/live?${params.toString()}`;
    return get<LiveShowSummary[]>(path);
  },

  async getFeed(opts: {
    cursor?: string | null;
    category?: string;
    limit?: number;
  } = {}): Promise<FeedPage> {
    const limit = opts.limit ?? 10;
    if (USE_MOCKS) {
      const offset = parseInt(opts.cursor ?? '0', 10) || 0;
      const all = feedItems
        .filter(
          (i) =>
            !opts.category ||
            opts.category === 'For You' ||
            i.product.category === opts.category,
        )
        .map((i) => ({ ...i, type: i.kind, product: mockProduct(i.product) }));
      return {
        items: all.slice(offset, offset + limit),
        nextCursor:
          offset + limit < all.length ? String(offset + limit) : null,
      };
    }
    const params = new URLSearchParams();
    if (opts.cursor) params.set('cursor', opts.cursor);
    if (opts.category && opts.category !== 'For You') {
      params.set('category', opts.category);
    }
    params.set('limit', String(limit));
    return get<FeedPage>(`/feed?${params.toString()}`);
  },

  async getProducts(opts: {
    category?: string;
    q?: string;
    sort?: ProductSort;
    page?: number;
    limit?: number;
  } = {}): Promise<ProductPage> {
    const page = opts.page ?? 1;
    const limit = opts.limit ?? 24;
    if (USE_MOCKS) {
      const filtered = products
        .filter(
          (p) =>
            (!opts.category ||
              opts.category === 'All' ||
              p.category === opts.category) &&
            (!opts.q ||
              matchesQuery(
                opts.q,
                p.title,
                p.description,
                p.category,
                mockSeller(p.sellerId).shopName,
              )),
        )
        .map(mockProduct);
      if (opts.sort === 'price_low') filtered.sort((a, b) => a.pricePaise - b.pricePaise);
      if (opts.sort === 'price_high') filtered.sort((a, b) => b.pricePaise - a.pricePaise);
      // 'popular'/'newest': mock order is already curated.
      return {
        items: filtered.slice((page - 1) * limit, page * limit),
        page,
        limit,
        total: filtered.length,
        hasMore: page * limit < filtered.length,
      };
    }
    const params = new URLSearchParams();
    if (opts.category && opts.category !== 'All') {
      params.set('category', opts.category);
    }
    if (opts.q) params.set('q', opts.q);
    if (opts.sort) params.set('sort', opts.sort);
    params.set('page', String(page));
    params.set('limit', String(limit));
    return get<ProductPage>(`/products?${params.toString()}`);
  },

  async getProduct(id: string): Promise<Product | undefined> {
    if (USE_MOCKS) {
      const found = products.find((p) => p.id === id);
      return found ? mockProduct(found) : undefined;
    }
    return get<Product>(`/products/${encodeURIComponent(id)}`);
  },

  /** Combined search: products + live/scheduled shows + sellers. */
  async search(q: string): Promise<SearchResults> {
    if (USE_MOCKS) {
      const query = q.trim();
      if (!query) return { query, products: [], shows: [], sellers: [] };
      return {
        query,
        products: products
          .filter((p) =>
            matchesQuery(query, p.title, p.description, p.category, mockSeller(p.sellerId).shopName),
          )
          .map(mockProduct),
        shows: liveShows
          .filter((s) => matchesQuery(query, s.title, s.sellerHandle, s.category))
          .map(mockShowSummary),
        sellers: sellers.filter((s) => matchesQuery(query, s.shopName)),
      };
    }
    return get<SearchResults>(`/search?q=${encodeURIComponent(q)}`);
  },

  // --- Live shows / LiveKit (real API only; callers check USE_MOCKS) ---

  async createShow(title: string): Promise<ShowResponse> {
    // Seller identity is the JWT user, decided server-side.
    return post<ShowResponse>('/shows', { title });
  },

  async startShow(showId: string): Promise<ShowResponse> {
    return post<ShowResponse>(`/shows/${showId}/start`);
  },

  async pinProduct(showId: string, productId: string): Promise<unknown> {
    return post(`/shows/${showId}/pin`, { productId });
  },

  /**
   * Active auction + pinned product for a show (GET /shows/:id/auction).
   * The live room also gets this over the socket as `show_state` on join;
   * this REST call covers first render / resync after reconnect. Types live
   * in src/lib/socket.ts to avoid a circular import here.
   */
  async getShowAuction(showId: string): Promise<ShowAuctionResponse> {
    return get<ShowAuctionResponse>(`/shows/${showId}/auction`);
  },

  /**
   * Fetch a LiveKit join token. Identity/role come from the JWT
   * (Authorization header via request()): host (publish) if you are the
   * show's seller, otherwise viewer (subscribe). Throws with the API's
   * message on 401/503 — the live room falls back to demo mode.
   */
  async getLiveKitToken(showId: string): Promise<LiveKitTokenResponse> {
    return post<LiveKitTokenResponse>(`/shows/${showId}/livekit-token`);
  },

  // --- Orders & notifications (guarded; mock shapes in demo mode) ---

  /** Purchases + sales for the signed-in user, incl. auction wins. */
  async getOrders(): Promise<Order[]> {
    if (USE_MOCKS) return mockOrders;
    return get<Order[]>('/orders');
  },

  async getNotifications(): Promise<NotificationsPage> {
    if (USE_MOCKS) {
      return {
        items: mockNotifications,
        unreadCount: mockNotifications.filter((n) => !n.readAt).length,
      };
    }
    return get<NotificationsPage>('/notifications');
  },

  async markNotificationRead(id: string): Promise<AppNotification | null> {
    if (USE_MOCKS) {
      const found = mockNotifications.find((n) => n.id === id);
      if (found && !found.readAt) found.readAt = new Date().toISOString();
      return found ?? null;
    }
    return post<AppNotification>(`/notifications/${id}/read`);
  },

  async markAllNotificationsRead(): Promise<{ unreadCount: number }> {
    if (USE_MOCKS) {
      for (const n of mockNotifications) {
        if (!n.readAt) n.readAt = new Date().toISOString();
      }
      return { unreadCount: 0 };
    }
    return post<{ unreadCount: number }>('/notifications/read-all');
  },

  /** Seller hammer: close an auction now (winner order + broadcast). */
  async closeAuction(auctionId: string): Promise<unknown> {
    return post(`/auctions/${auctionId}/close`);
  },

  /** Seller dashboard aggregates (SELLER only; mock data in demo mode). */
  async getSellerDashboard(): Promise<SellerDashboard> {
    if (USE_MOCKS) return mockSellerDashboard;
    return get<SellerDashboard>('/seller/dashboard');
  },
};
