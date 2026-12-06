import {useCallback, useEffect, useState} from 'react';
import {Stack, useRouter} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {startIncomingShareListener, subscribeToIncomingShare} from '@/services/sharing/incomingShare';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useAppStore} from '@/stores/useAppStore';
import {applyAutomaticScreenshotPreference, startAutomaticScreenshotRuntime} from '@/services/automaticScreenshots/runtime';
import * as SplashScreen from 'expo-splash-screen';
import {AnimatedSplash} from '@/components/AnimatedSplash';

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

  useEffect(() => {
    let unmountTimeout: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(() => {
      setSplashAnimationComplete(true);
      unmountTimeout = setTimeout(() => setIsSplashUnmounted(true), 300);
    }, 900);
    return () => {
      clearTimeout(timeout);
      if (unmountTimeout !== undefined) clearTimeout(unmountTimeout);
    };
  }, []);

  const handleSplashAnimationFinish = useCallback(() => setSplashAnimationComplete(true), []);
  const handleSplashFadeOutComplete = useCallback(() => setIsSplashUnmounted(true), []);

  useEffect(() => {
    startIncomingShareListener();
    return subscribeToIncomingShare(() => router.navigate('/handle-share'));
  }, [router]);

  useEffect(() => {
    if (!hydrated) return;
    return startAutomaticScreenshotRuntime((id, openFolderPicker) => {
      if (id) {
        router.push(openFolderPicker ? `/screenshot/${id}?pickFolder=1` : `/screenshot/${id}`);
      } else {
        router.push('/(tabs)/inbox');
      }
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
      </Stack>
      {!isSplashUnmounted && (
        <AnimatedSplash
          isAppReady={appReady}
          onAnimationFinish={handleSplashAnimationFinish}
          onFadeOutComplete={handleSplashFadeOutComplete}
        />
      )}
    </>
  );
}
