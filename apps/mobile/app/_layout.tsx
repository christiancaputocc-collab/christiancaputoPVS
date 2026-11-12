import { Stack, router, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/lib/auth';
import { color } from '../src/theme';

const PUBLIC = new Set(['sign-in', 'forgot-password']);

/**
 * Routing rules (G1): signed out → Sign in; a temporary password → S1b and nothing else (the server
 * also refuses that account's data until it changes it); an Owner with 2+ clinics → Choose a clinic
 * after every sign-in; then Scan or type (PVS-028d).
 */
function Gate() {
  const { ready, session, me, clinic } = useAuth();
  const segments = useSegments();
  const first = segments[0] ?? '';
  useEffect(() => {
    if (!ready) return;
    if (!session || !me) {
      if (!PUBLIC.has(first)) router.replace('/sign-in');
      return;
    }
    if (me.must_change_password) {
      if (first !== 'change-password') router.replace('/change-password');
      return;
    }
    if (!clinic) {
      if (first !== 'choose-clinic') router.replace('/choose-clinic');
      return;
    }
    if (PUBLIC.has(first) || first === 'change-password' || first === '') {
      router.replace('/scan-or-type');
    }
  }, [ready, session, me, clinic, first]);
  if (!ready)
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: color['surface-page'],
        }}
      >
        <ActivityIndicator color={color.primary} />
      </View>
    );
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color['surface-page'] },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
