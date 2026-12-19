import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api } from '../lib/api';
import { useSettings } from '../lib/settings';
import { useCart } from '../store/cart';
import { colors, radius } from '../theme';
import type { Product, ProductSort, SearchResults } from '../types';
import { ProductCard } from './ProductCard';

// Shop grid (Explore tab, "Shop" segment). Real mode: GET /products with
// category/search/sort/pagination, categories from GET /categories, and
// a combined-search strip (sellers + live shows) from GET /search when a
// query is present. Mock mode mirrors the same shapes locally.
const PAGE_SIZE = 12;
const SORTS: { id: ProductSort; label: string }[] = [
  { id: 'newest', label: 'Newest' },
  { id: 'popular', label: 'Popular' },
  { id: 'price_low', label: 'Price ↑' },
  { id: 'price_high', label: 'Price ↓' },
];

export function ShopGrid({ initialQuery = '' }: { initialQuery?: string }) {
  const router = useRouter();
  const add = useCart((s) => s.add);
  const apiUrl = useSettings((s) => s.apiUrl);
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState<ProductSort>('newest');
  const [categories, setCategories] = useState<string[]>(['All']);
  const [items, setItems] = useState<Product[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    api
      .getCategories()
      .then((cats) => setCategories(['All', ...cats.map((c) => c.label)]))
      .catch(() => undefined); // chips fall back to All; grid error shows below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiUrl]);

  const load = useCallback(
    async (nextPage: number, isRefresh = false) => {
      const seq = ++requestSeq.current;
      if (nextPage > 1) setLoadingMore(true);
      else if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const q = query.trim();
        const [result, combined] = await Promise.all([
          api.getProducts({
            category,
            q: q || undefined,
            sort,
            page: nextPage,
            limit: PAGE_SIZE,
          }),
          nextPage === 1 && q ? api.search(q) : Promise.resolve(null),
        ]);
        if (seq !== requestSeq.current) return; // stale response
        setItems((prev) =>
          nextPage === 1
            ? result.items
            : [
                ...prev,
                ...result.items.filter(
                  (p) => !prev.some((existing) => existing.id === p.id),
                ),
              ],
        );
        setPage(result.page);
        setHasMore(result.hasMore);
        if (nextPage === 1) setSearchResults(combined);
      } catch (e) {
        if (seq === requestSeq.current) {
          setError(e instanceof Error ? e.message : 'Could not load products.');
        }
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiUrl, category, query, sort],
  );

  // Debounce typing so search doesn't fire per keystroke.
  useEffect(() => {
    const t = setTimeout(() => void load(1), 300);
    return () => clearTimeout(t);
  }, [load]);

  const searchStrip =
    searchResults &&
    (searchResults.sellers.length > 0 || searchResults.shows.length > 0) ? (
      <View style={styles.strip}>
        {searchResults.shows.map((show) => (
          <Pressable
            key={`show-${show.id}`}
            style={styles.stripChip}
            onPress={() =>
              router.push({ pathname: '/live/[id]', params: { id: show.id } })
            }
          >
            <Text style={styles.stripChipText}>
              ▶ {show.seller.shopName} · {show.title}
            </Text>
          </Pressable>
        ))}
        {searchResults.sellers.map((seller) => (
          <View key={`seller-${seller.id}`} style={styles.stripChip}>
            <Text style={styles.stripChipText}>
              @{seller.shopName} · ★ {seller.rating.toFixed(1)}
            </Text>
          </View>
        ))}
      </View>
    ) : null;

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <Ionicons name="search" size={18} color={colors.primary} />
        <TextInput
          style={styles.search}
          placeholder="Search SHOPON products, live shows, sellers..."
          placeholderTextColor={colors.textFaint}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.textFaint} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {categories.map((c) => (
          <Pressable
            key={c}
            onPress={() => setCategory(c)}
            style={[styles.chip, category === c && styles.chipActive]}
          >
            <Text style={[styles.chipText, category === c && styles.chipTextActive]}>
              {c}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.sortRow}
      >
        {SORTS.map((s) => (
          <Pressable
            key={s.id}
            onPress={() => setSort(s.id)}
            style={[styles.sortChip, sort === s.id && styles.sortChipActive]}
          >
            <Text style={[styles.sortText, sort === s.id && styles.sortTextActive]}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {searchStrip}
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        numColumns={2}
        contentContainerStyle={{ padding: 6, paddingBottom: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(1, true)}
            tintColor={colors.primary}
          />
        }
        onEndReached={() => {
          if (hasMore && !loadingMore && !loading) void load(page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          loading ? (
            <View style={styles.stateWrap}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={styles.empty}>Loading products…</Text>
            </View>
          ) : error ? (
            <View style={styles.stateWrap}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable style={styles.retryBtn} onPress={() => void load(1)}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.empty}>No products match.</Text>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.primary} style={{ margin: 16 }} />
          ) : hasMore ? (
            <Pressable
              style={styles.loadMoreBtn}
              onPress={() => void load(page + 1)}
            >
              <Text style={styles.loadMoreText}>Load more</Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })}
            onAdd={() => add(item)}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, paddingTop: 8 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    marginHorizontal: 16,
  },
  search: { flex: 1, color: colors.text, paddingVertical: 12 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 12 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.textMuted, fontSize: 13 },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  sortRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  sortChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.primarySoft,
  },
  sortChipActive: { backgroundColor: colors.text },
  sortText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  sortTextActive: { color: '#fff' },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, paddingBottom: 0 },
  stripChip: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  stripChipText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  stateWrap: { alignItems: 'center', gap: 12, padding: 24 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 24 },
  errorText: { color: colors.text, textAlign: 'center', marginTop: 24 },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  loadMoreBtn: {
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 24,
    paddingVertical: 10,
    margin: 12,
  },
  loadMoreText: { color: colors.primary, fontWeight: '800' },
});
