import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useCart } from '../store/cart';
import { colors, radius } from '../theme';
import { formatINR, type FeedItem } from '../types';

// Vertical feed (Explore tab): live shows, shoppable videos and product
// cards from GET /feed (cursor pagination). Mock mode pages the same
// shape locally. Like/save are local until likes/saves endpoints land.
const CARD_HEIGHT = Dimensions.get('window').height * 0.72;
const PAGE_SIZE = 5;

function FeedCard({ item }: { item: FeedItem }) {
  const router = useRouter();
  const add = useCart((s) => s.add);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const isLive = item.kind === 'live';

  return (
    <View style={[styles.card, { backgroundColor: item.product.imageColor }]}>
      {/* TODO: replace color stage with expo-video HLS playback / live stream */}
      <Text style={styles.cardEmoji}>{item.product.emoji ?? '🛍️'}</Text>
      <View style={styles.topRow}>
        {isLive ? (
          <View style={styles.liveBadge}>
            <Text style={styles.liveBadgeText}>
              ▶ Live · {(item.viewerCount ?? 0).toLocaleString('en-IN')}
            </Text>
          </View>
        ) : (
          <View style={styles.videoBadge}>
            <Text style={styles.liveBadgeText}>
              {item.kind === 'video' ? 'VIDEO' : 'SHOP'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.sideActions}>
        <Pressable style={styles.action} onPress={() => setLiked((v) => !v)}>
          <Ionicons
            name={liked ? 'heart' : 'heart-outline'}
            size={30}
            color={liked ? colors.primary : '#fff'}
          />
          <Text style={styles.actionLabel}>
            {(item.likes + (liked ? 1 : 0)).toLocaleString('en-IN')}
          </Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => setSaved((v) => !v)}>
          <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={28} color="#fff" />
          <Text style={styles.actionLabel}>Save</Text>
        </Pressable>
        <Pressable style={styles.action} onPress={() => router.push('/cart')}>
          <Ionicons name="cart-outline" size={28} color="#fff" />
          <Text style={styles.actionLabel}>Cart</Text>
        </Pressable>
      </View>

      <View style={styles.bottom}>
        <Text style={styles.seller}>
          @{item.seller.shopName} · ★ {item.seller.rating.toFixed(1)}
        </Text>
        <Text style={styles.caption}>{item.caption}</Text>
        <Pressable
          style={styles.productCard}
          onPress={() =>
            isLive && item.showId
              ? router.push({ pathname: '/live/[id]', params: { id: item.showId } })
              : router.push({ pathname: '/product/[id]', params: { id: item.product.id } })
          }
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={1}>
              {item.product.title}
            </Text>
            <Text style={styles.productPrice}>{formatINR(item.product.pricePaise)}</Text>
          </View>
          {isLive ? (
            <Text style={styles.joinBtn}>Join live</Text>
          ) : (
            <Pressable style={styles.addBtn} onPress={() => add(item.product)}>
              <Text style={styles.addBtnText}>Add</Text>
            </Pressable>
          )}
        </Pressable>
      </View>
    </View>
  );
}

export function FeedList() {
  const apiUrl = useSettings((s) => s.apiUrl);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);

  const loadFirst = useCallback(async (isRefresh = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await api.getFeed({ limit: PAGE_SIZE });
      setItems(page.items);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the feed.');
    } finally {
      loadingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
    // Reload when the persisted backend endpoint changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiUrl]);

  useEffect(() => {
    void loadFirst();
  }, [loadFirst]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingRef.current) return;
    loadingRef.current = true;
    setLoadingMore(true);
    try {
      const page = await api.getFeed({ cursor, limit: PAGE_SIZE });
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...page.items.filter((i) => !seen.has(i.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      // Keep what's on screen; pull-to-refresh retries from the top.
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, [cursor]);

  if (loading && items.length === 0) {
    return (
      <View style={styles.stateWrap}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.empty}>Loading your feed…</Text>
      </View>
    );
  }
  if (error && items.length === 0) {
    return (
      <View style={styles.stateWrap}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={() => void loadFirst()}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.id}
      renderItem={({ item }) => <FeedCard item={item} />}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      getItemLayout={(_, index) => ({
        length: CARD_HEIGHT,
        offset: CARD_HEIGHT * index,
        index,
      })}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.6}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadFirst(true)}
          tintColor={colors.primary}
        />
      }
      ListEmptyComponent={
        <Text style={styles.empty}>Nothing in the feed yet.</Text>
      }
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator color={colors.primary} style={{ margin: 16 }} />
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  card: {
    height: CARD_HEIGHT,
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: radius.xl,
    marginHorizontal: 12,
    marginBottom: 12,
    overflow: 'hidden',
  },
  cardEmoji: {
    position: 'absolute',
    alignSelf: 'center',
    top: '32%',
    fontSize: 110,
    opacity: 0.9,
  },
  topRow: { flexDirection: 'row', marginTop: 8 },
  liveBadge: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  videoBadge: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  liveBadgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  sideActions: { position: 'absolute', right: 12, bottom: 150, alignItems: 'center', gap: 18 },
  action: { alignItems: 'center' },
  actionLabel: { color: '#fff', fontSize: 11, marginTop: 2 },
  bottom: { marginBottom: 8 },
  seller: { color: '#fff', fontWeight: '700', fontSize: 16 },
  caption: { color: '#f3f4f6', marginVertical: 6 },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.stageSurface,
    borderRadius: radius.md,
    padding: 12,
  },
  productTitle: { color: '#fff', fontWeight: '600' },
  productPrice: { color: '#fda4af', fontWeight: '700', marginTop: 2 },
  joinBtn: {
    color: '#fff',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontWeight: '700',
    overflow: 'hidden',
  },
  addBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  addBtnText: { color: '#fff', fontWeight: '700' },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 24 },
  errorText: { color: colors.text, textAlign: 'center' },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
});
