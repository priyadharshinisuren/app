import type { FeedItem, HomeCategory, LiveShowCard, Product, Seller } from '../types';

// Mock data layer so the app runs before the backend is wired.
// Shapes mirror the API responses (see apps/api) to make the swap mechanical.

export const sellers: Seller[] = [
  { id: 's1', shopName: 'kicks.kart', rating: 4.8, followers: 12400 },
  { id: 's2', shopName: 'retro.rack', rating: 4.9, followers: 8600 },
  { id: 's3', shopName: 'glow.lab', rating: 4.7, followers: 23100 },
  { id: 's4', shopName: 'cardvault_live', rating: 5.0, followers: 5400 },
  { id: 's5', shopName: 'tech.trove', rating: 4.6, followers: 9100 },
];

export const products: Product[] = [
  { id: 'p1', sellerId: 's1', title: 'Retro Runner Sneakers — Size 9', description: 'Deadstock, box included. Ships in 24h.', pricePaise: 499900, compareAtPaise: 799900, stock: 3, category: 'Sneakers', imageColor: '#7c3aed' },
  { id: 'p2', sellerId: 's2', title: 'Vintage Denim Jacket (M)', description: '90s wash, one of one.', pricePaise: 189900, stock: 1, category: 'Fashion', imageColor: '#2563eb' },
  { id: 'p3', sellerId: 's3', title: 'Vitamin C Serum 30ml', description: '15% L-ascorbic acid, fragrance free.', pricePaise: 89900, compareAtPaise: 129900, stock: 42, category: 'Beauty', imageColor: '#db2777' },
  { id: 'p4', sellerId: 's4', title: 'Holo Trading Card — Graded 9', description: 'Slabbed and authenticated.', pricePaise: 1250000, stock: 1, category: 'Trading Cards', imageColor: '#d97706' },
  { id: 'p5', sellerId: 's1', title: 'Court Classic Sneakers — Size 8', description: 'Worn once, like new.', pricePaise: 349900, stock: 2, category: 'Sneakers', imageColor: '#059669' },
  { id: 'p6', sellerId: 's3', title: 'Ceramide Moisturiser 50ml', description: 'For dry, sensitive skin.', pricePaise: 64900, stock: 60, category: 'Beauty', imageColor: '#0891b2' },
  { id: 'p7', sellerId: 's4', title: 'Dragon Holo Card Pack — Sealed', description: 'Sealed pack, live break or ship sealed.', pricePaise: 49900, stock: 120, category: 'Trading Cards', imageColor: '#f59e0b' },
  { id: 'p8', sellerId: 's5', title: 'Wireless Noise-Cancel Headphones', description: '40h battery, Bluetooth 5.3.', pricePaise: 299900, compareAtPaise: 499900, stock: 25, category: 'Electronics', imageColor: '#111827' },
];

const byId = (id: string) => products.find((p) => p.id === id)!;
const sellerById = (id: string) => sellers.find((s) => s.id === id)!;

export const feedItems: FeedItem[] = [
  { id: 'f0', kind: 'live', seller: sellerById('s4'), product: byId('p7'), caption: '$1 start grail breaks — live now!', likes: 5210, viewerCount: 842, showId: 'show-cards' },
  { id: 'f1', kind: 'live', seller: sellerById('s1'), product: byId('p1'), caption: 'Sneaker drop — auctions starting at ₹1!', likes: 3421, viewerCount: 1284, showId: 'show1' },
  { id: 'f2', kind: 'video', seller: sellerById('s3'), product: byId('p3'), caption: 'My 2-week glow-up routine', likes: 18230 },
  { id: 'f3', kind: 'live', seller: sellerById('s4'), product: byId('p4'), caption: 'Graded card breaks, live now', likes: 987, viewerCount: 432, showId: 'show2' },
  { id: 'f4', kind: 'video', seller: sellerById('s2'), product: byId('p2'), caption: 'Thrift haul: this jacket though', likes: 7654 },
];

export const categories = [
  'All',
  'Trading Cards',
  'Sneakers',
  'Electronics',
  'Fashion',
  'Beauty',
];

