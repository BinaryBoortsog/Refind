import React, {useState} from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {router} from 'expo-router';
import {useAppStore} from '@/stores/useAppStore';
import {AppIcon, AppScreen, PrimaryButton, SecondaryButton, ThemedText} from '@/components/ui';
import {radii, spacing, typography} from '@/constants/theme';
import {useAppTheme} from '@/hooks/useAppTheme';

const slides = [
  {
    icon: 'notifications-active' as const,
    eyebrow: 'CAPTURE & TRIAGE',
    title: 'Save what matters, skip the rest.',
    body: 'When a screenshot is saved, choose right from the notification whether to keep it in ReFind, pick a folder, or ignore it.',
  },
  {
    icon: 'folder-open' as const,
    eyebrow: 'PREBUILT FOLDERS',
    title: 'Organize & copy in one tap.',
    body: 'Sort screenshots into Receipts, Places, Shopping, Links, Tickets, and Notes—and copy text or links straight from any screenshot.',
  },
];

export default function Onboarding() {
  const [index, setIndex] = useState(0);
  const setSettings = useAppStore(state => state.setSettings);
  const {colors} = useAppTheme();
  const slide = slides[index];
  const finish = () => {
    setSettings({onboardingDone: true});
    router.replace('/(tabs)');
  };

  return (
    <AppScreen scroll={false} safeBottom contentStyle={styles.screen}>
      <View style={styles.topBar}>
        <View style={styles.logoFrame}>
          <Image source={require('../assets/icon.png')} style={styles.logo} resizeMode="contain" />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Skip onboarding" onPress={finish} style={styles.skip}>
          <ThemedText tone="secondary" style={styles.skipLabel}>Skip</ThemedText>
        </Pressable>
      </View>

      <View style={styles.main}>
        <View style={[styles.illustration, {backgroundColor: colors.primaryContainer}]}>
          <AppIcon name={slide.icon} size={60} color={colors.primary} />
        </View>
        <ThemedText style={[styles.eyebrow, {color: colors.primary}]}>{slide.eyebrow}</ThemedText>
        <ThemedText accessibilityRole="header" style={styles.title}>{slide.title}</ThemedText>
        <ThemedText tone="secondary" style={styles.body}>{slide.body}</ThemedText>
      </View>

      <View style={styles.footer}>
        <View accessibilityRole="progressbar" accessibilityValue={{min: 1, max: slides.length, now: index + 1}} accessibilityLabel={`Step ${index + 1} of ${slides.length}`} style={styles.progress}>
          {slides.map((_, dot) => (
            <View key={dot} style={[styles.dot, {backgroundColor: dot === index ? colors.primary : colors.border}, dot === index && styles.activeDot]} />
          ))}
        </View>
        <View style={styles.actions}>
          {index ? <SecondaryButton label="Back" onPress={() => setIndex(value => value - 1)} style={styles.backButton} /> : null}
          <PrimaryButton label={index === slides.length - 1 ? 'Get started' : 'Continue'} onPress={() => index < slides.length - 1 ? setIndex(value => value + 1) : finish()} style={styles.continueButton} />
        </View>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, justifyContent: 'space-between', paddingTop: spacing.xs},
  topBar: {minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  logoFrame: {width: 60, height: 44, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF'},
  logo: {width: 84, height: 56},
  skip: {minWidth: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  skipLabel: {fontSize: 14, fontWeight: '700'},
  main: {gap: spacing.sm},
  illustration: {height: 210, borderRadius: radii.xl, alignItems: 'center', justifyContent: 'center'},
  eyebrow: {fontSize: 12, lineHeight: 16, fontWeight: '800', letterSpacing: 1},
  title: {...typography.display},
  body: {...typography.body, fontSize: 16, lineHeight: 23},
  footer: {gap: spacing.md},
  progress: {height: 20, flexDirection: 'row', alignItems: 'center', gap: spacing.xs},
  dot: {width: 8, height: 8, borderRadius: 4},
  activeDot: {width: 24},
  actions: {flexDirection: 'row', gap: spacing.sm},
  backButton: {flex: 1},
  continueButton: {flex: 2},
});
