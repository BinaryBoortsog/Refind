import {ActivityIndicator, StyleSheet, View} from 'react-native';
import {Redirect} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {useAppTheme} from '@/hooks/useAppTheme';

export default function Index() {
  const done = useAppStore(state => state.settings.onboardingDone);
  const hydrated = useAppStore(state => state.hydrated);
  const {colors} = useAppTheme();
  if (!hydrated) return <View accessibilityRole="progressbar" accessibilityLabel="Loading ReFind" style={[styles.loading, {backgroundColor: colors.background}]}><ActivityIndicator color={colors.primary} size="large" /></View>;
  return <Redirect href={done ? '/(tabs)' : '/onboarding'} />;
}

const styles = StyleSheet.create({loading: {flex: 1, alignItems: 'center', justifyContent: 'center'}});
