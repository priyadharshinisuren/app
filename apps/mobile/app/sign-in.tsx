import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { LogoText } from '../src/components/Logo';
import { USE_MOCKS } from '../src/lib/api';
import { useAuth } from '../src/lib/auth';
import {
  DEMO_ACCOUNTS,
  RENDER_API_URL,
  accountTypeLabel,
  useSettings,
  type AccountType,
} from '../src/lib/settings';
import { colors, primaryGradient, radius } from '../src/theme';

// ShopOn sign-in (reference design). Real mode: email/password login +
// register against /auth/*, quick-switch performs a real demo login, and
// tokens persist in expo-secure-store (src/lib/auth.ts). Mock mode:
// quick-switch is a local demo identity change, no backend needed.
// The backend endpoint card is functional in both modes.
export default function SignIn() {
  const router = useRouter();
  const apiUrl = useSettings((s) => s.apiUrl);
  const currentUserId = useSettings((s) => s.currentUserId);
  const setApiUrl = useSettings((s) => s.setApiUrl);
  const resetApiUrl = useSettings((s) => s.resetApiUrl);
  const switchAccount = useSettings((s) => s.switchAccount);
  const setCurrentUser = useSettings((s) => s.setCurrentUser);
  const authUser = useAuth((s) => s.user);
  const login = useAuth((s) => s.login);
  const register = useAuth((s) => s.register);

  const [endpoint, setEndpoint] = useState(apiUrl);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  // Buyer / Seller login selector (sent as accountType; API 403s on
  // mismatch with "Switch to Buyer/Seller login").
  const [accountType, setAccountType] = useState<AccountType>('BUYER');
  const [shopName, setShopName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null); // 'form' | account id
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setEndpoint(apiUrl), [apiUrl]);

  const landForRole = (type: AccountType) =>
    router.push(type === 'SELLER' ? '/sell' : '/');

  const submitAuth = async () => {
    setError(null);
    setNotice(null);
    if (USE_MOCKS) {
      // Local demo identity with the selected role — no backend needed.
      const displayName =
        name.trim() || email.split('@')[0] || accountTypeLabel(accountType);
      await setCurrentUser(
        `demo-${accountType.toLowerCase()}`,
        displayName,
        accountType,
      );
      setNotice(
        `Demo mode: signed in as ${displayName} (${accountTypeLabel(accountType)}).`,
      );
      landForRole(accountType);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError('Enter your name.');
      return;
    }
    if (password.length < (mode === 'register' ? 8 : 1)) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy('form');
    try {
      const user =
        mode === 'register'
          ? await register(name, email, password, accountType, shopName)
          : await login(email, password, accountType);
      setPassword('');
      setNotice(
        `Signed in as ${user.name ?? user.email} (${accountTypeLabel(user.accountType)}).`,
      );
      landForRole(user.accountType);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sign-in failed. Is the API running and seeded?',
      );
    } finally {
      setBusy(null);
    }
  };

  const quickSwitch = async (account: (typeof DEMO_ACCOUNTS)[number]) => {
    setError(null);
    setNotice(null);
    setAccountType(account.accountType);
    if (USE_MOCKS) {
      await switchAccount(account);
      setNotice(
        `Switched to ${account.name} (@${account.handle}, ${accountTypeLabel(account.accountType)}).`,
      );
      landForRole(account.accountType);
      return;
    }
    setBusy(account.id);
    try {
      const user = await login(
        account.email,
        account.password,
        account.accountType,
      );
      setNotice(
        `Signed in as ${user.name ?? account.name} (${accountTypeLabel(user.accountType)}).`,
      );
      landForRole(user.accountType);
    } catch (err) {
      setError(
        `Demo login failed: ${err instanceof Error ? err.message : 'unknown error'}. ` +
          'Is the API running, seeded (prisma db seed), and the endpoint below correct?',
      );
    } finally {
      setBusy(null);
    }
  };

  const apply = async (url: string, label: string) => {
    await setApiUrl(url);
    setNotice(`Backend endpoint saved: ${url.trim().replace(/\/+$/, '')} (${label})`);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <View style={styles.headerRow}>
        <LogoText size={30} />
        <View style={{ flex: 1 }} />
        <Ionicons name="notifications-outline" size={24} color={colors.text} />
        <Pressable onPress={() => router.push('/cart')} accessibilityLabel="Cart">
          <Ionicons name="cart-outline" size={24} color={colors.text} />
        </Pressable>
        <Pressable style={styles.signInPill} onPress={() => router.push('/')}>
          <Text style={styles.signInPillText}>Sign In</Text>
        </Pressable>
      </View>

      <View style={styles.searchRow}>
        <Ionicons name="search" size={18} color={colors.textMuted} />
        <Text style={styles.searchText}>
          Search SHOPON products, live shows, sellers...
        </Text>
      </View>

      {/* Watch on ShopOn — Every Win Matters */}
      <Image
        source={require('../assets/shopon-banner.png')}
        style={styles.banner}
        resizeMode="cover"
        accessibilityLabel="Watch on ShopOn — Every Win Matters"
      />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {mode === 'login' ? 'Sign In to SHOPON' : 'Create your SHOPON account'}
        </Text>
        {/* Buyer / Seller login selector */}
        <View style={styles.segmented}>
          {(['BUYER', 'SELLER'] as AccountType[]).map((type) => {
            const active = accountType === type;
            return (
              <Pressable
                key={type}
                style={[styles.segment, active && styles.segmentActive]}
                onPress={() => {
                  setAccountType(type);
                  setError(null);
                }}
                accessibilityLabel={`${accountTypeLabel(type)} login`}
              >
                <Ionicons
                  name={type === 'SELLER' ? 'storefront-outline' : 'bag-handle-outline'}
                  size={17}
                  color={active ? '#fff' : colors.textMuted}
                />
                <Text
                  style={[styles.segmentText, active && styles.segmentTextActive]}
                >
                  {accountTypeLabel(type)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.roleHint}>
          {accountType === 'SELLER'
            ? 'Sell live, run auctions, and track your dashboard. Every Win Matters.'
            : 'Watch live shows, bid, and shop. Every Win Matters.'}
        </Text>
        {authUser && !USE_MOCKS ? (
          <Text style={styles.note}>
            Signed in as {authUser.name ?? authUser.email}
            {authUser.email ? ` (${authUser.email})` : ''}.
          </Text>
        ) : null}
        {mode === 'register' ? (
          <TextInput
            style={styles.input}
            placeholder="Your name"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="words"
            value={name}
            onChangeText={setName}
          />
        ) : null}
        {mode === 'register' && accountType === 'SELLER' ? (
          <TextInput
            style={styles.input}
            placeholder="Shop name (e.g. kicks.kart)"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            value={shopName}
            onChangeText={setShopName}
          />
        ) : null}
        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder={mode === 'register' ? 'Password (8+ characters)' : 'Password'}
          placeholderTextColor={colors.textFaint}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submitAuth}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable onPress={submitAuth} disabled={busy !== null}>
          <LinearGradient
            colors={primaryGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.gradientBtn, busy !== null && styles.btnDisabled]}
          >
            {busy === 'form' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.gradientBtnText}>
                {mode === 'login'
                  ? `Sign In as ${accountTypeLabel(accountType)}`
                  : `Register as ${accountTypeLabel(accountType)}`}
              </Text>
            )}
          </LinearGradient>
        </Pressable>
        <Pressable
          onPress={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          <Text style={styles.toggleText}>
            {mode === 'login'
              ? 'New to ShopOn? Create an account'
              : 'Already have an account? Sign in'}
          </Text>
        </Pressable>
        {USE_MOCKS ? (
          <Text style={styles.note}>
            Demo mode: Buyer/Seller sign-in and quick-switch work locally,
            no backend needed. Set EXPO_PUBLIC_USE_MOCKS=false for real
            email/password sign-in.
          </Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>↻ Quick Switch Demo Accounts</Text>
        {DEMO_ACCOUNTS.map((account) => {
          const active = USE_MOCKS
            ? currentUserId === account.id
            : authUser?.email === account.email;
          return (
            <Pressable
              key={account.id}
              style={[styles.accountRow, active && styles.accountRowActive]}
              disabled={busy !== null}
              onPress={() => quickSwitch(account)}
            >
              <View style={styles.accountAvatar}>
                <Text style={styles.accountAvatarText}>{account.name[0]}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.accountNameRow}>
                  <Text style={styles.accountName}>{account.name}</Text>
                  <View
                    style={[
                      styles.roleBadge,
                      account.accountType === 'SELLER' &&
                        styles.roleBadgeSeller,
                    ]}
                  >
                    <Text
                      style={[
                        styles.roleBadgeText,
                        account.accountType === 'SELLER' &&
                          styles.roleBadgeTextSeller,
                      ]}
                    >
                      {accountTypeLabel(account.accountType)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.accountMeta}>
                  @{account.handle}
                  {USE_MOCKS ? '' : ` · ${account.email}`}
                </Text>
              </View>
              {busy === account.id ? (
                <ActivityIndicator color={colors.primary} />
              ) : active ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
              ) : null}
            </Pressable>
          );
        })}
        <Text style={styles.note}>
          {USE_MOCKS
            ? 'Demo accounts switch instantly on this device.'
            : 'Quick switch signs in with the seeded demo credentials (password shopon123).'}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>🗄 Backend API Endpoint (Mobile / LAN)</Text>
        <View style={styles.endpointRow}>
          <TextInput
            style={styles.endpointInput}
            placeholder="http://192.168.1.7:4000 or Render URL"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={endpoint}
            onChangeText={setEndpoint}
          />
          <Pressable style={styles.applyBtn} onPress={() => apply(endpoint, 'custom')}>
            <Text style={styles.applyBtnText}>Apply</Text>
          </Pressable>
        </View>
        <View style={styles.endpointActions}>
          <Pressable
            style={styles.chipBtn}
            onPress={() => apply(RENDER_API_URL, 'Render — replace placeholder URL in src/lib/settings.ts')}
          >
            <Text style={styles.chipBtnText}>Use Render Cloud</Text>
          </Pressable>
          <Pressable
            style={styles.chipBtn}
            onPress={async () => {
              await resetApiUrl();
              setNotice('Backend endpoint reset to the env default.');
            }}
          >
            <Text style={styles.chipBtnText}>Reset Default</Text>
          </Pressable>
        </View>
        <Text style={styles.note}>
          Saved on this device and used by REST + Socket.IO. Current: {apiUrl}
        </Text>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  signInPill: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  signInPillText: { color: '#fff', fontWeight: '800' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 13,
    marginBottom: 16,
  },
  searchText: { color: colors.textFaint },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 18,
    marginBottom: 16,
    backgroundColor: colors.surface,
  },
  cardTitle: { color: colors.text, fontSize: 19, fontWeight: '800', marginBottom: 14 },
  banner: {
    width: '100%',
    aspectRatio: 1673 / 626,
    borderRadius: radius.lg,
    marginBottom: 16,
    backgroundColor: colors.primarySoft,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    padding: 4,
    marginBottom: 10,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingVertical: 10,
  },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { color: colors.textMuted, fontWeight: '800', fontSize: 15 },
  segmentTextActive: { color: '#fff' },
  roleHint: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 14,
  },
  accountNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roleBadge: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  roleBadgeSeller: { backgroundColor: colors.primary },
  roleBadgeText: { color: colors.textMuted, fontSize: 11, fontWeight: '800' },
  roleBadgeTextSeller: { color: '#fff' },
  gradientBtn: {
    borderRadius: radius.pill,
    paddingVertical: 15,
    alignItems: 'center',
  },
  gradientBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  note: { color: colors.textMuted, fontSize: 12, marginTop: 12, lineHeight: 17 },
  notice: { color: colors.success, fontSize: 13, marginTop: 10, fontWeight: '600' },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  accountRowActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  accountAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountAvatarText: { color: '#fff', fontWeight: '800' },
  accountName: { color: colors.text, fontWeight: '700' },
  accountMeta: { color: colors.textMuted, fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
    marginBottom: 12,
    fontSize: 15,
  },
  error: { color: colors.primary, fontSize: 13, fontWeight: '600', marginBottom: 12 },
  btnDisabled: { opacity: 0.6 },
  toggleText: {
    color: colors.primary,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 14,
  },
  outlineBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  outlineBtnText: { color: colors.text, fontWeight: '700' },
  endpointRow: { flexDirection: 'row', gap: 10 },
  endpointInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: colors.text,
    backgroundColor: colors.surfaceMuted,
  },
  applyBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: { color: '#fff', fontWeight: '800' },
  endpointActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  chipBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipBtnText: { color: colors.text, fontWeight: '600', fontSize: 13 },
});
