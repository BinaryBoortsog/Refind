import {useEffect} from 'react';
import {Stack, useRouter} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {startIncomingShareListener, subscribeToIncomingShare} from '@/services/sharing/incomingShare';
import {useAppTheme} from '@/hooks/useAppTheme';
import {useAppStore} from '@/stores/useAppStore';
import {applyAutomaticScreenshotPreference, startAutomaticScreenshotRuntime} from '@/services/automaticScreenshots/runtime';

export default function Layout() {
  const router = useRouter();
  const theme = useAppTheme();
  const hydrated = useAppStore(state => state.hydrated);
  const automaticImportEnabled = useAppStore(state => state.settings.automaticScreenshotImportEnabled);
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
    </>
  );
}
