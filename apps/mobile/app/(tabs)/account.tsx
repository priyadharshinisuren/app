import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, USE_MOCKS } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth';
import { accountTypeLabel, useSettings } from '../../src/lib/settings';
import { useCart } from '../../src/store/cart';
import { colors, radius } from '../../src/theme';
import { formatINR } from '../../src/types';

// ShopOn Account: profile summary + Help & Legal (reference design).
// Real mode shows the signed-in JWT user; sign out revokes the refresh
// token server-side and clears secure storage. Orders/Notifications
// rows read GET /orders + GET /notifications (mock shapes in demo mode).
// TODO: saved items, following list, Help & Legal pages.
const HELP_ROWS: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Contact Us', icon: 'chatbubble-outline' },
  { label: 'User Reports', icon: 'warning-outline' },
  { label: 'Sales Tax Exemption', icon: 'pricetag-outline' },
  { label: 'Privacy Policy', icon: 'document-text-outline' },
  { label: 'Terms & Conditions', icon: 'document-outline' },
  { label: "FAQ's", icon: 'help-circle-outline' },
];

export default function Account() {
  const router = useRouter();
  const count = useCart((s) => s.count());
  const total = useCart((s) => s.totalPaise());
  const currentUserName = useSettings((s) => s.currentUserName);
  const settingsType = useSettings((s) => s.currentAccountType);
  const authUser = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const displayName = authUser?.name ?? currentUserName;
  const accountType = USE_MOCKS
    ? settingsType
    : (authUser?.accountType ?? settingsType);
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (USE_MOCKS || authUser) {
        api
          .getOrders()
          .then((orders) => {
            if (!cancelled) setOrderCount(orders.length);
          })
          .catch(() => {});
        api
          .getNotifications()
          .then((page) => {
            if (!cancelled) setUnreadCount(page.unreadCount);
          })
          .catch(() => {});
      }
      return () => {
        cancelled = true;
      };
    }, [authUser]),
  );

  const displaySub = USE_MOCKS
    ? `${accountTypeLabel(accountType)} on ShopOn (demo)`
    : authUser
      ? `${authUser.email ?? ''}${authUser.shopName ? ` · ${authUser.shopName}` : ''}`
      : 'Not signed in — tap Switch account';

  const rows: { label: string; value: string; onPress?: () => void }[] = [
    {
      label: 'Cart',
      value: count ? `${count} item(s) · ${formatINR(total)}` : 'Empty',
      onPress: () => router.push('/cart'),
    },
    {
      label: 'Orders',
      value:
        orderCount === null
          ? 'Purchases & wins'
          : orderCount === 0
            ? 'No orders yet'
            : `${orderCount} order(s)`,
      onPress: () => router.push('/orders'),
    },
    {
      label: 'Notifications',
      value: unreadCount > 0 ? `${unreadCount} unread` : 'All caught up',
      onPress: () => router.push('/notifications'),
    },
    { label: 'Saved items', value: '—' },
    { label: 'Following', value: '4 sellers' },
    {
      label: accountType === 'SELLER' ? 'Seller dashboard' : 'Become a seller',
      value: accountType === 'SELLER' ? 'Revenue, orders, go live' : 'Start selling live',
      onPress: () => router.push('/sell'),
    },
    { label: 'Switch account', value: displayName, onPress: () => router.push('/sign-in') },
  ];

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{displayName[0]?.toUpperCase() ?? 'S'}</Text>
      </View>
      <Text style={styles.name}>{displayName}</Text>
      <View
        style={[
          styles.roleBadge,
          accountType === 'SELLER' && styles.roleBadgeSeller,
        ]}
      >
        <Text
          style={[
            styles.roleBadgeText,
            accountType === 'SELLER' && styles.roleBadgeTextSeller,
          ]}
        >
          {accountTypeLabel(accountType)}
        </Text>
      </View>
      <Text style={styles.handle}>{displaySub}</Text>
      <Text style={styles.tagline}>Every Win Matters</Text>

      <View style={styles.card}>
        {rows.map((row, i) => (
          <Pressable
            key={row.label}
            style={[styles.row, i > 0 && styles.rowBorder]}
            onPress={row.onPress}
          >
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Help & Legal</Text>
      <View style={styles.card}>
        {HELP_ROWS.map((row, i) => (
          <Pressable key={row.label} style={[styles.row, i > 0 && styles.rowBorder]}>
            <View style={styles.helpIcon}>
              <Ionicons name={row.icon} size={18} color={colors.text} />
            </View>
            <Text style={[styles.rowLabel, { flex: 1 }]}>{row.label}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
        ))}
      </View>

      <Pressable
        style={styles.signOutBtn}
        onPress={async () => {
          await logout(); // revokes refresh token + clears secure storage
          router.push('/sign-in');
        }}
      >
        <Ionicons name="log-out-outline" size={18} color={colors.primary} />
        <Text style={styles.signOutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 12,
  },
  avatarText: { color: '#fff', fontSize: 28, fontWeight: '800' },
  name: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: 10 },
  handle: { color: colors.textMuted, textAlign: 'center', marginTop: 8 },
  tagline: {
    color: colors.primary,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 24,
    marginTop: 4,
  },
  roleBadge: {
    alignSelf: 'center',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 8,
  },
  roleBadgeSeller: { backgroundColor: colors.primary },
  roleBadgeText: { color: colors.textMuted, fontWeight: '800', fontSize: 12 },
  roleBadgeTextSeller: { color: '#fff' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowLabel: { color: colors.text, fontWeight: '600', fontSize: 15 },
  rowValue: { color: colors.textMuted, flex: 1, textAlign: 'right' },
  sectionTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 12 },
  helpIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutBtn: {
    backgroundColor: colors.black,
    borderRadius: radius.pill,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
