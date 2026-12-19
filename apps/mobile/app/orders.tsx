import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api, USE_MOCKS } from '../src/lib/api';
import { useAuth } from '../src/lib/auth';
import { colors, radius } from '../src/theme';
import { formatINR, type Order } from '../src/types';

// Orders: purchases + sales from GET /orders (real mode), including
// auction wins created by the closing sweep (PENDING_PAYMENT until
// Razorpay lands — Pay now is a stub notice for now).

const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: 'Pending payment',
  PAID: 'Paid',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

export default function Orders() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payNotice, setPayNotice] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setOrders(await api.getOrders());
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Could not load orders. Check the backend endpoint.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!USE_MOCKS && !authUser) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Sign in to see your orders</Text>
        <Text style={styles.emptyBody}>
          Auction wins and purchases live here once you are signed in.
        </Text>
        <Pressable style={styles.cta} onPress={() => router.push('/sign-in')}>
          <Text style={styles.ctaText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Orders</Text>
      <Text style={styles.subtitle}>Every Win Matters — wins land here.</Text>
      {payNotice ? (
        <Pressable style={styles.notice} onPress={() => setPayNotice(null)}>
          <Text style={styles.noticeText}>{payNotice}</Text>
        </Pressable>
      ) : null}
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.emptyBody}>{error}</Text>
          <Pressable style={styles.cta} onPress={() => void load()}>
            <Text style={styles.ctaText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>No orders yet</Text>
              <Text style={styles.emptyBody}>
                Win an auction or buy from the shop and it will show up here.
              </Text>
            </View>
          }
          renderItem={({ item: order }) => {
            const isWin = Boolean(order.auctionId);
            const isSale = authUser ? order.sellerId === authUser.id : false;
            const counterparty = isSale
              ? (order.buyer?.name ?? order.buyer?.email ?? 'Buyer')
              : (order.seller?.sellerProfile?.shopName ??
                order.seller?.name ??
                'Seller');
            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>
                    {isWin ? '🔨 Auction win' : isSale ? 'Sale' : 'Purchase'}
                    {' · '}
                    {counterparty}
                  </Text>
                  <View
                    style={[
                      styles.statusPill,
                      order.status === 'PENDING_PAYMENT' && styles.statusPending,
                    ]}
                  >
                    <Text style={styles.statusText}>
                      {STATUS_LABEL[order.status] ?? order.status}
                    </Text>
                  </View>
                </View>
                {order.items.map((item, i) => (
                  <Text key={item.id ?? `${order.id}-${i}`} style={styles.itemLine}>
                    {item.product?.title ?? 'Item'} × {item.quantity} ·{' '}
                    {formatINR(item.pricePaise)}
                    {item.source === 'AUCTION' ? ' · won live' : ''}
                  </Text>
                ))}
                <Text style={styles.meta}>
                  {new Date(order.createdAt).toLocaleString('en-IN')} · Shipping{' '}
                  {formatINR(order.shippingPaise)}
                </Text>
                <View style={styles.totalRow}>
                  <Text style={styles.total}>
                    Total {formatINR(order.totalPaise)}
                  </Text>
                  {order.status === 'PENDING_PAYMENT' && !isSale ? (
                    <Pressable
                      style={styles.payBtn}
                      onPress={() =>
                        setPayNotice(
                          'Payments are coming soon (Razorpay) — this order is saved as pending payment.',
                        )
                      }
                    >
                      <Text style={styles.payBtnText}>Pay now</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  title: {
    color: colors.text, fontSize: 24, fontWeight: '800',
    paddingHorizontal: 16, paddingTop: 16,
  },
  subtitle: { color: colors.primary, fontWeight: '700', paddingHorizontal: 16, marginTop: 2 },
  center: { alignItems: 'center', padding: 32, gap: 10 },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  emptyBody: { color: colors.textMuted, textAlign: 'center' },
  cta: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 22, paddingVertical: 12, marginTop: 6,
  },
  ctaText: { color: '#fff', fontWeight: '800' },
  notice: {
    margin: 16, marginBottom: 0, backgroundColor: colors.primarySoft,
    borderRadius: radius.md, padding: 12,
  },
  noticeText: { color: colors.primaryDark, fontWeight: '600', fontSize: 13 },
  card: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.lg, padding: 14, marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', gap: 8, marginBottom: 8,
  },
  cardTitle: { color: colors.text, fontWeight: '800', flex: 1 },
  statusPill: {
    backgroundColor: colors.surfaceMuted, borderRadius: radius.pill,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  statusPending: { backgroundColor: colors.primarySoft },
  statusText: { color: colors.primaryDark, fontSize: 12, fontWeight: '800' },
  itemLine: { color: colors.text, marginBottom: 2 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 6 },
  totalRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginTop: 10,
  },
  total: { color: colors.text, fontSize: 16, fontWeight: '800' },
  payBtn: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 18, paddingVertical: 9,
  },
  payBtnText: { color: '#fff', fontWeight: '800' },
});
