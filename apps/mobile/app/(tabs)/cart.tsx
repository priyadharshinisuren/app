import { colors } from '../../src/theme';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCart } from '../../src/store/cart';
import { formatINR } from '../../src/types';

const SHIPPING_PAISE = 4900; // ₹49 flat for the demo

export default function Cart() {
  const { lines, setQuantity, remove, clear, totalPaise } = useCart();
  const [placed, setPlaced] = useState(false);

  if (placed) {
    return (
      <View style={styles.center}>
        <Text style={styles.heading}>Order placed</Text>
        <Text style={styles.muted}>
          Demo checkout — no payment was taken. Wire Razorpay/Stripe + POST /orders
          for the real flow.
        </Text>
      </View>
    );
  }

  if (lines.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.heading}>Your cart is empty</Text>
        <Text style={styles.muted}>Add something from the feed, shop, or a live room.</Text>
      </View>
    );
  }

  const subtotal = totalPaise();
  const total = subtotal + SHIPPING_PAISE;

  return (
    <View style={styles.container}>
      <FlatList
        data={lines}
        keyExtractor={(l) => l.product.id}
        renderItem={({ item }) => (
          <View style={styles.line}>
            <View style={[styles.thumb, { backgroundColor: item.product.imageColor }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.lineTitle} numberOfLines={2}>{item.product.title}</Text>
              <Text style={styles.linePrice}>{formatINR(item.product.pricePaise)}</Text>
              <View style={styles.qtyRow}>
                <Pressable style={styles.qtyBtn} onPress={() => setQuantity(item.product.id, item.quantity - 1)}>
                  <Text style={styles.qtyBtnText}>−</Text>
                </Pressable>
                <Text style={styles.qty}>{item.quantity}</Text>
                <Pressable style={styles.qtyBtn} onPress={() => setQuantity(item.product.id, item.quantity + 1)}>
                  <Text style={styles.qtyBtnText}>+</Text>
                </Pressable>
                <Pressable onPress={() => remove(item.product.id)}>
                  <Text style={styles.remove}>Remove</Text>
                </Pressable>
              </View>
            </View>
            <Text style={styles.lineTotal}>
              {formatINR(item.product.pricePaise * item.quantity)}
            </Text>
          </View>
        )}
      />
      <View style={styles.summary}>
        <View style={styles.summaryRow}>
          <Text style={styles.muted}>Subtotal</Text>
          <Text style={styles.summaryValue}>{formatINR(subtotal)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.muted}>Shipping</Text>
          <Text style={styles.summaryValue}>{formatINR(SHIPPING_PAISE)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatINR(total)}</Text>
        </View>
        <Pressable
          style={styles.checkoutBtn}
          onPress={() => {
            clear();
            setPlaced(true);
          }}
        >
          <Text style={styles.checkoutBtnText}>Checkout · {formatINR(total)}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },
  center: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 24 },
  heading: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  muted: { color: colors.textMuted, textAlign: 'center' },
  line: { flexDirection: 'row', gap: 12, backgroundColor: colors.surfaceMuted, borderRadius: 12, padding: 12, marginBottom: 10 },
  thumb: { width: 64, height: 64, borderRadius: 8 },
  lineTitle: { color: colors.text, fontWeight: '600' },
  linePrice: { color: colors.primary, fontWeight: '700', marginVertical: 4 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qtyBtn: { backgroundColor: colors.border, borderRadius: 8, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  qtyBtnText: { color: colors.text, fontSize: 16, fontWeight: '700' },
  qty: { color: colors.text, fontWeight: '700' },
  remove: { color: colors.primary, fontSize: 13 },
  lineTotal: { color: colors.text, fontWeight: '800' },
  summary: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  summaryValue: { color: colors.text },
  totalLabel: { color: colors.text, fontWeight: '800', fontSize: 16 },
  totalValue: { color: colors.text, fontWeight: '800', fontSize: 16 },
  checkoutBtn: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginTop: 10 },
  checkoutBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