// Home category tiles (ShopOn reference design).
export const homeCategories: HomeCategory[] = [
  { id: 'for-you', label: 'For You', emoji: '👤', color: '#f4005f' },
  { id: 'trading-cards', label: 'Trading Cards', emoji: '🃏', color: '#fef3c7' },
  { id: 'sneakers', label: 'Sneakers', emoji: '👟', color: '#ffe4e6' },
  { id: 'electronics', label: 'Electronics', emoji: '🎧', color: '#fef9c3' },
  { id: 'fashion', label: 'Fashion', emoji: '👗', color: '#e0e7ff' },
  { id: 'beauty', label: 'Beauty', emoji: '💄', color: '#fce7f3' },
];

// Live shows for the ShopOn Home list (demo mode).
export const liveShows: LiveShowCard[] = [
  {
    id: 'show-cards',
    sellerHandle: 'cardvault_live',
    category: 'Trading Cards',
    title: '$1 START! GRAIL BREAKS',
    subtitle: 'Live pack breaks · graded hits',
    viewerCount: 0,
    thumbColors: ['#f59e0b', '#dc2626'],
    thumbEmoji: '🃏',
    startingBidPaise: 100,
  },
  {
    id: 'show1',
    sellerHandle: 'kicks.kart',
    category: 'Sneakers',
    title: 'SNEAKER DROP — ₹1 STARTS',
    subtitle: 'Deadstock runners, sizes 8–11',
    viewerCount: 1284,
    thumbColors: ['#7c3aed', '#db2777'],
    thumbEmoji: '👟',
    startingBidPaise: 100,
  },
  {
    id: 'show-tech',
    sellerHandle: 'tech.trove',
    category: 'Electronics',
    title: 'HEADPHONE AUCTIONS LIVE',
    subtitle: 'ANC headphones from ₹499',
    viewerCount: 356,
    thumbColors: ['#111827', '#f4005f'],
    thumbEmoji: '🎧',
    startingBidPaise: 49900,
  },
];

export const mockChat = [
  { id: 'c1', user: 'arjun_22', text: 'lets gooo' },
  { id: 'c2', user: 'priya.shops', text: 'size 9 available?' },
  { id: 'c3', user: 'rohan.k', text: 'bid incoming' },
];

// Rich mock seller dashboard (Expo Go demo). Shape = GET /seller/dashboard.
// Series are generated relative to today so labels always look current.
import type { RevenuePoint, SellerDashboard } from '../types';

const mockSeries = (amounts: number[]): RevenuePoint[] =>
  amounts.map((totalPaise, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (amounts.length - 1 - i));
    return {
      date: day.toISOString().slice(0, 10),
      label: day.toLocaleDateString('en-IN', { weekday: 'short' }),
      totalPaise,
      orders: Math.max(1, Math.round(totalPaise / 250000)),
    };
  });

