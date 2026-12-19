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
import type { AppNotification } from '../src/types';

// Notifications from GET /notifications (auction_won, item_sold, …).
// Tapping marks read; auction wins jump to Orders.

export default function Notifications() {
  const router = useRouter();
  const authUser = useAuth((s) => s.user);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await api.getNotifications();
      setItems(page.items);
      setUnread(page.unreadCount);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Could not load notifications. Check the backend endpoint.',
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

  const open = async (n: AppNotification) => {
    if (!n.readAt) {
      setItems((prev) =>
        prev.map((x) =>
          x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x,
        ),
      );
      setUnread((u) => Math.max(0, u - 1));
      try {
        await api.markNotificationRead(n.id);
      } catch {
        // Optimistic read state stands; next refresh resyncs.
      }
    }
    if (n.type === 'auction_won' || n.type === 'item_sold') {
      router.push('/orders');
    }
  };

  const markAll = async () => {
    setItems((prev) =>
      prev.map((x) => ({ ...x, readAt: x.readAt ?? new Date().toISOString() })),
    );
    setUnread(0);
    try {
      await api.markAllNotificationsRead();
    } catch {
      void load(true);
    }
  };

  if (!USE_MOCKS && !authUser) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Sign in for notifications</Text>
        <Text style={styles.emptyBody}>
          Auction wins and sales alerts will appear here.
        </Text>
        <Pressable style={styles.cta} onPress={() => router.push('/sign-in')}>
          <Text style={styles.ctaText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>
            {unread > 0 ? `${unread} unread` : 'All caught up'}
          </Text>
        </View>
        {unread > 0 ? (
          <Pressable onPress={() => void markAll()}>
            <Text style={styles.markAll}>Mark all read</Text>
          </Pressable>
        ) : null}
      </View>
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
          data={items}
          keyExtractor={(n) => n.id}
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
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.emptyBody}>
                Win an auction and the good news lands here.
              </Text>
            </View>
          }
          renderItem={({ item: n }) => (
            <Pressable
              style={[styles.card, !n.readAt && styles.cardUnread]}
              onPress={() => void open(n)}
            >
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>{n.title}</Text>
                {!n.readAt ? <View style={styles.dot} /> : null}
              </View>
              <Text style={styles.body}>{n.body}</Text>
              <Text style={styles.meta}>
                {new Date(n.createdAt).toLocaleString('en-IN')}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 16,
  },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.primary, fontWeight: '700', marginTop: 2 },
  markAll: { color: colors.primary, fontWeight: '800' },
  center: { alignItems: 'center', padding: 32, gap: 10 },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  emptyBody: { color: colors.textMuted, textAlign: 'center' },
  cta: {
    backgroundColor: colors.primary, borderRadius: radius.pill,
    paddingHorizontal: 22, paddingVertical: 12, marginTop: 6,
  },
  ctaText: { color: '#fff', fontWeight: '800' },
  card: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.lg, padding: 14, marginBottom: 12,
  },
  cardUnread: { borderColor: colors.primary, backgroundColor: '#fff5f9' },
  cardHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', gap: 8,
  },
  cardTitle: { color: colors.text, fontWeight: '800', flex: 1 },
  dot: {
    width: 10, height: 10, borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  body: { color: colors.textMuted, marginTop: 4, lineHeight: 19 },
  meta: { color: colors.textFaint, fontSize: 12, marginTop: 8 },
});
