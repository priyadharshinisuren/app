import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useAuth } from '../src/lib/auth';
import { useSettings } from '../src/lib/settings';
import { colors } from '../src/theme';

export default function RootLayout() {
  // Load persisted API endpoint/demo account, then restore the JWT
  // session from secure storage (real mode; mock mode is a no-op).
  const loadSettings = useSettings((s) => s.load);
  const restoreAuth = useAuth((s) => s.restore);
  useEffect(() => {
    loadSettings().then(() => restoreAuth());
  }, [loadSettings, restoreAuth]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ title: 'Sign In' }} />
        <Stack.Screen name="live/[id]" options={{ title: 'Live room' }} />
        <Stack.Screen name="product/[id]" options={{ title: 'Product' }} />
      </Stack>
    </>
  );
}
