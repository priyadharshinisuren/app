import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

// Persisted app settings, editable from the Sign-in screen:
// - backend API endpoint (LAN IP / Render URL), read by api.ts + socket.ts
// - current user id/name mirror (demo quick-switch in mock mode; the
//   signed-in JWT user in real mode — see src/lib/auth.ts)
// Defaults come from EXPO_PUBLIC_* env vars; saved values win.

/** "true" (default): standalone demo, no backend. "false": real API. */
export const USE_MOCKS =
  (process.env.EXPO_PUBLIC_USE_MOCKS ?? 'true') !== 'false';

export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

// TODO: replace with your real Render service URL once the API is deployed.
export const RENDER_API_URL = 'https://shopon-api.onrender.com';

/** Buyer vs Seller login — mirrors the API AccountType enum. */
export type AccountType = 'BUYER' | 'SELLER';

export const accountTypeLabel = (t: AccountType) =>
  t === 'SELLER' ? 'Seller' : 'Buyer';

export interface DemoAccount {
  /** Local id used in mock mode only. */
  id: string;
  name: string;
  handle: string;
  accountType: AccountType;
  /** Seeded login (prisma/seed.ts) used for real sign-in in real mode. */
  email: string;
  password: string;
}

// Mirrors prisma/seed.ts (Demo Seller + Priya + Arjun, password shopon123).
// Mock mode: quick-switch is a local identity change. Real mode:
// quick-switch performs a real POST /auth/login with these credentials
// (the API must be running and seeded).
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: 'demo-seller', name: 'Demo Seller', handle: 'kicks.kart',
    accountType: 'SELLER', email: 'seller@example.com', password: 'shopon123',
  },
  {
    id: 'demo-buyer-1', name: 'Priya', handle: 'priya.shops',
    accountType: 'BUYER', email: 'buyer1@example.com', password: 'shopon123',
  },
  {
    id: 'demo-buyer-2', name: 'Arjun', handle: 'arjun_22',
    accountType: 'BUYER', email: 'buyer2@example.com', password: 'shopon123',
  },
];

const KEYS = {
  apiUrl: 'shopon.apiUrl',
  userId: 'shopon.userId',
  userName: 'shopon.userName',
  accountType: 'shopon.accountType',
} as const;

interface SettingsState {
  apiUrl: string;
  currentUserId: string;
  currentUserName: string;
  /** Buyer/Seller role of the current (demo or signed-in) account. */
  currentAccountType: AccountType;
  hydrated: boolean;
  load: () => Promise<void>;
  setApiUrl: (url: string) => Promise<void>;
  resetApiUrl: () => Promise<void>;
  switchAccount: (account: DemoAccount) => Promise<void>;
  /** Mirror the signed-in JWT user (auth.ts) into id/name/role settings. */
  setCurrentUser: (
    id: string,
    name: string,
    accountType?: AccountType,
  ) => Promise<void>;
  /** Mock-mode Buyer -> Seller upgrade (real mode: POST /auth/become-seller). */
  becomeSellerLocal: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const useSettings = create<SettingsState>((set) => ({
  apiUrl: DEFAULT_API_URL,
  currentUserId: 'demo-user',
  currentUserName: 'you',
  currentAccountType: 'BUYER',
  hydrated: false,

  load: async () => {
    try {
      const entries = await AsyncStorage.multiGet([
        KEYS.apiUrl,
        KEYS.userId,
        KEYS.userName,
        KEYS.accountType,
      ]);
      const saved = Object.fromEntries(entries);
      set({
        apiUrl: saved[KEYS.apiUrl] || DEFAULT_API_URL,
        currentUserId:
          saved[KEYS.userId] || 'demo-user',
        currentUserName:
          saved[KEYS.userName] || 'you',
        currentAccountType:
          saved[KEYS.accountType] === 'SELLER' ? 'SELLER' : 'BUYER',
        hydrated: true,
      });
    } catch {
      set({ hydrated: true }); // storage unavailable: env defaults still work
    }
  },

  setApiUrl: async (url) => {
    const clean = url.trim().replace(/\/+$/, '');
    if (!clean) return;
    set({ apiUrl: clean });
    await AsyncStorage.setItem(KEYS.apiUrl, clean).catch(() => undefined);
  },

  resetApiUrl: async () => {
    set({ apiUrl: DEFAULT_API_URL });
    await AsyncStorage.removeItem(KEYS.apiUrl).catch(() => undefined);
  },

  switchAccount: async (account) => {
    set({
      currentUserId: account.id,
      currentUserName: account.name,
      currentAccountType: account.accountType,
    });
    await AsyncStorage.multiSet([
      [KEYS.userId, account.id],
      [KEYS.userName, account.name],
      [KEYS.accountType, account.accountType],
    ]).catch(() => undefined);
  },

  setCurrentUser: async (id, name, accountType) => {
    set({
      currentUserId: id,
      currentUserName: name,
      ...(accountType ? { currentAccountType: accountType } : {}),
    });
    await AsyncStorage.multiSet([
      [KEYS.userId, id],
      [KEYS.userName, name],
      ...(accountType
        ? [[KEYS.accountType, accountType] as [string, string]]
        : []),
    ]).catch(() => undefined);
  },

  becomeSellerLocal: async () => {
    set({ currentAccountType: 'SELLER' });
    await AsyncStorage.setItem(KEYS.accountType, 'SELLER').catch(
      () => undefined,
    );
  },

  signOut: async () => {
    // Token clearing/revocation lives in auth.ts; this resets the mirror.
    set({
      currentUserId: 'demo-user',
      currentUserName: 'you',
      currentAccountType: 'BUYER',
    });
    await AsyncStorage.multiRemove([
      KEYS.userId,
      KEYS.userName,
      KEYS.accountType,
    ]).catch(() => undefined);
  },
}));

/** Non-hook accessors for api.ts / socket.ts. */
export const getApiUrl = () => useSettings.getState().apiUrl;
export const getCurrentUserId = () => useSettings.getState().currentUserId;
export const getCurrentUserName = () => useSettings.getState().currentUserName;
export const getCurrentAccountType = () =>
  useSettings.getState().currentAccountType;