export const mockSellerDashboard: SellerDashboard = {
  shop: { shopName: 'kicks.kart', rating: 4.8, followers: 12400, accountType: 'SELLER' },
  revenue: {
    todayPaise: 1849900,
    last7dPaise: 9324500,
    last30dPaise: 28412900,
    ordersToday: 7,
    orders7d: 41,
    orders30d: 128,
    delta7dPct: 38,
    series7d: mockSeries([845000, 1123000, 964000, 1418500, 1289000, 1836000, 1849900]),
    series30d: mockSeries([
      612000, 540000, 731000, 689000, 802000, 910000, 845000, 1123000,
      964000, 705000, 658000, 774000, 831000, 902000, 866000, 1012000,
      948000, 1105000, 997000, 1231000, 1084000, 845000, 1123000, 964000,
      1418500, 1289000, 1836000, 1849900, 1562000, 1698000,
    ]),
  },
  orders: {
    total: 128,
    recent: [
      { id: 'o1', status: 'PAID', totalPaise: 299800, createdAt: new Date().toISOString(), buyer: { name: 'Priya', email: 'buyer1@example.com' }, items: [{ title: 'Grail Breaks Trading Card Pack', quantity: 2, pricePaise: 149900, source: 'AUCTION' }] },
      { id: 'o2', status: 'SHIPPED', totalPaise: 499900, createdAt: new Date().toISOString(), buyer: { name: 'Arjun', email: 'buyer2@example.com' }, items: [{ title: 'Retro Runner Sneakers — Size 9', quantity: 1, pricePaise: 499900, source: 'SHOP' }] },
      { id: 'o3', status: 'DELIVERED', totalPaise: 299900, createdAt: new Date().toISOString(), buyer: { name: 'Priya', email: 'buyer1@example.com' }, items: [{ title: 'Wireless Noise-Cancel Headphones', quantity: 1, pricePaise: 299900, source: 'VIDEO' }] },
      { id: 'o4', status: 'PENDING_PAYMENT', totalPaise: 149900, createdAt: new Date().toISOString(), buyer: { name: 'Arjun', email: 'buyer2@example.com' }, items: [{ title: 'Grail Breaks Trading Card Pack', quantity: 1, pricePaise: 149900, source: 'SHOP' }] },
    ],
  },
  products: {
    active: 24,
    top: [
      { productId: 'p1', title: 'Retro Runner Sneakers — Size 9', category: 'Sneakers', units: 18, revenuePaise: 8998200 },
      { productId: 'p7', title: 'Dragon Holo Card Pack — Sealed', category: 'Trading Cards', units: 96, revenuePaise: 4790400 },
      { productId: 'p8', title: 'Wireless Noise-Cancel Headphones', category: 'Electronics', units: 14, revenuePaise: 4198600 },
      { productId: 'p4', title: 'Holo Trading Card — Graded 9', category: 'Trading Cards', units: 3, revenuePaise: 3750000 },
    ],
  },
  shows: {
    total: 37,
    live: 1,
    latest: { id: 'show1', title: 'Sneaker drop — auctions starting at ₹1!', status: 'LIVE', scheduledAt: null, startedAt: new Date().toISOString(), createdAt: new Date().toISOString() },
    next: { id: 'show-next', title: 'Friday Grail Breaks — $1 starts', scheduledAt: new Date(Date.now() + 2 * 86400000).toISOString() },
  },
  auctions: { total: 142, totalBids: 1893, avgWinningPricePaise: 215000, endedWithWinner: 118, itemsSoldViaAuction: 96 },
  generatedAt: new Date().toISOString(),
};

// Mock orders/notifications (demo mode mirrors GET /orders shapes,
// including an auction win awaiting payment).
import type { AppNotification, Order } from '../types';

export const mockOrders: Order[] = [
  {
    id: 'mock-order-win',
    buyerId: 'demo-buyer',
    sellerId: 's4',
    auctionId: 'mock-auction-win',
    status: 'PENDING_PAYMENT',
    subtotalPaise: 215000,
    shippingPaise: 4900,
    totalPaise: 219900,
    createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
    items: [
      {
        productId: 'p7',
        pricePaise: 215000,
        quantity: 1,
        source: 'AUCTION',
        product: byId('p7'),
      },
    ],
    seller: { id: 's4', name: 'Card Vault', email: null, sellerProfile: { shopName: 'cardvault_live' } },
  },
  {
    id: 'mock-order-2',
    buyerId: 'demo-buyer',
    sellerId: 's3',
    auctionId: null,
    status: 'SHIPPED',
    subtotalPaise: 89900,
    shippingPaise: 4900,
    totalPaise: 94800,
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    items: [
      {
        productId: 'p3',
        pricePaise: 89900,
        quantity: 1,
        source: 'SHOP',
        product: byId('p3'),
      },
    ],
    seller: { id: 's3', name: 'Glow Lab', email: null, sellerProfile: { shopName: 'glow.lab' } },
  },
];

export const mockNotifications: AppNotification[] = [
  {
    id: 'mock-notif-win',
    type: 'auction_won',
    title: 'You won! 🎉',
    body: 'You won "Dragon Holo Card Pack — Sealed" for ₹2,150 (+ ₹49 shipping). Complete payment from your orders to get it shipped.',
    readAt: null,
    createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
  },
  {
    id: 'mock-notif-shipped',
    type: 'order_update',
    title: 'Order shipped 📦',
    body: 'Your Vitamin C Serum 30ml from glow.lab is on its way.',
    readAt: new Date(Date.now() - 3600000).toISOString(),
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
];
