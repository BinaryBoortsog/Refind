import {useEffect} from 'react';
import {Stack, useRouter} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {startIncomingShareListener, subscribeToIncomingShare} from '@/services/sharing/incomingShare';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useAppStore} from '@/stores/useAppStore';
import {applyAutomaticScreenshotPreference, startAutomaticScreenshotRuntime} from '@/services/automaticScreenshots/runtime';
import * as SplashScreen from 'expo-splash-screen';
import {AnimatedSplash} from '@/components/AnimatedSplash';
import {useState} from 'react';

// Prevent the native splash screen from hiding automatically
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function Layout() {
  const router = useRouter();
  const theme = useAppTheme();
  const hydrated = useAppStore(state => state.hydrated);
  const automaticImportEnabled = useAppStore(state => state.settings.automaticScreenshotImportEnabled);

  const [appReady, setAppReady] = useState(false);
  const [splashAnimationComplete, setSplashAnimationComplete] = useState(false);
  const [isSplashUnmounted, setIsSplashUnmounted] = useState(false);

  useEffect(() => {
    if (hydrated) {
      setAppReady(true);
    }
  }, [hydrated]);

  // Fallback timeout to unblock app entry in case animation hangs
  useEffect(() => {
    const timeout = setTimeout(() => {
      setSplashAnimationComplete(true);
      // We also forcefully unmount after a longer timeout just in case the fade fails
      setTimeout(() => setIsSplashUnmounted(true), 500);
    }, 5000);
    return () => clearTimeout(timeout);
  }, []);


  useEffect(() => {
    startIncomingShareListener();
    return subscribeToIncomingShare(() => router.navigate('/handle-share'));
  }, [router]);
  useEffect(() => {
    if (!hydrated) return;
    return startAutomaticScreenshotRuntime(id => {
      if (id) router.push(`/screenshot/${id}`);
      else router.push('/(tabs)/inbox');
    });
  }, [hydrated, router]);
  useEffect(() => {
    if (hydrated) applyAutomaticScreenshotPreference().catch(() => undefined);
  }, [automaticImportEnabled, hydrated]);
  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} backgroundColor={theme.colors.background} />
      <Stack screenOptions={{headerShown: false, contentStyle: {backgroundColor: theme.colors.background}}}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="handle-share" options={{presentation: 'fullScreenModal'}} />
        <Stack.Screen name="screenshot/[id]" />
        <Stack.Screen name="collections/index" />
        <Stack.Screen name="collections/suggestions" />
      </Stack>
      {!isSplashUnmounted && (
        <AnimatedSplash
          isAppReady={appReady}
          onAnimationFinish={() => setSplashAnimationComplete(true)}
          onFadeOutComplete={() => setIsSplashUnmounted(true)}
        />
      )}
    </>
  );
}
