import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { homeCategories } from '../../src/data/mock';
import { api } from '../../src/lib/api';
import { useSettings } from '../../src/lib/settings';
import { colors, radius } from '../../src/theme';
import { formatINR, type HomeCategory, type LiveShowSummary } from '../../src/types';

// ShopOn Home: search bar, category tiles, banner hero, live show cards.
// Real mode reads GET /categories + GET /shows/live (live + scheduled);
// mock mode returns the same shapes from src/data/mock.ts via api.ts.
const FOR_YOU: HomeCategory = homeCategories[0];

function LiveShowCardView({ show }: { show: LiveShowSummary }) {
  const router = useRouter();
  const isLive = show.status === 'LIVE';
  const scheduledLabel = show.scheduledAt
    ? new Date(show.scheduledAt).toLocaleString('en-IN', {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;
  return (
    <View style={styles.showWrap}>
      <View style={styles.sellerRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {(show.seller.avatarInitials ?? show.seller.shopName[0] ?? 'S').toUpperCase()}
          </Text>
        </View>
        <View>
          <Text style={styles.sellerHandle}>{show.seller.shopName}</Text>
          <Text style={styles.sellerMeta}>
            ★ {show.seller.rating.toFixed(1)} ·{' '}
            {show.seller.followers.toLocaleString('en-IN')} followers
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        <View style={{ flex: 1 }} />
        <View style={styles.categoryPill}>
          <Text style={styles.categoryPillText}>{show.category}</Text>
        </View>
      </View>

      <Pressable
        onPress={() =>
          router.push({ pathname: '/live/[id]', params: { id: show.id } })
        }
      >
        {/* Gradient placeholder thumbnail until show artwork uploads exist. */}
        <LinearGradient
          colors={show.thumbnail.colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.thumb}
        >
          <View style={styles.liveBadge}>
            <Text style={styles.liveBadgeText}>
              {isLive
                ? `▶ Live · ${show.viewerCount.toLocaleString('en-IN')}`
                : `🗓 ${scheduledLabel ?? 'Scheduled'}`}
            </Text>
          </View>
          <Text style={styles.thumbEmoji}>{show.thumbnail.emoji}</Text>
          <Text style={styles.thumbTitle}>{show.title}</Text>
          {show.pinnedProduct ? (
            <Text style={styles.thumbSubtitle} numberOfLines={1}>
              {show.pinnedProduct.title} · {formatINR(show.pinnedProduct.pricePaise)}
            </Text>
          ) : null}
          {show.activeAuction ? (
            <Text style={styles.startingBid}>
              Auctions from {formatINR(show.activeAuction.startPricePaise)}
              {show.activeAuction.currentPricePaise >
              show.activeAuction.startPricePaise
                ? ` · now ${formatINR(show.activeAuction.currentPricePaise)}`
                : ''}
            </Text>
          ) : null}
        </LinearGradient>
      </Pressable>
    </View>
  );
}

export default function Home() {
  const router = useRouter();
  const apiUrl = useSettings((s) => s.apiUrl);
  const [selected, setSelected] = useState('For You');
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState<HomeCategory[]>([FOR_YOU]);
  const [shows, setShows] = useState<LiveShowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      api
        .getNotifications()
        .then((page) => {
          if (!cancelled) setUnreadCount(page.unreadCount);
        })
        .catch(() => {
          // Signed out / API down: bell just shows no badge.
          if (!cancelled) setUnreadCount(0);
        });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const load = useCallback(
    async (category: string, isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [cats, liveShows] = await Promise.all([
          api.getCategories(),
          api.getLiveShows({ category }),
        ]);
        setCategories([FOR_YOU, ...cats]);
        setShows(liveShows);
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : 'Could not load live shows. Check the backend endpoint.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // Reload when the persisted backend endpoint changes (Sign-in screen).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiUrl],
  );

  useEffect(() => {
    void load(selected);
  }, [load, selected]);

  const submitSearch = () => {
    const q = query.trim();
    router.push({
      pathname: '/explore',
      params: { segment: 'shop', q },
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.searchRow}>
          <Ionicons name="search" size={18} color={colors.primary} />
          <TextInput
            style={styles.search}
            placeholder="Search SHOPON"
            placeholderTextColor={colors.textFaint}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submitSearch}
            returnKeyType="search"
          />
        </View>
        <Pressable style={styles.iconBtn} accessibilityLabel="Wallet">
          <Ionicons name="wallet-outline" size={22} color={colors.text} />
        </Pressable>
        <Pressable
          style={styles.iconBtn}
          accessibilityLabel="Notifications"
          onPress={() => router.push('/notifications')}
        >
          <Ionicons name="notifications-outline" size={22} color={colors.text} />
          {unreadCount > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>
                {unreadCount > 9 ? '9+' : unreadCount}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tiles}
      >
        {categories.map((c) => {
          const active = selected === c.label;
          return (
            <Pressable
              key={c.id}
              onPress={() => setSelected(c.label)}
              style={[
                styles.tile,
                { backgroundColor: active ? colors.primary : colors.surfaceMuted },
                active && styles.tileActive,
              ]}
            >
              <Text style={[styles.tileLabel, active && styles.tileLabelActive]}>
                {c.label}
              </Text>
              <View
                style={[
                  styles.tileIcon,
                  { backgroundColor: active ? '#fff7e0' : c.color },
                ]}
              >
                <Text style={styles.tileEmoji}>{c.emoji}</Text>
              </View>
              {c.showCount ? (
                <Text style={[styles.tileCount, active && styles.tileLabelActive]}>
                  {c.showCount} live
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      <FlatList
        ListHeaderComponent={
          <Image
            source={require('../../assets/shopon-banner.png')}
            style={styles.heroBanner}
            resizeMode="cover"
            accessibilityLabel="Watch on ShopOn — Every Win Matters"
          />
        }
        data={shows}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => <LiveShowCardView show={item} />}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(selected, true)}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.stateWrap}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={styles.empty}>Loading live shows…</Text>
              {/* Skeleton cards while the first page loads. */}
              {[0, 1].map((i) => (
                <View key={i} style={styles.skeleton} />
              ))}
            </View>
          ) : error ? (
            <View style={styles.stateWrap}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable
                style={styles.retryBtn}
                onPress={() => void load(selected)}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.empty}>
              No live shows in this category yet.
            </Text>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingTop: 8 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  searchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
  },
  search: { flex: 1, color: colors.text, paddingVertical: 12 },
  bellBadge: {
    position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18,
    borderRadius: radius.pill, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  bellBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tiles: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  tile: {
    width: 104,
    borderRadius: radius.lg,
    padding: 10,
    alignItems: 'center',
    gap: 8,
  },
  tileActive: { borderWidth: 2, borderColor: '#fbbf24' },
  tileLabel: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 13,
    textAlign: 'center',
    minHeight: 32,
  },
  tileLabelActive: { color: '#fff' },
  tileIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileEmoji: { fontSize: 26 },
  tileCount: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  showWrap: { paddingHorizontal: 16, marginBottom: 20 },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '800' },
  sellerHandle: { color: colors.text, fontWeight: '700', fontSize: 16 },
  sellerMeta: { color: colors.textMuted, fontSize: 12 },
  categoryPill: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  categoryPillText: { color: colors.primary, fontWeight: '700', fontSize: 12 },
  thumb: {
    borderRadius: radius.xl,
    minHeight: 300,
    padding: 16,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  liveBadge: {
    position: 'absolute',
    top: 14,
    left: 14,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  liveBadgeText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  thumbEmoji: { fontSize: 72, textAlign: 'center', marginBottom: 12 },
  thumbTitle: {
    color: '#fff',
    fontSize: 32,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 6,
  },
  thumbSubtitle: { color: '#fff', textAlign: 'center', marginTop: 4, fontWeight: '600' },
  startingBid: {
    color: '#fff',
    textAlign: 'center',
    marginTop: 8,
    fontWeight: '800',
  },
  heroBanner: {
    marginHorizontal: 16,
    marginBottom: 18,
    height: 120,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  stateWrap: { paddingHorizontal: 16, alignItems: 'center', gap: 12 },
  skeleton: {
    width: '100%',
    height: 180,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceMuted,
  },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 24 },
  errorText: { color: colors.text, textAlign: 'center', marginTop: 24 },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
});
