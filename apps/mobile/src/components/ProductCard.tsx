import { colors, radius } from '../theme';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatINR, type Product } from '../types';

export function ProductCard({
  product,
  onPress,
  onAdd,
}: {
  product: Product;
  onPress: () => void;
  onAdd: () => void;
}) {
  return (
    <Pressable style={styles.card} onPress={onPress}>
      {/* TODO: replace color block with real product image */}
      <View style={[styles.thumb, { backgroundColor: product.imageColor }]}>
        <Text style={styles.thumbEmoji}>{product.emoji ?? '🛍️'}</Text>
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {product.title}
      </Text>
      {product.seller ? (
        <Text style={styles.seller} numberOfLines={1}>
          @{product.seller.shopName} · {product.category}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Text style={styles.price}>{formatINR(product.pricePaise)}</Text>
        {product.compareAtPaise ? (
          <Text style={styles.compareAt}>{formatINR(product.compareAtPaise)}</Text>
        ) : null}
      </View>
      <Pressable style={styles.addBtn} onPress={onAdd}>
        <Text style={styles.addBtnText}>Add to cart</Text>
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 10, margin: 6 },
  thumb: { height: 110, borderRadius: 8, marginBottom: 8, alignItems: 'center', justifyContent: 'center' },
  thumbEmoji: { fontSize: 44 },
  title: { color: colors.text, fontSize: 14, minHeight: 36 },
  seller: { color: colors.textMuted, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 4 },
  price: { color: colors.text, fontWeight: '700' },
  compareAt: { color: colors.textFaint, textDecorationLine: 'line-through', fontSize: 12 },
  addBtn: { backgroundColor: colors.primary, borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  addBtnText: { color: '#fff', fontWeight: '600' },
});
