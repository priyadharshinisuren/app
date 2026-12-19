import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import {
  USE_MOCKS,
  getApiUrl,
  useSettings,
  type AccountType,
} from './settings';

export type { AccountType };

// JWT session (real mode). Access token (15m) + rotating refresh token
// (30d) from the API's /auth endpoints, persisted in expo-secure-store
// (Keychain/Keystore). api.ts attaches the access token and refreshes
// once on 401; socket.ts sends it in the handshake; the LiveKit token
// fetch goes through api.ts so it carries the Authorization header too.
//
// Mock mode never touches the network: quick-switch demo accounts are a
// local identity change (settings.ts), exactly as before.

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
  accountType: AccountType;
  isSeller: boolean;
  shopName: string | null;
}

interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

const KEYS = {
  accessToken: 'shopon.accessToken',
  refreshToken: 'shopon.refreshToken',
} as const;

// SecureStore is unavailable on web — fall back to AsyncStorage there so
// `expo start --web` still runs (tokens are then only as safe as the
// browser profile; native builds use the keychain).
const isWeb = Platform.OS === 'web';
const tokenStorage = {
  async get(key: string): Promise<string | null> {
    if (isWeb) return AsyncStorage.getItem(key).catch(() => null);
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return AsyncStorage.getItem(key).catch(() => null);
    }
  },
  async set(key: string, value: string): Promise<void> {
    if (isWeb) {
      await AsyncStorage.setItem(key, value).catch(() => undefined);
      return;
    }
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      await AsyncStorage.setItem(key, value).catch(() => undefined);
    }
  },
  async remove(key: string): Promise<void> {
    if (isWeb) {
      await AsyncStorage.removeItem(key).catch(() => undefined);
      return;
    }
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      await AsyncStorage.removeItem(key).catch(() => undefined);
    }
  },
};

async function authFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiUrl()}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = '';
    try {
      const data = (await res.json()) as { message?: string | string[] };
      detail = Array.isArray(data.message)
        ? data.message.join(', ')
        : (data.message ?? '');
    } catch {
      // non-JSON error body
    }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  /** Session restore finished (or mock mode: nothing to restore). */
  hydrated: boolean;
  restore: () => Promise<void>;
  login: (
    email: string,
    password: string,
    accountType?: AccountType,
  ) => Promise<AuthUser>;
  register: (
    name: string,
    email: string,
    password: string,
    accountType?: AccountType,
    shopName?: string,
  ) => Promise<AuthUser>;
  /** Upgrade Buyer -> Seller (POST /auth/become-seller); fresh tokens. */
  becomeSeller: (shopName?: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

let refreshInFlight: Promise<string | null> | null = null;

async function setSession(data: AuthResponse): Promise<AuthUser> {
  useAuth.setState({
    user: data.user,
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    hydrated: true,
  });
  await Promise.all([
    tokenStorage.set(KEYS.accessToken, data.accessToken),
    tokenStorage.set(KEYS.refreshToken, data.refreshToken),
    // Keep the id/name mirror (live room "you" checks, account screen)
    // in sync with the real signed-in user.
    useSettings
      .getState()
      .setCurrentUser(
        data.user.id,
        data.user.name ?? data.user.email ?? 'you',
        data.user.accountType,
      ),
  ]);
  return data.user;
}

async function clearSession(): Promise<void> {
  useAuth.setState({
    user: null,
    accessToken: null,
    refreshToken: null,
    hydrated: true,
  });
  await Promise.all([
    tokenStorage.remove(KEYS.accessToken),
    tokenStorage.remove(KEYS.refreshToken),
  ]);
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  hydrated: false,

  restore: async () => {
    if (USE_MOCKS) {
      set({ hydrated: true });
      return;
    }
    try {
      const [accessToken, refreshToken] = await Promise.all([
        tokenStorage.get(KEYS.accessToken),
        tokenStorage.get(KEYS.refreshToken),
      ]);
      if (!refreshToken) {
        set({ hydrated: true });
        return;
      }
      set({ accessToken, refreshToken });
      // Validate the access token; refresh (rotating) if it expired.
      try {
        const user = await authFetch<AuthUser>('/auth/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        set({ user, hydrated: true });
        await useSettings
          .getState()
          .setCurrentUser(
            user.id,
            user.name ?? user.email ?? 'you',
            user.accountType,
          );
      } catch {
        const fresh = await refreshAccessToken();
        if (!fresh) set({ hydrated: true });
      }
    } catch {
      set({ hydrated: true });
    }
  },

  login: async (email, password, accountType) => {
    const data = await authFetch<AuthResponse>('/auth/login', {
      method: 'POST',
      // accountType = Buyer/Seller selector; the API 403s on mismatch
      // ("This is a Buyer account. Switch to Buyer login.").
      body: JSON.stringify({ email: email.trim(), password, accountType }),
    });
    return setSession(data);
  },

  register: async (name, email, password, accountType, shopName) => {
    const data = await authFetch<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        email: email.trim(),
        password,
        accountType,
        ...(shopName?.trim() ? { shopName: shopName.trim() } : {}),
      }),
    });
    return setSession(data);
  },

  becomeSeller: async (shopName) => {
    const token = await getValidAccessToken();
    const data = await authFetch<AuthResponse>('/auth/become-seller', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(
        shopName?.trim() ? { shopName: shopName.trim() } : {},
      ),
    });
    // Fresh tokens carry the SELLER claim; setSession mirrors the role.
    return setSession(data);
  },

  logout: async () => {
    const { refreshToken } = get();
    if (!USE_MOCKS && refreshToken) {
      // Best effort server-side revocation; local clear happens regardless.
      await authFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }
    await clearSession();
    await useSettings.getState().signOut();
  },
}));

/** Non-hook accessor for api.ts / socket.ts. */
export const getAccessToken = () => useAuth.getState().accessToken;

/**
 * Access token that won't expire in the next 30s, refreshing first if
 * needed. Used for the socket handshake, where a 401-retry isn't possible
 * (an expired token would silently downgrade the socket to viewer-only).
 */
export async function getValidAccessToken(): Promise<string | null> {
  const token = getAccessToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(
      // JWT payload is base64url; atob exists in Hermes/modern RN.
      atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')),
    ) as { exp?: number };
    if (payload.exp && payload.exp * 1000 > Date.now() + 30_000) return token;
  } catch {
    return token; // undecodable: let the server judge it
  }
  return (await refreshAccessToken()) ?? token;
}

/**
 * Exchange the refresh token for a fresh pair (server rotates: the old
 * refresh token is revoked). Single-flight so parallel 401s share one
 * refresh. Returns the new access token, or null if signed out/expired.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const { refreshToken } = useAuth.getState();
    if (!refreshToken) return null;
    try {
      const data = await authFetch<AuthResponse>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
      await setSession(data);
      return data.accessToken;
    } catch {
      await clearSession();
      await useSettings.getState().signOut();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}
