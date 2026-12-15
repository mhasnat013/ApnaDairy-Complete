// ApnaDairy — root layout (farmer app).
// Imports the global Tailwind stylesheet and hosts the navigation Stack.
// Loads the Bricolage Grotesque brand typeface before first paint; if font
// loading fails the app still starts with the system font (no blank screen).
// Registers the global 401 handler: any farmer API call rejecting the token
// clears the session and sends the user back to login.
// Web-only shims (dark-mode flag, etc.) must run before the global stylesheet
// is evaluated, otherwise NativeWind's web init throws an uncaught error.
// Gesture handler must be imported before anything else (expo-router peer);
// GestureHandlerRootView + SafeAreaProvider wrap the tree below. Missing
// these (plus expo-splash-screen, expo-location major mismatch) crashed
// the Android app instantly on launch — fixed 2026-12-14.
import 'react-native-gesture-handler';
import 'react-native-url-polyfill/auto';
import React, { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, useRouter, SplashScreen } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  BricolageGrotesque_200ExtraLight,
  BricolageGrotesque_300Light,
  BricolageGrotesque_400Regular,
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import { Ionicons } from '@expo/vector-icons';
import { setOnUnauthorized, clearSession, getSupabaseClient } from '@shared/api/client';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { ThemeProvider, useTheme } from '@shared/theme/ThemeContext';
import { colors } from '@shared/theme/colors';
import { LanguageProvider } from '@shared/i18n/LanguageContext';
import { FloatingChatButton } from '@shared/components/FloatingChatButton';
import { BootSplash } from '@shared/components/BootSplash';
import { PopupHost } from '@shared/components/common/Popup';
import { getWebSupabaseClient } from '@shared/services/authService';
import { exchangeCodeOnce } from '@shared/api/pkceExchange';
import { usePushNotifications } from '@shared/services/pushNotifications';

// Keep the splash screen up until fonts are ready (or have failed).
SplashScreen.preventAutoHideAsync().catch(() => {});

// Complete any pending Google auth session when the app cold-starts
// from the apnadairy://auth/callback deep link (required on Android).
WebBrowser.maybeCompleteAuthSession();

/** Status bar follows the active theme (must sit inside ThemeProvider). */
function ThemedStatusBar() {
  const { dark } = useTheme();
  // expo-status-bar v57 has no backgroundColor prop; ThemedShell paints
  // the theme background behind it.
  return <StatusBar style={dark ? 'light' : 'dark'} />;
}

/** App shell on the theme background (inside ThemeProvider). */
function ThemedShell({ children }: { children: React.ReactNode }) {
  const { colors: c } = useTheme();
  return <View style={{ flex: 1, backgroundColor: c.background }}>{children}</View>;
}

/** Registers the invalid-token handler once the router is ready. */
function UnauthorizedWatcher() {
  const router = useRouter();
  useEffect(() => {
    const handle = () => {
      // Fire-and-forget: clear the bad session, then bounce to login.
      void clearSession().finally(() => {
        router.replace('/(auth)/login');
      });
    };
    setOnUnauthorized(handle);
    return () => {
      setOnUnauthorized(null);
    };
  }, [router]);
  return null;
}

/** Phone push: register the Expo token once logged in + handle taps. */
function PushNotificationsWatcher() {
  const router = useRouter();
  usePushNotifications(router);
  return null;
}

/** Exchange a Supabase password-recovery deep link for a session, then open
 *  the reset screen. The reset email points back at the app (scheme
 *  "apnadairy"); the code/tokens in the URL become a recovery session. */
