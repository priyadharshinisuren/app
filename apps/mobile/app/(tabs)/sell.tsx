import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { products } from '../../src/data/mock';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { useSettings } from '../../src/lib/settings';
import { colors, primaryGradient, radius } from '../../src/theme';
import { formatINR, type RevenuePoint, type SellerDashboard } from '../../src/types';

// Sell tab.
// - Seller accounts: creative dashboard (GET /seller/dashboard in real
//   mode, rich mock data in demo mode) with the go-live flow below it.
// - Buyer accounts: "Become a seller" upgrade (POST /auth/become-seller
//   in real mode, local role switch in mock mode), then the dashboard.
// Every Win Matters.

const compactINR = (paise: number): string => {
  const rupees = paise / 100;
  if (rupees >= 100000) return `₹${(rupees / 100000).toFixed(1)}L`;
  if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(1)}k`;
  return formatINR(paise);
};

const STATUS_STYLES: Record<string, { bg: string; fg: string; label: string }> = {
  PAID: { bg: '#dcfce7', fg: '#15803d', label: 'Paid' },
  SHIPPED: { bg: '#dbeafe', fg: '#1d4ed8', label: 'Shipped' },
  DELIVERED: { bg: '#e0e7ff', fg: '#4338ca', label: 'Delivered' },
  PENDING_PAYMENT: { bg: '#fef3c7', fg: '#b45309', label: 'Pending payment' },
  CANCELLED: { bg: '#fee2e2', fg: '#b91c1c', label: 'Cancelled' },
  REFUNDED: { bg: '#f3e8ff', fg: '#7e22ce', label: 'Refunded' },
};

function StatusPill({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? {
    bg: colors.surfaceMuted,
    fg: colors.textMuted,
    label: status,
  };
  return (
    <View style={[styles.pill, { backgroundColor: style.bg }]}>
      <Text style={[styles.pillText, { color: style.fg }]}>{style.label}</Text>
    </View>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <View style={styles.kpiCard}>
      <View style={styles.kpiIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiSub}>{sub}</Text>
    </View>
  );
}

/** 7D/30D revenue bars with plain Views + pink gradients (no chart lib). */
function RevenueChart({ points }: { points: RevenuePoint[] }) {
  const max = Math.max(...points.map((p) => p.totalPaise), 1);
  return (
    <View style={styles.chart}>
      {points.map((point, i) => {
        const heightPct = Math.max(4, Math.round((point.totalPaise / max) * 100));
        const isToday = i === points.length - 1;
        return (
          <View key={point.date} style={styles.chartCol}>
            {points.length <= 7 ? (
              <Text style={styles.chartValue}>{compactINR(point.totalPaise)}</Text>
            ) : null}
            <View style={styles.chartTrack}>
              <LinearGradient
                colors={
                  isToday
                    ? primaryGradient
                    : ['#ffb3cd', '#ff7dab']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={[styles.chartBar, { height: `${heightPct}%` }]}
              />
            </View>
            <Text style={[styles.chartLabel, isToday && styles.chartLabelToday]}>
              {points.length <= 7 ? point.label : i % 5 === 0 ? point.label : ''}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export default function Sell() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const becomeSeller = useAuth((s) => s.becomeSeller);
  const settingsType = useSettings((s) => s.currentAccountType);
  const becomeSellerLocal = useSettings((s) => s.becomeSellerLocal);

  const isSeller = USE_MOCKS
    ? settingsType === 'SELLER'
    : authUser?.accountType === 'SELLER';

  const [dashboard, setDashboard] = useState<SellerDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);
  const [range, setRange] = useState<'7d' | '30d'>('7d');
  const [notice, setNotice] = useState<string | null>(null);

  // Go-live form (existing flow, kept below the dashboard).
  const [title, setTitle] = useState('');
  const [pinnedId, setPinnedId] = useState(products[0].id);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const goLiveY = useRef(0);

  // Become-a-seller form.
  const [shopName, setShopName] = useState('');
  const [upgrading, setUpgrading] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setDashError(null);
    try {
      setDashboard(await api.getSellerDashboard());
    } catch (err) {
      setDashError(
        err instanceof Error
          ? err.message
          : 'Could not load your dashboard. Is the API running?',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSeller) void loadDashboard();
  }, [isSeller, loadDashboard]);

  const upgrade = async () => {
    setUpgrading(true);
    setUpgradeError(null);
    try {
      if (USE_MOCKS) {
        await becomeSellerLocal();
      } else {
        await becomeSeller(shopName);
      }
      setNotice('Welcome to selling on ShopOn — Every Win Matters 🎉');
    } catch (err) {
      setUpgradeError(
        err instanceof Error ? err.message : 'Upgrade failed. Try again.',
      );
    } finally {
      setUpgrading(false);
    }
  };

  const goLive = async () => {
    if (USE_MOCKS) {
      router.push({ pathname: '/live/[id]', params: { id: 'show1', role: 'host' } });
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const show = await api.createShow(title.trim() || 'Live show');
      await api.startShow(show.id);
      // Pinning uses mock product ids until the catalog is wired to the API;
      // don't block going live if the pin fails.
      await api.pinProduct(show.id, pinnedId).catch(() => undefined);
      router.push({ pathname: '/live/[id]', params: { id: show.id, role: 'host' } });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not start the show. Is the API running?',
      );
    } finally {
      setStarting(false);
    }
  };

  // --- Signed out (real mode): sign in first ---
  if (!USE_MOCKS && !authUser) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Image
          source={require('../../assets/shopon-banner.png')}
          style={styles.banner}
          resizeMode="cover"
          accessibilityLabel="Watch on ShopOn — Every Win Matters"
        />
        <Text style={styles.heading}>Sell live on ShopOn</Text>
        <Text style={styles.body}>
          Sign in with a Seller account to see your dashboard and go live —
          or sign in as a Buyer and upgrade in one tap.
        </Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.push('/sign-in')}>
          <Text style={styles.primaryBtnText}>Sign In</Text>
        </Pressable>
      </ScrollView>
    );
  }

  // --- Buyer: become a seller ---
  if (!isSeller) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Image
          source={require('../../assets/shopon-banner.png')}
          style={styles.banner}
          resizeMode="cover"
          accessibilityLabel="Watch on ShopOn — Every Win Matters"
        />
        <Text style={styles.heading}>Become a seller</Text>
        <Text style={styles.tagline}>Every Win Matters</Text>
        {[
          ['videocam-outline', 'Go live and sell in real time with live auctions'],
          ['trending-up-outline', 'A dashboard for revenue, orders and top products'],
          ['people-outline', 'Grow followers who get notified when you go live'],
          ['wallet-outline', 'Payouts straight to your bank (payments coming soon)'],
        ].map(([icon, text]) => (
          <View key={text} style={styles.benefitRow}>
            <View style={styles.kpiIcon}>
              <Ionicons
                name={icon as keyof typeof Ionicons.glyphMap}
                size={18}
                color={colors.primary}
              />
            </View>
            <Text style={styles.benefitText}>{text}</Text>
          </View>
        ))}
        <TextInput
          style={styles.input}
          placeholder="Shop name (e.g. kicks.kart)"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          value={shopName}
          onChangeText={setShopName}
        />
        <Pressable
          style={[styles.primaryBtn, upgrading && styles.btnDisabled]}
          onPress={upgrade}
          disabled={upgrading}
        >
          {upgrading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>Become a seller</Text>
          )}
        </Pressable>
        {upgradeError ? <Text style={styles.error}>{upgradeError}</Text> : null}
        <Text style={styles.note}>
          {USE_MOCKS
            ? 'Demo mode: upgrading switches this device to a Seller account instantly.'
            : 'Upgrades your Buyer account to Seller — you keep the same login and can still buy.'}
        </Text>
      </ScrollView>
    );
  }

  // --- Seller dashboard ---
  const d = dashboard;
  const series = d ? (range === '7d' ? d.revenue.series7d : d.revenue.series30d) : [];
  const rangeTotal = d
    ? range === '7d'
      ? d.revenue.last7dPaise
      : d.revenue.last30dPaise
    : 0;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      {/* Header */}
      <LinearGradient
        colors={primaryGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.headerCard}
      >
        <View style={styles.headerRow}>
          <View style={styles.shopAvatar}>
            <Text style={styles.shopAvatarText}>
              {(d?.shop.shopName ?? 'S')[0].toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.shopName}>{d?.shop.shopName ?? 'My shop'}</Text>
            <Text style={styles.shopMeta}>
              ⭐ {(d?.shop.rating ?? 0).toFixed(1)} ·{' '}
              {(d?.shop.followers ?? 0).toLocaleString('en-IN')} followers
            </Text>
            <Text style={styles.headerTagline}>Every Win Matters</Text>
          </View>
          <View style={styles.sellerBadge}>
            <Text style={styles.sellerBadgeText}>SELLER</Text>
          </View>
        </View>
        <Pressable
          style={styles.goLiveBtn}
          onPress={() =>
            scrollRef.current?.scrollTo({ y: goLiveY.current, animated: true })
          }
        >
          <Ionicons name="radio-outline" size={20} color={colors.primary} />
          <Text style={styles.goLiveBtnText}>Go Live</Text>
        </Pressable>
      </LinearGradient>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      {loading && !d ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
      ) : dashError && !d ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Dashboard unavailable</Text>
          <Text style={styles.body}>{dashError}</Text>
          <Pressable style={styles.primaryBtn} onPress={loadDashboard}>
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : d ? (
        <>
          {/* KPI cards */}
          <View style={styles.kpiGrid}>
            <KpiCard
              icon="cash-outline"
              label="Today's revenue"
              value={compactINR(d.revenue.todayPaise)}
              sub={`${d.revenue.ordersToday} orders today`}
            />
            <KpiCard
              icon="receipt-outline"
              label="Orders (30d)"
              value={String(d.revenue.orders30d)}
              sub={`${d.orders.total} all time`}
            />
            <KpiCard
              icon="hammer-outline"
              label="Avg. winning price"
              value={compactINR(d.auctions.avgWinningPricePaise)}
              sub={`${d.auctions.totalBids.toLocaleString('en-IN')} bids total`}
            />
            <KpiCard
              icon="people-outline"
              label="Followers"
              value={d.shop.followers.toLocaleString('en-IN')}
              sub={`${d.shows.total} shows hosted`}
            />
          </View>

          {/* Revenue chart */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.cardTitle}>Revenue</Text>
                <Text style={styles.bigNumber}>{formatINR(rangeTotal)}</Text>
                {d.revenue.delta7dPct !== null ? (
                  <Text
                    style={[
                      styles.delta,
                      d.revenue.delta7dPct >= 0 ? styles.deltaUp : styles.deltaDown,
                    ]}
                  >
                    {d.revenue.delta7dPct >= 0 ? '▲' : '▼'}{' '}
                    {Math.abs(d.revenue.delta7dPct)}% vs previous 7 days
                  </Text>
                ) : null}
              </View>
              <View style={styles.rangeToggle}>
                {(['7d', '30d'] as const).map((r) => (
                  <Pressable
                    key={r}
                    style={[styles.rangeBtn, range === r && styles.rangeBtnActive]}
                    onPress={() => setRange(r)}
                  >
                    <Text
                      style={[
                        styles.rangeBtnText,
                        range === r && styles.rangeBtnTextActive,
                      ]}
                    >
                      {r.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <RevenueChart points={series} />
          </View>

          {/* Quick actions */}
          <View style={styles.quickRow}>
            {[
              ['add-circle-outline', 'Add product'],
              ['calendar-outline', 'Schedule show'],
              ['receipt-outline', 'Orders'],
              ['wallet-outline', 'Payouts'],
            ].map(([icon, label]) => (
              <Pressable
                key={label}
                style={styles.quickAction}
                onPress={() =>
                  setNotice(
                    label === 'Orders'
                      ? 'Recent orders are listed below.'
                      : `${label}: coming soon — go live below to sell now.`,
                  )
                }
              >
                <View style={styles.kpiIcon}>
                  <Ionicons
                    name={icon as keyof typeof Ionicons.glyphMap}
                    size={20}
                    color={colors.primary}
                  />
                </View>
                <Text style={styles.quickLabel}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Payouts (mocked until payments land) */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>Payouts</Text>
              <StatusPill status="PENDING_PAYMENT" />
            </View>
            <Text style={styles.bigNumber}>
              {formatINR(Math.round(d.revenue.last30dPaise * 0.9))}
            </Text>
            <Text style={styles.body}>
              Estimated balance (90% of 30-day revenue) · next payout{' '}
              {new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
              })}
              . Demo estimate — real payouts arrive with Razorpay/Stripe.
            </Text>
          </View>

          {/* Up next / latest show */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Shows</Text>
            <Text style={styles.body}>
              {d.shows.live > 0
                ? `🔴 ${d.shows.live} show live now`
                : 'No show live right now'}
              {d.shows.next
                ? `\nUp next: ${d.shows.next.title}${
                    d.shows.next.scheduledAt
                      ? ` · ${new Date(d.shows.next.scheduledAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
                      : ''
                  }`
                : ''}
              {d.shows.latest
                ? `\nLatest: ${d.shows.latest.title} (${d.shows.latest.status})`
                : ''}
            </Text>
            <Text style={styles.body}>
              🏆 {d.auctions.itemsSoldViaAuction} items sold via auction ·{' '}
              {d.auctions.endedWithWinner} auctions won
            </Text>
          </View>

          {/* Top products */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Top products · {d.products.active} active
            </Text>
            {d.products.top.length === 0 ? (
              <Text style={styles.body}>
                No sales yet — go live and make your first win.
              </Text>
            ) : (
              d.products.top.map((p, i) => (
                <View key={p.productId} style={styles.listRow}>
                  <Text style={styles.rank}>{i + 1}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{p.title}</Text>
                    <Text style={styles.listMeta}>
                      {p.category} · {p.units} sold
                    </Text>
                  </View>
                  <Text style={styles.listValue}>{compactINR(p.revenuePaise)}</Text>
                </View>
              ))
            )}
          </View>

          {/* Recent orders */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Recent orders</Text>
            {d.orders.recent.length === 0 ? (
              <Text style={styles.body}>No orders yet.</Text>
            ) : (
              d.orders.recent.map((o) => (
                <View key={o.id} style={styles.orderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>
                      {o.items
                        .map((i) => `${i.title} ×${i.quantity}`)
                        .join(', ')}
                    </Text>
                    <Text style={styles.listMeta}>
                      {o.buyer.name ?? o.buyer.email ?? 'Buyer'} ·{' '}
                      {new Date(o.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={styles.listValue}>{formatINR(o.totalPaise)}</Text>
                    <StatusPill status={o.status} />
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      ) : null}

      {/* Go-live flow */}
      <View
        style={styles.card}
        onLayout={(e) => {
          goLiveY.current = e.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.cardTitle}>Sell live on ShopOn</Text>
        <TextInput
          style={styles.input}
          placeholder="Show title, e.g. Sneaker drop — auctions from ₹1"
          placeholderTextColor={colors.textFaint}
          value={title}
          onChangeText={setTitle}
        />
        <Text style={styles.label}>Pin a product to start</Text>
        {products.slice(0, 4).map((p) => (
          <Pressable
            key={p.id}
            onPress={() => setPinnedId(p.id)}
            style={[styles.productRow, pinnedId === p.id && styles.productRowActive]}
          >
            <Text style={styles.productTitle}>{p.title}</Text>
            <Text style={styles.productPrice}>{formatINR(p.pricePaise)}</Text>
          </Pressable>
        ))}
        <Pressable
          style={[styles.primaryBtn, starting && styles.btnDisabled]}
          onPress={goLive}
          disabled={starting}
        >
          <Text style={styles.primaryBtnText}>
            {starting ? 'Starting…' : '🔴 Go live'}
          </Text>
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.note}>
          {USE_MOCKS
            ? 'Demo mode (EXPO_PUBLIC_USE_MOCKS=true): dashboard shows mock data and Go live opens the sample live room.'
            : 'Creates a show on the API and joins as host. Real camera/mic publishing needs a dev build (not Expo Go) and LiveKit keys on the API — see README.'}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 40 },
  banner: {
    width: '100%',
    aspectRatio: 1673 / 626,
    borderRadius: radius.lg,
    marginBottom: 18,
    backgroundColor: colors.primarySoft,
  },
  heading: { color: colors.text, fontSize: 26, fontWeight: '900', marginBottom: 6 },
  tagline: { color: colors.primary, fontWeight: '800', fontSize: 16, marginBottom: 18 },
  body: { color: colors.textMuted, lineHeight: 20, marginBottom: 8 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  benefitText: { color: colors.text, flex: 1, lineHeight: 20 },
  headerCard: { borderRadius: radius.xl, padding: 18, marginBottom: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  shopAvatar: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopAvatarText: { color: colors.primary, fontSize: 24, fontWeight: '900' },
  shopName: { color: '#fff', fontSize: 22, fontWeight: '900' },
  shopMeta: { color: 'rgba(255,255,255,0.9)', fontSize: 13, marginTop: 2 },
  headerTagline: { color: '#fff', fontWeight: '700', fontSize: 12, marginTop: 2 },
  sellerBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sellerBadgeText: { color: '#fff', fontWeight: '900', fontSize: 11 },
  goLiveBtn: {
    backgroundColor: '#fff',
    borderRadius: radius.pill,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  goLiveBtnText: { color: colors.primary, fontWeight: '900', fontSize: 17 },
  notice: { color: colors.success, fontWeight: '700', marginBottom: 12 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  kpiCard: {
    flexGrow: 1,
    flexBasis: '47%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 14,
  },
  kpiIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiValue: { color: colors.text, fontSize: 22, fontWeight: '900', marginTop: 10 },
  kpiLabel: { color: colors.text, fontWeight: '700', marginTop: 2 },
  kpiSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  bigNumber: { color: colors.text, fontSize: 26, fontWeight: '900' },
  delta: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  deltaUp: { color: colors.success },
  deltaDown: { color: colors.primary },
  rangeToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 3,
  },
  rangeBtn: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  rangeBtnActive: { backgroundColor: colors.primary },
  rangeBtnText: { color: colors.textMuted, fontWeight: '800', fontSize: 12 },
  rangeBtnTextActive: { color: '#fff' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 170, gap: 6, marginTop: 8 },
  chartCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  chartValue: { color: colors.textMuted, fontSize: 10, fontWeight: '700', marginBottom: 4 },
  chartTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  chartBar: { width: '72%', borderTopLeftRadius: 6, borderTopRightRadius: 6, minHeight: 6 },
  chartLabel: { color: colors.textFaint, fontSize: 10, marginTop: 6 },
  chartLabelToday: { color: colors.primary, fontWeight: '800' },
  quickRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  quickAction: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: 14,
  },
  quickLabel: { color: colors.text, fontWeight: '700', fontSize: 12, textAlign: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  rank: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    color: colors.primary,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 28,
    overflow: 'hidden',
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  listTitle: { color: colors.text, fontWeight: '700' },
  listMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  listValue: { color: colors.primary, fontWeight: '800' },
  pill: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: '800' },
  input: {
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 14,
  },
  label: { color: colors.textMuted, marginBottom: 8, fontWeight: '600' },
  productRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  productRowActive: { borderColor: colors.primary },
  productTitle: { color: colors.text, flex: 1, marginRight: 8 },
  productPrice: { color: colors.primary, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  btnDisabled: { opacity: 0.5 },
  note: { color: colors.textMuted, marginTop: 14, fontSize: 12, lineHeight: 17 },
  error: { color: colors.primary, marginTop: 12, fontSize: 13, fontWeight: '600' },
});
