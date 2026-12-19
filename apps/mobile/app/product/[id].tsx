import { colors } from '../../src/theme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../../src/lib/api';
import { useCart } from '../../src/store/cart';
import { formatINR, type Product } from '../../src/types';

export default function ProductDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const add = useCart((s) => s.add);
  const [product, setProduct] = useState<Product | undefined>();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api
      .getProduct(id)
      .then((p) => {
        if (p) setProduct(p);
        else setError('Product not found.');
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : 'Could not load product.'),
      );
  }, [id]);

  useEffect(load, [load]);

  if (!product) {
    return (
      <View style={[styles.container, styles.stateWrap]}>
        {error ? (
          <>
            <Text style={styles.muted}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={load}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={styles.muted}>Loading…</Text>
          </>
        )}
      </View>
    );
  }

  const seller = product.seller;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
      {/* TODO: real image gallery */}
      <View style={[styles.hero, { backgroundColor: product.imageColor }]}>
        <Text style={styles.heroEmoji}>{product.emoji ?? '🛍️'}</Text>
      </View>
      <Text style={styles.title}>{product.title}</Text>
      <View style={styles.priceRow}>
        <Text style={styles.price}>{formatINR(product.pricePaise)}</Text>
        {product.compareAtPaise ? (
          <Text style={styles.compareAt}>{formatINR(product.compareAtPaise)}</Text>
        ) : null}
        <Text style={styles.stock}>
          {product.stock > 0 ? `${product.stock} in stock` : 'Sold out'}
        </Text>
      </View>
      {seller ? (
        <Text style={styles.seller}>
          Sold by @{seller.shopName} · ★ {seller.rating} · {seller.followers.toLocaleString('en-IN')} followers
        </Text>
      ) : null}
      <Text style={styles.description}>{product.description}</Text>
      <Pressable
        style={styles.addBtn}
        onPress={() => {
          add(product);
          router.push('/cart');
        }}
      >
        <Text style={styles.addBtnText}>Add to cart</Text>
      </Pressable>
      <Pressable
        style={styles.buyBtn}
        onPress={() => {
          add(product);
          router.push('/cart');
        }}
      >
        <Text style={styles.buyBtnText}>Buy now</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  stateWrap: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  muted: { color: colors.textMuted, padding: 16, textAlign: 'center' },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  retryText: { color: '#fff', fontWeight: '800' },
  hero: {
    height: 300,
    borderRadius: 16,
    marginBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEmoji: { fontSize: 110 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 10 },
  price: { color: colors.text, fontSize: 22, fontWeight: '800' },
  compareAt: { color: colors.textMuted, textDecorationLine: 'line-through' },
  stock: { color: colors.success, fontSize: 13 },
  seller: { color: colors.textMuted, marginBottom: 10 },
  description: { color: colors.text, lineHeight: 21, marginBottom: 24 },
  addBtn: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginBottom: 10 },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  buyBtn: { backgroundColor: colors.border, borderRadius: 12, paddingVertical: 16, alignItems: 'center' },
  buyBtnText: { color: colors.text, fontWeight: '700', fontSize: 16 },
});