function RecoveryLinkHandler() {
  const router = useRouter();
  useEffect(() => {
    const handleUrl = async (url: string | null) => {
      if (!url || !url.includes('type=recovery')) return;
      try {
        // Recovery links come from BOTH projects (customer = mobile,
        // farmer = web) — try each client; only the issuing project
        // can exchange its own code/tokens. The old mobile-only
        // handler silently dropped every farmer reset link.
        const clients = [];
        try { clients.push(getSupabaseClient()); } catch { /* not configured */ }
        try { clients.push(getWebSupabaseClient()); } catch { /* not configured */ }
        const params = Linking.parse(url).queryParams ?? {};
        const fragment = url.split('#')[1] ?? '';
        const fragParams = Object.fromEntries(new URLSearchParams(fragment));
        for (const sb of clients) {
          if (typeof params.code === 'string' && params.code) {
            // PKCE flow: exchange once, with the flow id so this link's
            // own verifier slot is used (not the latest flow's).
            try {
              await exchangeCodeOnce(
                sb,
                params.code,
                typeof params.sb_flow_id === 'string' ? params.sb_flow_id : null,
              );
              router.push('/(auth)/reset-password');
              return;
            } catch {
              continue;
            }
          }
          // Implicit flow: tokens arrive in the URL fragment.
          const access_token = fragParams.access_token;
          const refresh_token = fragParams.refresh_token;
          if (access_token && refresh_token) {
            const { error } = await sb.auth.setSession({ access_token, refresh_token });
            if (!error) { router.push('/(auth)/reset-password'); return; }
          }
        }
      } catch {
        // Malformed link — ignore; the reset screen explains expiry itself.
      }
    };
    Linking.getInitialURL()
      .then((u) => handleUrl(u))
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => {
      void handleUrl(e.url);
    });
    return () => {
      sub.remove();
    };
  }, [router]);
  return null;
}

/** Startup/render errors show on screen instead of a silent close. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.splashGreen }} contentContainerStyle={{ padding: 24, paddingTop: 64 }}>
      <Text style={{ color: colors.white, fontSize: 20, fontWeight: '700', marginBottom: 12 }}>ApnaDairy hit a problem</Text>
      <Text style={{ color: colors.cream, fontSize: 14, marginBottom: 24 }}>{String(error?.message ?? error)}</Text>
      <Text onPress={() => { void retry(); }} style={{ color: colors.amber, fontSize: 16, fontWeight: '700' }}>Tap to retry</Text>
    </ScrollView>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    BricolageGrotesque_200ExtraLight,
    BricolageGrotesque_300Light,
    BricolageGrotesque_400Regular,
    BricolageGrotesque_500Medium,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
  });

  useEffect(() => {
    if (fontError) {
      // Non-fatal: log and continue with the system font.
      console.warn('[fonts] Bricolage Grotesque failed to load, using system font:', fontError);
    }
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  // Hold the splash screen while fonts load — never render text in the
  // wrong typeface, and never leave a blank screen on font failure.
  // BOOT SPLASH 2026-12-05 (mobile-issues fix): the old `return null`
  // here left a blank WHITE page while fonts loaded, so on a slow first
  // visit the 1-second boot splash was never seen — white, then
  // /welcome. Show the boot splash itself while fonts load (it has no
  // text, so no wrong typeface); the app's own 1-second boot in
  // app/index.tsx follows once fonts are ready.
  const fontsReady = fontsLoaded || fontError;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
    <ThemeProvider>
      <LanguageProvider>
        {!fontsReady ? (
          <BootSplash />
        ) : (
          <>
            <ThemedStatusBar />
            <UnauthorizedWatcher />
            <PushNotificationsWatcher />
            <RecoveryLinkHandler />
            {/* Flat farmer-only routes. Headers stay hidden; screens render their own UI.
            The four tabbed sections (home, milk, managers, profile)
            live inside the "(tabs)" group. The floating AI-chat button renders
            once here, next to the Stack, so it floats above every app screen
            (it hides itself on pre-app screens and on any chat screen). */}
            <ThemedShell>
              <Stack
                screenOptions={{
                  headerShown: false,
                  animation: 'none',
                  animationDuration: 280,
                  gestureEnabled: true,
                }}
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="(auth)" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="(customer)" />
                <Stack.Screen name="(rider)" />
                {/* OAuth/email deep-link target: must be a first-class
                    route so apnadairy://auth/callback never falls back
                    to the index splash after Google account select. */}
                <Stack.Screen name="auth" />
                <Stack.Screen name="welcome" />
                <Stack.Screen name="chat" />
                <Stack.Screen name="onboarding" />
                <Stack.Screen name="verification" />
                <Stack.Screen name="documents" />
                <Stack.Screen name="notifications" />
                <Stack.Screen name="payments" />
                <Stack.Screen name="complaints" />
                <Stack.Screen name="milk" />
                <Stack.Screen name="profile" />
                <Stack.Screen name="sales" />
              </Stack>
              <FloatingChatButton />
            <PopupHost />
            </ThemedShell>
          </>
        )}
      </LanguageProvider>
    </ThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
